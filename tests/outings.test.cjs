const test=require('node:test');
const assert=require('node:assert/strict');
const o=require('../public/outings');
const Live=require('../public/live');
const query=require('../public/search');
const status=(raw,time,date='2026-12-29')=>o.hours(raw,{date,time}).status;
test('Pacific time across midnight and daylight saving',()=>{
 assert.deepEqual(o.pacific(new Date('2026-12-30T03:00:00Z')),{date:'2026-12-29',time:'19:00'});
 assert.deepEqual(o.pacific(new Date('2026-07-01T07:05:00Z')),{date:'2026-07-01',time:'00:05'});
});
test('lunch break, explicit day off and exact closing time',()=>{
 const raw='Mo-Fr 11:00-14:30, 17:00-21:30; We off';
 for(const t of ['11:00','14:29','17:00','21:29'])assert.equal(status(raw,t),'open');
 for(const t of ['10:59','14:30','16:59','21:30'])assert.equal(status(raw,t),'closed');
 assert.equal(status(raw,'19:00','2026-12-30'),'closed');
 assert.equal(status('Mo,We-Fr 09:00-22:00','17:00'),'closed');
 assert.equal(status('Fr-Tu 09:00-22:00','17:00'),'open');
});
test('overnight means the previous service day, including week rollover',()=>{
 const raw='Fr-Sa 17:00-02:00';
 assert.equal(status(raw,'01:00','2027-01-01'),'closed');
 assert.equal(status(raw,'01:00','2027-01-03'),'open');
 assert.equal(status(raw,'02:00','2027-01-03'),'closed');
 assert.equal(status('24/7','00:00'),'open');
 assert.equal(status('00:00-24:00','23:59'),'open');
});
test('missing, malformed or conditional schedules cannot pass an open filter',()=>{
 for(const raw of ['',null,'Mo 11:00+','Mo-Su 10:00-21:00; PH off','Mo-Su 17:00-25:00','24/7; closed Christmas','Mo-Xx 11:00-15:00','17:00-18:63'])
   assert.equal(status(raw,'18:00'),'unknown',raw);
});
test('private origin remains local and live rows preserve public hours',async t=>{
 const exact={lat:37.386118,lng:-122.083853,name:'My place'};
 const approx=o.approximate(exact);
 assert.deepEqual([approx.lat,approx.lng],[37.39,-122.08]);
 assert(o.miles(exact,[37.386118,-122.083853])===0);
 assert(o.miles(exact,[37.486118,-122.083853])>6.9);
 assert.equal(o.miles(exact),Infinity);
 for(const mi of [.5,1,2,3,5,10])assert(o.radius(mi,true)>mi*1.609344+0.79);
 const original=global.fetch;
 t.after(()=>{global.fetch=original});
 global.fetch=async url=>{
   assert.match(String(url),/lat=37.39&lng=-122.08&km=5$/);
   return {ok:true,json:async()=>({elements:[{type:'node',id:1,lat:37.39,lon:-122.08,tags:{website:'https://example.org',name:'Test',opening_hours:'24/7'}}]})};
 };
 const [row]=await Live.nearby(approx,o.radius(2,true),new AbortController().signal);
 assert.equal(row.openingHours,'24/7');
 assert(!JSON.stringify(row).includes('My place'));
});
test('pull out time and proximity without losing dietary constraints',()=>{
 const now={date:'2026-12-29',time:'11:00'};
 const r=o.intent('sushi for everyone without dairy within 2 miles of my place Friday at 7:30 pm',now);
 assert.equal(r.date,'2027-01-01');
 assert.equal(r.time,'19:30');
 assert.equal(r.radius,2);
 assert.equal(r.origin,'my place');
 assert(query.parse(r.text).group);
 assert.deepEqual(query.parse(r.text).avoid,['dairy']);
 assert.equal(o.intent('open now').mode,'now');
 assert.equal(o.intent('open tomorrow at 12 am',now).time,'00:00');
});
