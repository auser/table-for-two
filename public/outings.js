// Civil times always refer to the Bay Area, regardless of the viewer's timezone.
const Outings=(()=>{
 const clock=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 function pacific(now=new Date()){
   const p=Object.fromEntries(clock.formatToParts(now).map(x=>[x.type,x.value]));
   return {date:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute};
 }
 const days=['Su','Mo','Tu','We','Th','Fr','Sa'];
 const minutes=t=>Number(t.slice(0,-3))*60+Number(t.slice(-2));
 const display=n=>((Math.floor(n/60)%12)||12)+':'+String(n%60).padStart(2,'0')+(n%1440<720?' am':' pm');
 const weekday=date=>new Date(date+'T12:00Z').getUTCDay();
 function selectors(text){
   if(!text)return [0,1,2,3,4,5,6];
   const result=new Set();
   for(const part of text.split(',')){
     const [first,last=first]=part.split('-');
     let i=days.indexOf(first),end=days.indexOf(last);
     if(i<0||end<0)return null;
     for(;;i=(i+1)%7){result.add(i);if(i===end)break}
   }
   return result;
 }
 // Only ordinary weekly OSM rules. Refuse the whole schedule on unknown
 // conditions, holidays, comments, open-ended ranges or ambiguous overrides.
 const schedules=new Map();
 function parse(raw){
   if(typeof raw!=='string'||!raw.trim()||raw.length>800)return null;
   const week=Array.from({length:7},()=>[]);
   const cleaned=raw.trim().replace(/\s*([,-])\s*/g,'$1');
   for(const rule of cleaned.split(';')){
     const parts=rule.trim().match(/^(?:([A-Z][a-z](?:[-,][A-Z][a-z])*)\s+)?(.+)$/);
     if(!parts||/[A-Za-z]{2}-[A-Za-z]{2}-/.test(parts[1]))return null;
     const on=selectors(parts[1]);
     if(!on)return null;
     const ranges=[];
     const spec=parts[2]==='24/7'?'00:00-24:00':parts[2];
     if(!/^(off|closed)$/.test(spec))for(const span of spec.split(',')){
       if(!/^([01]?\d|2[0-3]):[0-5]\d-(([01]?\d|2[0-3]):[0-5]\d|24:00)$/.test(span))return null;
       const [from,to]=span.split('-').map(minutes);
       if(from===to)return null;
       ranges.push([from,to+(to<from?1440:0)]);
     }
     for(const day of on)week[day]=ranges;
   }
   return week;
 }
 function hours(raw,when){
   if(!schedules.has(raw)){
     if(schedules.size>4096)schedules.clear();
     schedules.set(raw,parse(raw));
   }
   const week=schedules.get(raw);
   if(!week)return {status:'unknown',label:raw?'Check hours':'Hours unlisted'};
   if(raw==='24/7')return {status:'open',label:'Open 24 hours'};
   const day=weekday(when.date),t=minutes(when.time);
   for(const offset of [0,1]){
     for(const [start,end] of week[(day+7-offset)%7]){
       if(start<=t+offset*1440&&t+offset*1440<end)
         return {status:'open',label:'Open until '+display(end)};
     }
   }
   const next=week[day].map(([start])=>start).filter(start=>start>t).sort((a,b)=>a-b)[0];
   return {status:'closed',label:next?'Closed · Opens '+display(next):'Closed'};
 }
 function inBay(p){
   return p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&p.lat>=36.8&&p.lat<=38.95&&p.lng>=-123.6&&p.lng<=-121.2;
 }
 function miles(p,coords){
   if(!p||!Array.isArray(coords)||!coords.every(Number.isFinite)||coords.length!==2)return Infinity;
   const [lat,lng]=coords,rad=Math.PI/180;
   const a=Math.sin((p.lat-lat)*rad/2)**2+Math.cos(p.lat*rad)*Math.cos(lat*rad)*Math.sin((p.lng-lng)*rad/2)**2;
   return 3958.76*2*Math.asin(Math.min(1,Math.sqrt(a)));
 }
 function approximate(p){
   return {lat:Math.round(p.lat*100)/100,lng:Math.round(p.lng*100)/100,name:'Bay Area',label:'Selected area',pin:true};
 }
 function radius(mi,pin){
   // Include the furthest corner of the rounded 0.01 degree lookup cell.
   return [2,5,10,20].find(k=>k>=mi*1.609344+(pin?0.8:0));
 }
 function intent(input,now=pacific()){
   const result={};
   let text=input.replace(/\bopen now\b/i,()=>{result.mode='now';return ' '});
   text=text.replace(/\b(?:open\s+)?(?:(tonight|today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\s+)?at\s+(1[0-2]|[1-9])(?::([0-5]\d))?\s*(am|pm)\b(?:\s+(tonight|today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b)?/i,(_,day,h,m,period,after)=>{
     day=(day||after)?.toLowerCase();
     const index=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'].indexOf(day);
     const shift=day==='tomorrow'?1:index<0?0:(index+7-weekday(now.date))%7;
     result.date=new Date(Date.parse(now.date+'T12:00Z')+86400000*shift).toISOString().slice(0,10);
     result.time=String(Number(h)%12+(period.toLowerCase()==='pm'?12:0)).padStart(2,'0')+':'+(m||'00');
     result.mode='at';return ' ';
   });
   text=text.replace(/\bwithin (0\.5|1|2|3|5|10) (?:miles?|mi)\b/i,(_,n)=>{result.radius=Number(n);return ' '});
   text=text.replace(/\b(?:near|around|by|of) (my place|their place|date spot|me)\b/i,(_,where)=>{
     result.origin=where.toLowerCase();return ' ';
   });
   text=text.replace(/\b(?:meet halfway|halfway(?: between (?:our homes|us|our places))?|equal drive times?|similar drives?)\b/i,()=>{result.meet=true;return ' '});
   return {...result,text:text.replace(/\s+/g,' ').trim()};
 }
 return {pacific,hours,miles,approximate,radius,inBay,intent,minutes,display};
})();
if(typeof module!=='undefined')module.exports=Outings;
