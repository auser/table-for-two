const test=require('node:test');
const assert=require('node:assert/strict');
const Live=require('../public/live');
const party=require('../public/party');
const query=require('../public/search');
const city={name:'Example',label:'Example, Canada',lat:49,lng:-123};
const row={type:'node',id:45,lat:49.001,lon:-123.002,tags:{name:'Bistro',website:'https://example.org',cuisine:'thai'}};
test('map identity, location and URL handling',()=>{
 const [r,...rest]=Live.restaurants([row,row,{...row,id:1,tags:{name:'Invalid',website:'javascript:alert()'}}],city);
 assert.equal(r.id,'osmn45');
 assert.equal(r.cuisine,1);
 assert(r.km<1&&r.unread);
 assert.deepEqual(rest,[]);
 for(const url of ['ftp://example.org','https://user@site.com','http://127.0.0.1','https://localhost','https://[::1]/'])assert.equal(Live.website(url),'');
 assert.equal(Live.menuLink('[Dinner](https://other.org/menu) [Menu](https://example.org/menu)',row.tags.website),'https://example.org/menu');
});
test('menu lines include adjacent details, block conflicts and flag unknown language',()=>{
 const items=Live.extract('Order online\nChicken teriyaki $12\nWith sesame and soy glaze\nRavioli $13.00\nWith butter and cheese\nCafé con leche €4.00','https://example.org/menu');
 assert.equal(items.length,3);
 const diner=party.profile({allergies:'soy, milk'},'test');
 assert.equal(party.check(items[0],diner).level,2);
 assert.equal(party.check(items[1],diner).level,2);
 assert.equal(party.check(items[2],diner).level,1);
 assert.deepEqual(Live.extract('Welcome to the best chicken restaurant!\nOpen daily\nOrder online $12'),[]);
});
test('live location lookup and scan never send dietary filters or diner names',async t=>{
 const urls=[];
 const responses=[{results:[{name:'Example',feature_code:'PPL',country:'Canada',latitude:49,longitude:-123}]},{elements:[row]},{pages:[{source:'https://example.org',text:'Chicken satay $14\nWith peanuts and coconut'}]}];
 const original=global.fetch;
 t.after(()=>{global.fetch=original});
 global.fetch=async url=>{urls.push(String(url));return {ok:true,json:async()=>responses.shift()}};
 const signal=new AbortController().signal;
 const [location]=await Live.cities('Example',signal);
 const rows=await Live.nearby(location,5,signal);
 const q=query.parse('Thai without peanuts');
 const [candidate]=Live.prioritize(rows,-1,q);
 const [dish]=await Live.check(candidate,signal);
 const d=party.profile({name:'Sample',avoid:q.avoid},'a');
 assert.equal(party.check(dish,d).level,2);
 assert.equal(urls.length,3);
 assert(!/peanuts|sample|thai|example.org/i.test(urls.join(' ')));
 assert(urls[2].includes('id=n45'));
 assert.deepEqual(await Live.nearby(location,5,signal),rows);
 assert.equal(urls.length,3);
});

