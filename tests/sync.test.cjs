const {test}=require('node:test');
const assert=require('node:assert/strict');
const Box=require('../public/sync-box');
const Link=require('../public/profile-link');
const Party=require('../public/party');
const Sharing=require('../public/sharing');

const source=Party.profile({name:'Private nickname',avoid:'test food',foods:{List:'rice'},contact:'avoid'},'local');
const profile=Sharing.profile(source,false);
const point=Link.startPoint({lat:37.38611,lng:-122.08385});
const day=86400000;

async function fixture(){
 const {relay}=await import('../api/sync.mjs');
 const writer=await Box.writer(),reader=Box.secret(),invite=Box.secret();
 let value,version=0;
 const storage={
   async load(){return value},
   async save(path,record,etag){
     if(value?.etag!==etag)throw Object.assign(Error(),{status:409});
     value={record,etag:++version};
   },
   async remove(path,etag){assert.equal(etag,value.etag);value=null}
 };
 const send=(op,token,data={},now=0)=>relay({id:writer.id,op,token,...data},storage,now);
 const box=await Box.seal(writer,1,{...profile,start:point});
 await send('create',writer.token,{box,invite});
 return {writer,reader,invite,send,box,saved:()=>value?.record};
}

test('invitation includes the content key and claim inside the private link only',async()=>{
 const {writer,invite,reader,saved,send}=await fixture();
 const sync={id:writer.id,claim:invite,key:writer.key};
 const link=await Link.seal(profile,point,sync);
 const copy=await Link.open(link.token,link.code);
 assert.deepEqual(copy,{...profile,start:point,sync});
 const first=await send('claim',reader,{invite});
 assert.deepEqual(await Box.open(copy.sync,first),{...profile,start:point});
 for(const field of [writer.token,reader,invite,writer.key,'test food','37.386','Private nickname']){
   assert.equal(JSON.stringify(saved()).includes(field),false);
   assert.equal(link.token.includes(field),false);
 }
 await assert.rejects(Link.seal(profile,point,{...sync,token:writer.token}));
 await assert.rejects(Box.seal(writer,2,{...profile,start:{...point,address:'unwanted'}}));
 await assert.rejects(send('write',writer.token,{rev:2,box:first.box,profile}),{status:400});
});

test('a single reader can retry a claim, retrieve new revisions and disconnect',async()=>{
 const {writer,invite,reader,send,box}=await fixture();
 const other=Box.secret();
 assert.deepEqual(await send('status',writer.token),{rev:1,paired:false});
 await assert.rejects(send('read',reader,{rev:1}),{status:403});
 const first=await send('claim',reader,{invite});
 assert.deepEqual(await send('claim',reader,{invite}),first);
 await assert.rejects(send('claim',other,{invite}),{status:403});
 await assert.rejects(send('write',reader,{rev:2,box}),{status:403});
 await assert.rejects(send('stop',other),{status:403});
 const changed={...profile,avoid:'new restriction'};
 const update={rev:2,box:await Box.seal(writer,2,changed)};
 await send('write',writer.token,update);
 await assert.rejects(send('write',writer.token,update),{status:409});
 const latest=await send('read',reader,{rev:1});
 assert.deepEqual(await Box.open({...writer,rev:1},latest),changed);
 await assert.rejects(Box.open({...writer,rev:2},latest));
 await assert.rejects(Box.open(writer,{...latest,rev:3}));
 assert.deepEqual(await send('read',reader,{rev:2}),{rev:2});
 await send('stop',reader);
 await assert.rejects(send('status',writer.token),{status:404});
});

test('concurrent claims allow one reader and the writer can end sharing',async()=>{
 const {writer,reader,send,invite}=await fixture();
 const results=await Promise.allSettled([reader,Box.secret()].map(token=>send('claim',token,{invite})));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 await send('stop',writer.token);
 await assert.rejects(send('read',reader,{rev:1}),{status:404});
});

test('updates never extend the claim window and reads never extend retention',async()=>{
 const pending=await fixture();
 await pending.send('write',pending.writer.token,{rev:2,box:pending.box},day-1);
 await assert.rejects(pending.send('claim',pending.reader,{invite:pending.invite},day),{status:410});
 const {send,reader,invite,saved}=await fixture();
 await send('claim',reader,{invite});
 await send('read',reader,{rev:1},day*59);
 await assert.rejects(send('read',reader,{rev:1},day*60),{status:410});
 assert.equal(saved(),undefined);
});

const Picks=require('../public/pick-list');

test('only explicit public restaurant references cross the pairing',async()=>{
 const item=Picks.entry({id:'osmn123',name:'Restaurant',coordinates:[37.356212,-122.033398],
   cuisine:2,city:'private origin',url:'https://example.org',notes:'private',group:{allergies:'test'}});
 assert.deepEqual(item,{id:'osmn123',name:'Restaurant',point:[37.3562,-122.0334],cuisine:2});
 assert.deepEqual(Picks.entry({id:'p7',name:'Restaurant',phone:'123'}),{id:'p7'});
 for(const data of [[{id:'u123'}],[item,item],[{...item,url:'link'}],[{...item,point:[37.12345,0]}],[{id:'p3',name:'fake'}]])
   assert.throws(()=>Picks.validate(data));
 assert.deepEqual(Picks.overlap([{id:'p7'},item],[{...item,name:'Changed'}, {id:'p8'}]),[item]);
});

test('same pairing exchanges two independent pick lists without changing profile revisions',async()=>{
 const {writer,reader,send,invite,saved,box}=await fixture();
 const mine=[{id:'p2'},{id:'p3'}],theirs=[{id:'p3'}];
 const a=await Box.sealPicks(writer,1,mine,'send');
 const b=await Box.sealPicks(writer,1,theirs,'receive');
 const poll={rev:0,seen:0};
 await assert.rejects(send('picks',writer.token,poll),{status:403});
 await send('claim',reader,{invite});
 const until=saved().until;
 await assert.rejects(send('picks',Box.secret(),poll),{status:403});
 await assert.rejects(send('picks',reader,{...poll,role:'send'}),{status:400});
 await send('picks',writer.token,{rev:1,box:a,seen:0});
 const response=await send('picks',reader,{rev:1,box:b,seen:0},day);
 assert.deepEqual(await Box.openPicks(writer,response.other,'send'),mine);
 await assert.rejects(Box.openPicks(writer,response.other,'receive'));
 await assert.rejects(Box.open(writer,response.other));
 assert.equal(saved().until,until);
 assert.equal(saved().box,box);
 assert.deepEqual(await send('picks',reader,{rev:1,seen:1}),{rev:1,other:{rev:1}});
 assert.deepEqual(await send('picks',reader,{rev:1,box:a,seen:0}),{rev:1,conflict:true});
 await send('write',writer.token,{rev:2,box});
 const read=await send('picks',writer.token,{rev:1,seen:0});
 assert.deepEqual(await Box.openPicks(writer,read.other,'receive'),theirs);
 const remove=await Box.sealPicks(writer,2,[],'receive');
 await send('picks',reader,{rev:2,seen:1,box:remove});
 const empty=await send('picks',writer.token,{rev:1,seen:1});
 assert.deepEqual(await Box.openPicks({...writer,rev:1},empty.other,'receive'),[]);
 assert.equal(saved().fromSender.box,a);
 await send('stop',reader);
 await assert.rejects(send('picks',writer.token,poll),{status:404});
});
