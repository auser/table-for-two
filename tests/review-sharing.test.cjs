const test=require('node:test'),assert=require('node:assert/strict');
const Party=require('../public/party'),Review=require('../public/review'),Sharing=require('../public/sharing');
const Search=require('../public/search'),Assistant=require('../public/assistant'),Live=require('../public/live');
const empty=Search.parse('');
const diner=Party.profile({name:'A',foods:{list:'Raw and cooked salmon · Salt'},avoid:'Dairy'},'a');
const menu={name:'Cafe',city:'San Jose',url:'https://sample.org/menu',cuisine:2,type:'other',dish:'Sake sashimi',evidence:'Sake sashimi · fresh sliced salmon'};
function row(item={},profiles=[diner],q=empty){
 const p={...menu,...item};
 return {...p,group:Party.compare(p,profiles,q.foods)};
}
test('call list preserves group scores, conflicts and the original alternatives',()=>{
 const p=row(),before=structuredClone(p);
 const r=Review.find(p,empty,false);
 assert.equal(r.checks[0].kind,'raw');
 assert.match(Party.call(p,r.checks),/sashimi/);
 assert.deepEqual(p,before);
 assert.equal(Assistant.shortlist([p],empty,Party,Search).length,0);
 assert(!Review.find(p,empty,true));
 assert(!Review.find({...p,retired:true},empty));
 assert(!Review.find(p,Search.parse('chicken'),false));
});
test('do not infer a dish from a seasoning, a combination or disputed sources',()=>{
 for(const change of [{agreement:'conflict'},{agreement:'pending'},{agreement:'review'},{sourceLabel:'AI scan'},
   {evidence:'Salmon and cream cheese'},{evidence:'Salmon and yellowtail'},{evidence:'Salmon with secret sauce'},
   {evidence:'fish with salt'},{evidence:'salmon with pickled daikon'},{evidence:''},{evidence:'No salmon'}])
   assert(!Review.find(row(change),empty,false),JSON.stringify(change));
 for(const guest of [{cooked:true},{allergies:'fish'},{avoid:'salmon'},{exclude:['raw']},{avoid:'vegan'}])
   assert(!Review.find(row({},[{...diner,...guest}]),empty,false));
 assert(!Review.find(row({},[diner,Party.profile({allergies:'fish'},'b')]),empty,false));
});
test('conditional preparation is only a question and explicit exclusions still veto it',()=>{
 const dish={dish:'Grilled Salmon',evidence:'Grilled Salmon · teriyaki or shioyaki (lightly salted and served with lemon)'};
 assert.equal(Review.find(row(dish),empty,false).checks[0].kind,'grill');
 for(const term of ['lemon','salt','teriyaki','salmon'])
   assert(!Review.find(row(dish,[{...diner,avoid:term}]),empty,false));
});
test('review index has no path to AI scoring even without a diner',()=>{
 const r=Review.listing(menu);
 for(const people of [[],[diner],[Party.profile({},'b')]]){
   const p=row(r,people);
   assert.equal(Assistant.shortlist([p],empty,Party,Search).length,0);
 }
});
test('long menu overflow is separate from the original parser and recommendations',()=>{
 const text=Array.from({length:46},(_,i)=>'Rice bowl '+i+' $5\nWith carrots and onions').join('\n')+'\nSalmon sashimi $9\nWith fresh sliced salmon';
 const items=Live.decode({pages:[{source:menu.url,kind:'html',branch:true,text}]},'Sample');
 assert.equal(items.length,45);
 assert(items.every(x=>!x.dish.includes('Salmon')));
 assert(items[0].reviewEvidence.some(x=>x.dish==='Salmon sashimi'&&x.uncertain));
});
test('pick links contain identifiers and optional restaurant points only',()=>{
 const rows=[{id:'p2',notes:'private',group:{name:'hidden'}},{id:'osmn32',url:'https://example.org/',live:true,coordinates:[37.123412,-121.55722]}];
 const value=Sharing.encode(rows);
 assert.equal(value,'p2~osmn32,37.1234,-121.5572');
 assert.deepEqual(Sharing.parse(value),[{id:'p2'},{id:'osmn32',lat:37.1234,lng:-121.5572}]);
 for(const str of ['', 'p1~p1','p1,10.0000,20.0000','javascript:alert(1)','osmn2,90.0100,2.0000','p1~bad','u999','osm1','__proto__',Array.from({length:13},(_,i)=>'p'+i).join('~')])
   assert.throws(()=>Sharing.parse(str));
 assert.throws(()=>Sharing.encode([{id:'u1'}]));
});
test('single profile sharing strips metadata and is opt-in for names',()=>{
 const p={...diner,name:'Private',notes:'secret',contact:'avoid',cooked:true,exclude:['raw'],allergies:'soy'};
 const copy=Sharing.profile(p,false);
 assert.equal(copy.name,'Guest');
 assert.equal(Sharing.profile(p,true).name,p.name);
 assert(!JSON.stringify(copy).match(/Private|secret|version|active/));
 const restored=Party.profile(JSON.parse(JSON.stringify(copy)),'b');
 for(const field of ['avoid','allergies','cooked','contact','exclude'])assert.deepEqual(restored[field],p[field]);
 assert.deepEqual(Object.values(restored.foods),Object.values(p.foods));
});