test('retain wrapped ingredients and flag dishes with only a price',()=>{
 const items=Live.extract('Salmon bento\n$18.50\nSalmon over a bed of rice,\nsashimi and seaweed\nsalad, sesame & wasabi\nChicken ramen\n$12.50\nPork broth with scallions\nTuna roll $9.95','https://example.org/menu');
 assert.equal(items.length,3);
 assert.match(items[0].evidence,/sesame/);
 assert.doesNotMatch(items[0].evidence,/pork/i);
 assert(party.check(items[0],party.profile({allergies:'sesame'},'a')).conflict.length);
 assert(items[2].uncertain);
 assert.equal(items[2].dish,'Tuna roll');
});
test('descriptions beginning with Our are still checked',()=>{
 const [item]=Live.extract('### chicken\nOur classic chicken with buttery sauce.','https://example.org/menu');
 assert(party.check(item,party.profile({avoid:'Lactose'},'a')).conflict.length);
});
test('Bay Area shortcuts prefer California and accept accents and abbreviations',()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const ctx={DinnerSearch:query};
 vm.createContext(ctx);
 vm.runInContext(fs.readFileSync('public/city.js','utf8'),ctx);
 for(const name of ['Mountain View','San José','Santa Clara, CA','San Mateo','SF']){
   const point=ctx.bayCenter(name);
   assert(point.lat>37&&point.lat<38&&point.lng < -121);
   assert.match(point.label,/California$/);
 }
 assert(!ctx.bayCenter('Santa Clara, Cuba'));
});
test('separate heading lines keep their own ingredients and ignore checkout totals',()=>{
 const items=Live.extract('###\nGarden Salad\nsliced carrots in sesame dressing\n###\nSake Sashimi\nfresh sliced salmon\nCheckout\n$0.00\nLoading, please wait.\nView Cart 0 $0.00','https://example.org/menu');
 assert.equal(items.length,2);
 assert.match(items[0].evidence,/sesame/);
 assert.doesNotMatch(items[0].evidence,/salmon/);
 assert.match(items[1].evidence,/salmon/);
});
test('published stylesheet includes the existing grid, mobile layout and live search styles',()=>{
 const css=require('node:fs').readFileSync('public/style.css','utf8');
 assert.doesNotMatch(css,/<(!doctype|html|body|script)/i);
 for(const selector of ['#grid{display:grid','.card{cursor:pointer','@media(max-width:660px)','.finder{','.nearbyRow{'])assert(css.includes(selector),selector);
 assert.equal(css.split('{').length,css.split('}').length);
});
test('unexplained codes cannot pass an exclusion filter or a group match',()=>{
 const d=party.profile({avoid:'Dairy'},'test');
 for(const code of ['(D)','(d)','[D]','(D, N)','(GF/D)','(DF)',' D']){
   const p={dish:'Tandoori salmon '+code,evidence:'Salmon with spinach and masala',type:'other'};
   const group=party.compare(p,[d],['salmon']);
   assert.equal(group.leads,0,code);
   assert(group.diners[0].best.questions.some(q=>q.includes('menu code')));
 }
 const alternate=party.compare({dish:'Grilled fish (D)',evidence:'Salmon (D)',options:[
   {dish:'Chicken',evidence:'Chicken with rice'}
 ]},[d],['salmon']);
 assert.equal(alternate.leads,0);
});
test('a rate-limited reader provides a retry delay instead of an unavailable menu',async t=>{
 const before=global.fetch;
 t.after(()=>{global.fetch=before});
 global.fetch=async()=>({ok:false,status:429,headers:{get:()=> '7'}});
 await assert.rejects(Live.check({url:'https://example.org/busy',id:'osmn81',point:'lat=37&lng=-122&km=5'},
   new AbortController().signal),{retryAfter:7000});
});

test('a pending rate-limited site is retried, and changing the search drops late responses',async()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const nodes={},get=id=>nodes[id]??={};
 const rows=Array.from({length:3},(_,i)=>({id:String(i),unread:true}));
 const attempts=[],timers=[];
 let now=1000,late;
 const ctx={AbortController,$:get,category:-1,query:()=>({}),Date:{now:()=>now},
   setTimeout:(fn,ms)=>{timers.push({fn,ms})},clearTimeout(){},
   isSaved:()=>false,state:{log:{}},remember(){},render(){},persist(){},
   Live:{prioritize:items=>items.filter(p=>p.unread),check:async p=>{
     attempts.push(p.id);
     if(attempts.length===1)throw Object.assign(Error('Rate limit'),{retryAfter:5000});
     if(attempts.length===4)return new Promise(resolve=>late=resolve);
     return [{dish:'Chicken',evidence:'chicken with rice'}];
   }},rows};
 vm.createContext(ctx);
 vm.runInContext(fs.readFileSync('public/city.js','utf8'),ctx);
 const scan=vm.runInContext("areaSearch={rows,city:{label:'Mountain View'},km:5};runCity(scanMenus)",ctx);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(attempts,['0','1','2']);
 assert.equal(rows[0].tried,undefined);
 assert.equal(timers[0].ms,5000);
 assert.match(get('liveStatus').textContent,/Retrying automatically/);
 now+=5000;timers[0].fn();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(attempts,['0','1','2','0']);
 ctx.clearDiscovery();
 late([{dish:'Late result'}]);
 await scan;
 assert.equal(rows[0].tried,undefined);
 assert.equal(rows[0].dish,undefined);
 assert.equal(get('liveStatus').textContent,'');
});

