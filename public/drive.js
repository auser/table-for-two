// Road geometry comes from OSRM. All time-of-week calculations run here.
// PeMS measurements compiled by Ben Krasnow, pinned so station order and
// speed offsets cannot drift apart. No query or coordinates go to this host.
const Drive=(()=>{
 const dataRoot='https://raw.githubusercontent.com/benkrasnow/Bay_Area_traffic_data/dc6983f80d59e196f0565972ff1a6c8df832dce8/data/';
 const options={credentials:'omit',referrerPolicy:'no-referrer'};
 const week=7*288;
 let historyPromise;
 async function loadHistory(){
   const get=async name=>{
     const response=await fetch(dataRoot+name,{...options,signal:AbortSignal.timeout(16000)});
     if(!response.ok)throw Error('Traffic download unavailable.');
     return response;
   };
   const {rows}=await (await get('stations.json')).json();
   const years=await Promise.allSettled([2024,2025,2026].map(async year=>{
     const bytes=new Uint8Array(await (await get('map_'+year+'.bin.gz')).arrayBuffer());
     const raw=bytes[0]===31&&bytes[1]===139?new Uint8Array(await new Response(
       new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):bytes;
     if(raw.length!==rows.length*week)throw Error('Invalid speed data.');
     return raw;
   }));
   const maps=years.filter(x=>x.status==='fulfilled').map(x=>x.value);
   if(!maps.length)throw Error('No measurements.');
   return index(rows,maps);
 }
 function traffic(){
   if(!historyPromise)historyPromise=loadHistory().catch(()=>{historyPromise=null;return null});
   return historyPromise;
 }
 const dx=(a,b)=>(b[0]-a[0])*88000,dy=(a,b)=>(b[1]-a[1])*111200;
 const meters=(a,b)=>Math.hypot(dx(a,b),dy(a,b));
 function index(rows,maps){
   const corridors=new Map(),roads=new Map();
   rows.forEach(([,road,dir,lat,lng,pm],i)=>{
     const key=road+dir;
     if(!corridors.has(key))corridors.set(key,[]);
     corridors.get(key).push({road,dir,i,pm,point:[lng,lat]});
   });
   // Increasing California postmiles normally follow signed north/east.
   // Local tangents handle bends where compass bearing alone is misleading.
   for(const list of corridors.values()){
     list.sort((a,b)=>a.pm-b.pm);
     list.forEach((s,i)=>{
       const a=(list[i-1]||s).point,b=(list[i+1]||s).point;
       const len=meters(a,b);
       if(len<10)return;
       const sign=/[NE]/.test(s.dir)?1:-1;
       s.x=sign*dx(a,b)/len;s.y=sign*dy(a,b)/len;
       if(!roads.has(s.road))roads.set(s.road,[]);
       roads.get(s.road).push(s);
     });
   }
   return {roads,maps,count:rows.length};
 }
 function typical(history,stations,a,b,minute){
   const len=meters(a,b);
   if(!len)return null;
   const center=[(a[0]+b[0])/2,(a[1]+b[1])/2];
   const slot=Math.floor(minute/5);
   let best=1600,mph=null;
   for(const s of stations){
     if(dx(a,b)*s.x+dy(a,b)*s.y<len*0.5)continue;
     const dist=meters(center,s.point);
     if(dist>=best)continue;
     let sum=0,n=0;
     for(const map of history.maps)for(let k=-2;k<=2;k++){
       const speed=map[((slot+k+week)%week)*history.count+s.i];
       if(speed>0&&speed<=100){sum+=speed;n++}
     }
     if(n>=3){mph=sum/n;best=dist}
   }
   return mph;
 }
 function estimate(leg,history,when,arrive){
   if(!leg||!Number.isFinite(leg.duration)||leg.duration<0||!Number.isFinite(leg.distance)||leg.distance<0)return null;
   const weekday=(new Date(when.date+'T12:00Z').getUTCDay()+6)%7;
   const target=weekday*1440+Number(when.time.slice(0,2))*60+Number(when.time.slice(3,5));
   let elapsed=0,covered=0;
   const steps=leg.steps||[];
   // Work backward for arrive-by searches. Split long freeway instructions
   // along their actual shape to sample different detectors as time changes.
   const ordered=arrive?steps.slice().reverse():steps;
   for(const step of ordered){
     const road=Number(step.ref?.match(/\b(?:I|US|CA)[ -](\d+)\b/)?.[1]);
     const stations=history?.roads.get(road);
     const line=step.geometry?.coordinates;
     if(!stations||!line?.length||!step.distance||!step.duration){elapsed+=step.duration;continue}
     const chunks=[];
     let start=line[0],length=0,total=0;
     for(let i=1;i<line.length;i++){
       length+=meters(line[i-1],line[i]);
       if(length>=500||i===line.length-1){
         if(length>0)chunks.push({a:start,b:line[i],length});
         total+=length;length=0;start=line[i];
       }
     }
     if(!total){elapsed+=step.duration;continue}
     if(arrive)chunks.reverse();
     for(const {a,b,length} of chunks){
       const fraction=length/total,base=step.duration*fraction;
       const moment=target+(arrive?-1:1)*(elapsed+base/2)/60;
       const speed=typical(history,stations,a,b,moment);
       if(speed)covered+=step.distance*fraction;
       // Only add congestion delay when measured speeds are slower.
       elapsed+=speed?Math.max(base,step.distance*fraction/(speed*0.44704)):base;
     }
   }
   const seconds=Math.max(leg.duration,elapsed);
   if(!Number.isFinite(seconds))return null;
   return {seconds,minutes:Math.ceil((seconds-1e-6)/60),miles:leg.distance/1609.344,covered:Math.round(covered),delay:Math.round(seconds-leg.duration)};
 }
 const rounded=p=>[Number(p.lng.toFixed(3)),Number(p.lat.toFixed(3))];
 const destination=p=>[p.coordinates[1],p.coordinates[0]];
 let nextRequest=0;
 async function request(service,coords,params,signal){
   // Respect the public demo service's rate limit, including on cancellation.
   while(Date.now()<nextRequest){
     await new Promise(resolve=>setTimeout(resolve,nextRequest-Date.now()));
     signal.throwIfAborted();
   }
   signal.throwIfAborted();
   nextRequest=Date.now()+1150;
   const path=coords.map(c=>c.join(',')).join(';');
   const url='https://router.project-osrm.org/'+service+'/v1/driving/'+path+'?'+params+'&generate_hints=false';
   const res=await fetch(url,{...options,cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(19000)])});
   if(!res.ok)throw Error('Road routing unavailable. No driving times were assumed.');
   const data=await res.json();
   if(data.code!=='Ok')throw Error('No road route found.');
   return data;
 }
 async function legs(coords,signal){
   const data=await request('route',coords,'overview=false&steps=true&geometries=geojson&continue_straight=false',signal);
   const items=data.routes?.[0]?.legs;
   if(items?.length!==coords.length-1)throw Error('Incomplete driving directions.');
   return items;
 }
 async function center(points,signal){
   if(points.length===1)return points[0];
   const [route]=await legs(points.map(rounded),signal);
   let left=route.duration/2;
   for(const step of route.steps){
     if(left>step.duration){left-=step.duration;continue}
     const line=step.geometry.coordinates;
     let dist=left/Math.max(1,step.duration)*step.distance;
     for(let i=1;i<line.length;i++){
       const length=meters(line[i-1],line[i]);
       if(dist<=length&&length){
         const [lng,lat]=line[i-1].map((v,j)=>v+(line[i][j]-v)*dist/length);
         return {lat,lng,name:'Similar drives'};
       }
       dist-=length;
     }
     const [lng,lat]=line.at(-1);
     return {lat,lng,name:'Similar drives'};
   }
   return {...points[0],name:'Similar drives'};
 }
 function compare(a,b){return a.gap-b.gap||a.longest-b.longest}
 function summary(times){
   if(!times.length||times.some(t=>!t||!Number.isFinite(t.minutes)))return null;
   const values=times.map(t=>t.minutes);
   return {times,longest:Math.max(...values),gap:Math.max(...values)-Math.min(...values)};
 }
 function fits(result,plan){
   return !!result&&result.times.length===plan.points.length&&result.longest<=plan.max&&result.gap<=plan.gap&&
     (!plan.maxMiles||result.times.every(t=>Number.isFinite(t.miles)&&t.miles<=plan.maxMiles));
 }
 async function calculate(plan,rows,when,arrive,signal,progress){
   if(!rows.length)return;
   const origins=plan.points.map(rounded),targets=rows.slice(0,80);
   const historical=traffic();
   const ids=origins.map((_,i)=>i).join(';'),to=targets.map((_,i)=>i+origins.length).join(';');
   const table=await request('table',origins.concat(targets.map(destination)),'sources='+ids+'&destinations='+to,signal);
   const choices=[];
   targets.forEach((p,i)=>{
     const values=origins.map((_,j)=>table.durations?.[j]?.[i]);
     if(values.some(v=>!Number.isFinite(v)||v<0||v>plan.max*60))return;
     const max=Math.max(...values),diff=max-Math.min(...values);
     choices.push({p,score:max+diff*2});
   });
   choices.sort((a,b)=>a.score-b.score);
   return details(plan,origins,choices.slice(0,20).map(x=>x.p),targets.length,historical,when,arrive,signal,progress);
 }
 // Mutual picks already form a bounded shortlist. Check every mapped open
 // branch, without sending diner preferences or the proposed time to OSRM.
 async function mutual(plan,rows,when,signal,progress){
   if(!rows.length)return;
   return details(plan,plan.points.map(rounded),rows,rows.length,traffic(),when,true,signal,progress,true);
 }
 async function details(plan,origins,rows,screened,historical,when,arrive,signal,progress,all=false){
   const history=await historical;
   signal.throwIfAborted();
   plan.history=!!history;
   plan.total=rows.length;
   plan.screened=screened;
   for(let start=0;start<plan.total;start+=5){
     const batch=rows.slice(start,start+5);
     // Let each waypoint reverse direction. Only outbound legs count.
     const coords=[];
     for(const p of batch)for(const home of origins)coords.push(home,destination(p));
     let routes;
     try{routes=await legs(coords,signal)}
     catch(error){
       signal.throwIfAborted();
       if(all){plan.partial=true;progress();continue}
       if(!plan.results.size)throw error;
       plan.partial=true;
       return;
     }
     signal.throwIfAborted();
     batch.forEach((p,i)=>{
       const times=origins.map((_,j)=>estimate(routes[2*(i*origins.length+j)],history,when,arrive));
       const result=summary(times);
       if(result)plan.results.set(p.id,result);
     });
     progress();
   }
 }
 return {calculate,mutual,estimate,center,index,rounded,summary,compare,fits};
})();
if(typeof module!=='undefined')module.exports=Drive;
