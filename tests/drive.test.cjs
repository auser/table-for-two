const test=require('node:test');
const assert=require('node:assert/strict');
const Drive=require('../public/drive');
const Outings=require('../public/outings');
const north=[[-122,37],[-122,37.009]],south=north.slice().reverse();
const leg=(coords=north,ref='US 101')=>({distance:1000,duration:60,steps:[
 {distance:1000,duration:60,ref,geometry:{coordinates:coords}}
]});
const day={date:'2027-01-08',time:'17:30'};
function data(){
 const rows=['N','S'].flatMap(dir=>north.map(([lon,lat],pm)=>[0,101,dir,lat,lon,pm]));
 const map=new Uint8Array(rows.length*7*288).fill(255);
 // Congestion on Friday northbound only.
 for(let t=17*12;t<18*12;t++){
   const first=(4*288+t)*rows.length;
   map[first]=map[first+1]=20;
   map[first+2]=map[first+3]=65;
 }
 return Drive.index(rows,[map]);
}
test('weekday, arrival time, freeway and travel direction control the adjustment',()=>{
 const d=data(),r=Drive.estimate(leg(),d,day,true);
 assert.equal(r.covered,1000);
 assert.equal(r.minutes,2);
 assert(r.delay>45);
 assert.equal(Drive.estimate(leg(south),d,day,true).minutes,1);
 assert.equal(Drive.estimate(leg(),d,{...day,time:'21:30'},true).covered,0);
 assert.equal(Drive.estimate(leg(),d,{...day,date:'2027-01-09'},true).minutes,1);
 assert.equal(Drive.estimate(leg(north,'I 280'),d,day,true).covered,0);
});
test('arrive by works backward through the last local leg',()=>{
 const route=leg();
 route.steps.push({distance:5000,duration:1800,geometry:{coordinates:north}});
 route.duration+=1800;route.distance+=5000;
 assert.equal(Drive.estimate(route,data(),{...day,time:'18:15'},true).minutes,32);
 assert.equal(Drive.estimate(route,data(),{...day,time:'18:15'},false).minutes,31);
});
test('no traffic data uses road time, missing routes stay missing',()=>{
 const r=Drive.estimate(leg(),null,day,true);
 assert.equal(r.covered,0);assert.equal(r.minutes,1);
 assert(Math.abs(r.miles-0.62137)<.001);
 assert.equal(Drive.estimate(null,null,day,true),null);
 assert.equal(Drive.summary([r,null]),null);
});
test('both drivers must meet time, road distance and difference limits',()=>{
 const pair=(a,b)=>Drive.summary([{minutes:a,miles:8},{minutes:b,miles:9}]);
 const plan={max:45,gap:10,points:[{},{}],maxMiles:9};
 assert(Drive.fits(pair(35,45),plan));
 assert(!Drive.fits(pair(35,46),plan));
 assert(!Drive.fits(pair(28,39),plan));
 assert(!Drive.fits(pair(28,30),{...plan,maxMiles:8}));
 assert(!Drive.fits(Drive.summary([{minutes:25,miles:6}]),plan));
 assert(!Drive.fits(null,plan));
 assert(Drive.compare(pair(22,24),pair(18,21))<0);
 assert(Drive.compare(pair(18,21),pair(22,25))<0);
});
test('starting points are rounded and the route planner does not take profile fields',()=>{
 assert.deepEqual(Drive.rounded({lat:37.77493,lng:-122.41942,name:'My place'}),[-122.419,37.775]);
 const q=Outings.intent('sushi halfway between us Friday at 7 pm without dairy',day);
 assert(q.meet);assert.equal(q.time,'19:00');assert.equal(q.text,'sushi without dairy');
});
