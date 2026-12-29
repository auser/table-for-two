const {test}=require('node:test');
const assert=require('node:assert/strict');
const party=require('../public/party.js');
const search=require('../public/search.js');
const menu=require('../public/starters.json');
const [a,b]=[party.profile({name:'Alpha',allergies:'fish',avoid:'vegetarian'},'a'),party.profile({name:'Beta',allergies:'avocado'},'b')];
const place=menu[0];

test('one restaurant can offer different dishes for different diners',()=>{
  const group=party.compare(place,[a,b]);
  assert.equal(group.leads,2);
  assert.deepEqual(group.diners.map(d=>d.best.item.dish),['Avocado roll','Salmon shioyaki']);
  const message=party.call({...place,group});
  assert.match(message,/cross-contact/);assert.match(message,/Guest 2/);assert.doesNotMatch(message,/Alpha|Beta/);
});

test('a conflict for one diner cannot be averaged away',()=>{
  const p={...place,options:[]};
  const g=party.compare(p,[a,b]);
  assert.equal(g.conflicts,1);
  assert.equal(party.compare(p,[{...a,active:false},b]).conflicts,0);
  assert.notEqual(party.scope({...p,group:g}),party.scope({...p,group:party.compare(p,[b])}));
});

test('original user data survives upgrade and reloading',()=>{
 const data={profile:{foods:{meals:'Cucumber · Salt'},noDairy:true},saved:['p3'],custom:[place],
   log:{p3:{notes:'Ask first',equipment:'yes'}},cooked:true,contact:'avoid',exclude:['skewer']};
 const before=JSON.parse(JSON.stringify(data));
 party.migrate(data);party.migrate(data);
 assert.equal(data.people.length,1);
 assert.deepEqual(data.people[0].foods,before.profile.foods);
 for(const k of ['saved','custom','log'])assert.deepEqual(data[k],before[k]);
 assert.equal(data.people[0].cooked,true);
 assert.equal(data.people[0].avoid,'Dairy');
 assert.equal(data.people[0].contact,'avoid');
 assert.deepEqual(data.people[0].exclude,['skewer']);
});

test('allergies, custom terms, cooking and uncertain evidence',()=>{
 for(const [avoid,evidence] of [['soy','Tofu'],['dairy','whey'],['peanuts','Ground peanut'],['fish','bonito'],['onions','onion'],['gluten','barley'],['vegan','beef broth'],['sesame','tahini'],['garlic','Garlic rice']]){
   assert.equal(party.check({dish:'Test',evidence},party.profile({avoid},'a')).level,2,avoid);
 }
 assert.equal(party.check({dish:'Plain rice'},b).level,1);
 assert.equal(party.check({type:'raw',dish:'Salmon',evidence:'Salmon'},party.profile({cooked:true},'x')).level,2);
});

test('never treat a single known term as approval of an unfamiliar dish',()=>{
 const d=party.profile({foods:{food:'Cucumber · Salt'}},'a');
 assert.notEqual(party.check({type:'other',dish:'Vegetable plate',evidence:'Cucumber and olives'},d).level,0);
 assert.equal(party.check(place,d).level,2);
});

test('parse areas, nearby cuisines, restrictions, and unsupported requests',()=>{
 const q=search.parse('Find sushi in San José without dairy and peanuts');
 assert.deepEqual(q.areas,['San Jose']);
 assert.deepEqual(q.cuisines,[2]);
 assert.deepEqual(q.avoid.sort(),['dairy','peanuts']);
 assert(search.parse('thai in Santa Clara open now').unsupported.includes('open'));
 assert(search.parse('vegetarian food in the South Bay').areas.includes('Mountain View'));
 assert.deepEqual(search.parse('show me phở in Mountain View').cuisines,[3]);
 assert.deepEqual(search.parse('sushi near San Jose with no shellfish').avoid,['shellfish']);
 assert.deepEqual(search.parse('dairy-free Thai in Santa Clara').text,[]);
 assert.deepEqual(search.parse('near South San Francisco').areas,['South San Francisco']);
});

test('every requested South Bay city has multi-dish menu evidence',()=>{
 for(const city of ['San Jose','Santa Clara','Mountain View']){
  const q=search.parse('sushi in '+city);
  assert(menu.some(p=>p.options?.length>=2&&search.matches({...p,group:party.compare(p,[])},q)));
 }
});

test('unrecognized ingredients need review even in a known request type',()=>{
 const person=party.profile({foods:{List:'Salmon'}},'tester');
 assert.equal(party.check({dish:'Salmon sashimi',type:'raw',evidence:'Salmon'},person).level,0);
 assert.equal(party.check({dish:'Salmon sashimi',type:'raw',evidence:'Salmon with olives'},person).level,1);
 assert.deepEqual(search.parse('Pad Thai in Santa Clara for everyone without peanuts').foods,['pad thai']);
});

test('load scripts in page order, open restaurant cards and search after upgrade',async()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const data={saved:['p0'],profile:{foods:{a:'Salmon · Salt'},noDairy:true},log:{p0:{notes:'test note'}}};
 const nodes={};
 const get=id=>nodes[id]??={value:'',setAttribute(){},showModal(){this.open=true},close(){this.open=false}};
 const app={window:{addEventListener(){}},location:{hash:''},document:{getElementById:get},localStorage:{getItem:()=>JSON.stringify(data),setItem(){}},
   fetch:async()=>({ok:true,json:async()=>({places:menu})})};
 vm.createContext(app);
 const html=fs.readFileSync('public/index.html','utf8');
 for(const [,file] of html.matchAll(/<script src="([^"]+)"/g)){
   vm.runInContext(fs.readFileSync('public/'+file,'utf8'),app,{filename:file});
 }
 await new Promise(resolve=>setImmediate(resolve));
 assert(get('grid').innerHTML.includes('data-place="p0"'));
 get('grid').onclick({target:{closest:sel=>sel==='[data-place]'?{dataset:{place:'p0'}}:null}});
 assert(get('dialog').open);
 assert(get('inside').innerHTML.includes('Dish ideas by diner'));
 assert(get('inside').innerHTML.includes('test note'));
 get('search').value='sushi in Mountain View without peanuts';
 get('search').oninput();
 assert(get('grid').innerHTML.includes('Eighty-Eight'));
});

test('plain language exclusions and exact chicken pho searches',()=>{
 const q=search.parse('I am allergic to peanuts and my partner is lactose intolerant');
 assert.deepEqual(q.avoid.sort(),['lactose','peanuts']);
 assert.deepEqual(q.text,[]);
 const s=search.parse('No dairy, no nuts, sushi in Mountain View');
 assert.deepEqual(s.avoid.sort(),['dairy','nuts']);
 assert.deepEqual(s.cuisines,[2]);
 const food=search.parse('Chicken pho in San José').foods;
 assert.equal(search.hasFoods({dish:'Chicken with rice noodles'},food),false);
 assert.equal(search.hasFoods({dish:'Phở gà'},food),true);
});
