const test=require('node:test');
const assert=require('node:assert/strict');
const Fit=require('../public/date-fit');
const Drive=require('../public/drive');
const Outings=require('../public/outings');
const Party=require('../public/party');
const plan={points:[{},{}],max:45,gap:10};
const when={date:'2027-01-08',time:'19:00'};
const open=Outings.hours('Fr 17:00-21:00',when);
const route=(a,b)=>Drive.summary([{minutes:a},{minutes:b}]);
const people=[Party.profile({name:'A',avoid:'milk'},'a'),Party.profile({name:'B',avoid:'salmon'},'b')];
function menu(name,dishes){
 const [first,...options]=dishes.map(dish=>({dish,type:'other',evidence:dish}));
 const p={id:name,name,coordinates:[37.45,-122.2],...first,options};
 return {...p,group:Party.compare(p,people)};
}
function fit(p,a=20,b=23){return Fit.assess(p,plan,true,false,open,route(a,b))}
test('date ordering favors the most limited diner, then the gap, then the longer drive',()=>{
 const limited=menu('Limited',['Rice','Salmon','Salmon toast','Salmon bowl']);
 const choices=menu('Choices',['Rice','Banana']);
 const other=menu('Other',['Rice','Banana']);
 const nearer=menu('Nearer',['Rice','Banana']);
 const rows=[fit(limited,10,10),fit(choices,31,34),fit(other,37,38),fit(nearer,22,23)];
 assert.deepEqual(rows.sort(Fit.compare).map(x=>x.p.name),['Nearer','Other','Choices','Limited']);
 assert.equal(fit(menu('Repeat',['Rice','rice','Rice'])).minimum,1);
});
test('different dishes can cover the two diners and restrictions are rechecked',()=>{
 const p=menu('Pick',['Milk','Salmon']);
 assert.deepEqual(fit(p).reasons,[]);
 const updated=Party.profile({avoid:'milk, salmon'},'a');
 assert.ok(fit({...p,group:Party.compare(p,[updated,people[1]])}).reasons.includes('Dietary conflict'));
});
test('a mutual pick cannot override unknown evidence, refusals or schedule and drive limits',()=>{
 const p=menu('Pick',['Rice']);
 const check=(o={})=>Fit.assess({...p,...o.place},plan,o.eligible??true,!!o.blocked,o.open||open,o.trip??route(19,19));
 for(const input of [
   {blocked:true},{eligible:false},{place:{unread:true}},{place:{retired:true}},
   {place:{reviewOnly:true}},{place:{coordinates:null}},{place:{group:Party.compare(p,[])}},
   {trip:route(10,21)},{trip:route(42,46)},{trip:Drive.summary([{minutes:19}])},
   {open:Outings.hours('Fr 12:00-19:00',when)},{open:Outings.hours('',when)}
 ])assert.ok(check(input).reasons.length);
 assert.ok(Fit.assess(p,plan,true,false,open,null).reasons.includes('Route unavailable'));
 assert.deepEqual(check({trip:route(35,45)}).reasons,[]);
});
test('only future unambiguous Pacific appointments are accepted',()=>{
 const now={date:'2027-01-07',time:'19:00'};
 assert.ok(Fit.future(when,now));
 assert.ok(!Fit.future(now,now));
 for(const [date,time] of [['2027-02-30','16:00'],['2027-03-14','02:30'],['2027-11-07','01:30'],['2027-01-08','26:00']])
   assert.ok(!Fit.future({date,time},now));
});
