// This module can only rank dishes that passed the existing group checks.
// Opening hours and routes can disqualify a restaurant, never clear a dish.
const DateFit=(()=>{
 const hours=typeof module!=='undefined'?require('./outings'):Outings;
 const roads=typeof module!=='undefined'?require('./drive'):Drive;
 function future(when,now=hours.pacific()){
   if(!/^\d{4}-\d{2}-\d{2}$/.test(when.date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(when.time))return false;
   const stamp=new Date(when.date+'T'+when.time+':00Z');
   if(!Number.isFinite(+stamp)||stamp.toISOString().slice(0,10)!==when.date||when.date+when.time<=now.date+now.time)return false;
   // Pacific time may skip or repeat a clock hour. Require one unambiguous instant.
   return [7,8].filter(offset=>{
     const local=hours.pacific(new Date(+stamp+offset*3600000));
     return local.date===when.date&&local.time===when.time;
   }).length===1;
 }
 function assess(p,plan,eligible,refused,open,route){
   const reasons=[];
   if(refused)reasons.push('Kitchen declined');
   else if(p.retired||p.unread)reasons.push('Menu unavailable');
   else if(p.group.conflicts)reasons.push('Dietary conflict');
   else if(!eligible||p.reviewOnly||p.reviewIndex||!p.group.diners.length||p.group.unknown)reasons.push('Check ingredients');
   const counts=p.group.diners.map(d=>new Set(d.choices.filter(c=>c.level===0)
     .map(c=>c.item.dish.trim().toLowerCase())).size);
   if(!reasons.length&&counts.some(n=>n===0))reasons.push('No dish for every diner');
   const mapped=hours.inBay({lat:p.coordinates?.[0],lng:p.coordinates?.[1]});
   if(!mapped)reasons.push('Missing location');
   if(open.status!=='open')reasons.push(open.status==='closed'?'Closed at arrival':'Hours unknown');
   if(mapped&&open.status==='open'){
     if(!route||route.times?.length!==2||route.times.some(t=>!Number.isFinite(t.minutes)||t.minutes<0))reasons.push('Route unavailable');
     else if(!roads.fits(route,plan)){
       if(route.longest>plan.max)reasons.push(route.longest+' min drive exceeds limit');
       if(route.gap>plan.gap)reasons.push(route.gap+' min apart');
       if(plan.maxMiles&&route.times.some(t=>t.miles>plan.maxMiles))reasons.push('Over mileage limit');
       if(!reasons.length)reasons.push('Drive outside limits');
     }
   }
   return {p,reasons,route,minimum:counts.length?Math.min(...counts):0,total:counts.reduce((n,v)=>n+v,0)};
 }
 function compare(a,b){
   return b.minimum-a.minimum||roads.compare(a.route,b.route)||b.total-a.total||
     a.p.name.localeCompare(b.p.name)||a.p.id.localeCompare(b.p.id);
 }
 return {assess,compare,future};
})();
if(typeof module!=='undefined')module.exports=DateFit;