test('documents and alternate listings stay review only, even with detailed descriptions',()=>{
 for(const kind of ['ocr','pdf','linked']){
   const [item]=Live.decode({pages:[{kind,page:2,source:'https://example.org/dinner.pdf',
     text:'Salmon roll $14\nWith cucumber and rice'}]},'Example');
   assert(item.uncertain);
   if(kind!=='linked')assert.match(item.source,/#page=2$/);
   const group=party.compare(item,[party.profile({avoid:'dairy'},'guest')]);
   assert.equal(group.leads,0);
   assert.equal(group.items[0].sourceLabel,item.sourceLabel);
 }
});
test('menu titles retain descriptions before standalone prices and include allergen evidence',()=>{
 const items=Live.decode({pages:[{text:'### Chicken Karaage\nFried chicken with milk\n$12.00\nTofu roll\nRice with peanuts\n$10.00',source:'https://example.org/menu'}]});
 assert.deepEqual(items.map(i=>i.dish),['Chicken Karaage','Tofu roll']);
 assert.equal(party.check(items[0],party.profile({avoid:'dairy'},'guest')).level,2);
 assert.match(items[1].evidence,/peanuts/);
 assert.doesNotMatch(items[0].evidence,/peanuts/);
});
test('structured menu data wins over duplicate scans and marketing headings do not count',()=>{
 const source='https://example.org';
 const [item]=Live.decode({pages:[{source,kind:'ocr',text:'Salmon roll 12'},
   {source,text:'',items:[['Salmon roll','Salmon with rice and sesame']]}]});
 assert.equal(item.uncertain,false);
 assert.match(item.evidence,/sesame/);
 assert.throws(()=>Live.decode({pages:[{source,text:'### What makes sushi different?\nFresh fish from the coast\n### Premium Ingredients\nFresh seafood and Japanese cuisine'}]}),{reason:'noItems'});
 assert.throws(()=>Live.decode({pages:[],reasons:['policy']}),{reason:'policy'});
});

function menuSource(family,detail,changes={}){
 return {family,detail,source:'https://'+family+'/menu',kind:'linked',branch:true,review:true,
    text:'Salmon roll $14\n'+detail,...changes};
}
test('a corroborated dish needs distinct providers, matching branch, anchor, details and model agreement',()=>{
 const a=menuSource('example.org','With cucumber and rice',{anchor:true});
 const b=menuSource('orders.org','with cucumber and rice.',{kind:'web'});
 const [item]=Live.decode({pages:[a,b]});
 assert.equal(item.agreement,'pending');
 assert.equal(item.references.length,2);
 assert.equal(party.check(item,party.profile({},'test')).level,1);
 for(const bad of [{family:a.family},{branch:false},{kind:'ocr'},{text:'Salmon roll $14'}]){
   const [row]=Live.decode({pages:[a,{...b,...bad}]});
   assert(row.uncertain);
   assert(!row.pair);
 }
 assert(!Live.decode({pages:[{...a,anchor:false},b]})[0].pair);
 const confirmed={...item,agreement:'match',uncertain:false};
 assert.equal(party.check(confirmed,party.profile({avoid:'dairy'},'t')).level,0);
 assert.equal(party.check(confirmed,party.profile({avoid:'fish'},'t')).level,2);
 for(const restrictions of [{foods:{fish:'salmon'}},{contact:'avoid'},{allergies:'dairy'}])
   assert.notEqual(party.check(confirmed,party.profile(restrictions,'t')).level,0);
});
test('a third description with a conflicting ingredient vetoes an otherwise matching pair',()=>{
 const pages=[menuSource('example.org','With cucumber and rice',{anchor:true,kind:'html',review:false}),
    menuSource('order.org','With cucumber and rice'),menuSource('other.org','With cucumber and rice and butter')];
 const [row]=Live.decode({pages});
 assert.equal(row.agreement,'conflict');
 assert(row.uncertain&&!row.pair);
 assert.equal(party.check(row,party.profile({avoid:'dairy'},'t')).level,2);
});
test('a late or rejected on-device comparison cannot clear a dish',()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const item={tried:true,options:[],agreement:'pending',pair:['a','a'],uncertain:true};
 let cb;
 const ctx={item,$:()=>({checked:true}),openAssistant:{crosscheck:(pair,callbacks)=>{cb=callbacks;return true}},
   isSaved:()=>false,render(){},state:{log:{}}};
 vm.createContext(ctx);
 vm.runInContext(fs.readFileSync('public/city.js','utf8'),ctx);
 vm.runInContext('areaSearch={rows:[item]};checkSources();areaSearch=null',ctx);
 cb.done('match');
 assert.equal(item.uncertain,true);
 ctx.progress=()=>{};
 vm.runInContext('areaSearch={rows:[item]};checkSources()',ctx);
 cb.done('review');
 assert.equal(item.uncertain,true);
});
