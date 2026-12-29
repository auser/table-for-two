const {test}=require('node:test');
const assert=require('node:assert/strict');
const ProfileLink=require('../public/profile-link');
const Sharing=require('../public/sharing');
const Party=require('../public/party');

const person=Party.profile({name:'Sample nickname',foods:{A:'Rice · Trứng',B:'青菜 · Café'},
  avoid:'milk',allergies:'cashews',contact:'avoid',exclude:['raw'],cooked:true},'local');
const portable=Sharing.profile({...person,notes:'private',saved:['p1']},false);

test('profile links carry one encrypted snapshot with a separately generated code',async()=>{
 const a=await ProfileLink.seal(portable),b=await ProfileLink.seal(portable);
 assert.notEqual(a.code,b.code);
 assert.notEqual(a.token,b.token);
 assert(!a.token.includes(a.code));
 assert.match(a.token,/^1\.[a-zA-Z0-9_-]+$/);
 assert.match(a.code,/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
 const copy=await ProfileLink.open(a.token,a.code.toLowerCase().replaceAll('-',' '));
 assert.deepEqual(copy,portable);
 assert.equal(copy.name,'Guest');
 assert(!Object.hasOwn(copy,'notes')&&!Object.hasOwn(copy,'saved'));
 assert.equal(copy.foods.Foods,'Rice · Trứng · 青菜 · Café');
 assert.deepEqual(Party.profile(copy,'new').exclude,['raw']);
 await assert.rejects(ProfileLink.open(a.token,b.code));
});
test('corrupted or incomplete payloads fail closed',async()=>{
 const {token,code}=await ProfileLink.seal(Sharing.profile(person,true));
 assert.equal((await ProfileLink.open(token,code)).name,person.name);
 await assert.rejects(ProfileLink.open(token.slice(0,70)+(token[70]==='a'?'b':'a')+token.slice(71),code));
 for(const value of [token.slice(0,45),'2.'+token.slice(2),token+'?',token.repeat(100)]){
   assert.throws(()=>ProfileLink.unpack(value));
 }
});
test('only the supported fields are portable and oversized data is never truncated',async()=>{
 for(const bad of [{notes:'no'},{avoid:42},{foods:{Notes:'no'}},{exclude:['unrecognized']},{contact:'never'}])
  await assert.rejects(ProfileLink.seal({...portable,...bad}));
 await assert.rejects(ProfileLink.seal({...portable,foods:{Foods:'米'.repeat(20000)}}),RangeError);
});
test('a starting point is an explicit encrypted attachment, never a diner field',async()=>{
 const point={lat:37.386051,lng:-122.083853,name:'My place',address:'never include'};
 const withPin=await ProfileLink.seal(portable,point);
 const copy=await ProfileLink.open(withPin.token,withPin.code);
 assert.deepEqual(copy,{...portable,start:{lat:37.386,lng:-122.084}});
 assert(!withPin.token.includes('37.386')&&!withPin.token.includes('122.084'));
 const imported=Party.profile(copy,'guest');
 assert(!Object.hasOwn(imported,'start'));
 const again=Sharing.profile(imported,false);
 assert.deepEqual(again,portable);
 const profileOnly=await ProfileLink.seal(again);
 assert.deepEqual(await ProfileLink.open(profileOnly.token,profileOnly.code),portable);
});
test('profile sharing rejects implicit, invalid or out-of-area points',async()=>{
 await assert.rejects(ProfileLink.seal({...portable,start:{lat:37.386,lng:-122.084}}));
 for(const bad of [null,{},[37.4,-122],{lat:37.4,lng:0},{lat:NaN,lng:-122},{lat:'37.9',lng:-122},{lat:37.4,lng:Infinity}]){
   await assert.rejects(ProfileLink.seal(portable,bad));
 }
});
