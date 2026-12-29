// A date is local to this tab. Leaving Both, changing either starting point
// or ending the pairing cancels lookups and discards the routing permission.
const DateNight=(()=>{
 let session,checked=[],draft;
 const origins=()=>slots.slice(0,2).map(s=>pointFor(s));
 const names=()=>activeDiners().map(d=>d.name).join(', ');
 function validParty(one){
   const people=activeDiners();
   const followed=Pairing.load('receive');
   return (!followed||people.some(d=>d.id===followed.diner))&&
     (people.length>=2||people.length===1&&people[0].id===one);
 }
 function edit(){
   if(!Together.both())return;
   const now=Outings.pacific(),previous=trip.mode==='at'?trip:draft;
   const date=previous&&DateFit.future(previous,now)?previous.date:now.time<'19:00'?now.date:
     new Date(Date.parse(now.date+'T12:00Z')+86400000).toISOString().slice(0,10);
   const drive=previous?.drive||{},people=activeDiners(),points=origins();
   const one=people.length===1?people[0].id:null;
   const signature=JSON.stringify(people);
   const ready=points.every(Boolean)&&validParty(one);
   const limits=(values,selected)=>opts(values.map(n=>[n,n+' min']),selected);
   show('<div class="over">Saved · Both</div><h2 id="dt">Plan our date</h2>'+
     '<p>Check each diner’s menu options, opening hours at arrival and the drive from both places.</p>'+
     '<div class="pinShare"><b>'+esc(names()||'Choose your diners')+'</b>'+
     '<p class="small">'+slots.slice(0,2).map((slot,i)=>slot+(points[i]?' ✓':' needed')).join(' · ')+'</p>'+
     (!validParty(one)?'<p class="warn">Select the diners for this date, including the connected profile.</p>':'')+
     '<button class="text" id="datePeople">Manage diners &amp; starting points</button></div>'+
     (ready?'<form id="dateForm">'+
       (one?'<label class="routeConsent"><input id="oneDiner" type="checkbox" required>Only '+esc(people[0].name)+' has food preferences to check on this date.</label>':'')+
       '<div class="dateFields"><label class="entry">Date<input type="date" id="dateDay" required min="'+now.date+'" value="'+date+'"></label>'+
       '<label class="entry">Arrive by (PT)<input type="time" id="dateAt" required value="'+(previous?.time||'19:00')+'"></label>'+
       '<label class="entry">Max drive each<select id="dateMax">'+limits([15,20,30,45,60,75,90],drive.max||45)+'</select></label>'+
       '<label class="entry">Max difference<select id="dateGap">'+limits([3,5,10,15,20,30],drive.gap||10)+'</select></label></div>'+
       '<p class="small muted">Weekly hours can change. Drive estimates use typical freeway traffic where available. Verify special hours, last orders and the kitchen’s preparation.</p>'+
       '<label class="routeConsent"><input id="dateConsent" type="checkbox" autocomplete="off" required>Compare drives with OSRM using both starting points rounded to 0.001° and restaurant locations. Check missing public listings and menus. Include new mutual picks while this view is open.</label>'+
       '<p class="small muted">Your date and food preferences stay out of route requests. Approximate locations can reveal your home.</p>'+
       '<div class="btns"><button class="primary">Rank our picks</button><button class="outline" type="button" id="cancelDate">Cancel</button></div></form>':
       '<p class="small">Set both starting points and choose who’s eating, then return to Both.</p>'));
   $('datePeople').onclick=managePeople;
   if(!ready)return;
   $('cancelDate').onclick=()=>modal.close();
   $('dateForm').onsubmit=e=>{
     e.preventDefault();
     const when={date:$('dateDay').value,time:$('dateAt').value};
     if(!DateFit.future(when)){
       $('feedback').textContent='Choose a future Pacific time. Avoid the skipped or repeated hour during a clock change.';return;
     }
     if(!Together.both()||JSON.stringify(points)!==JSON.stringify(origins())||
        !validParty(one)||JSON.stringify(activeDiners())!==signature){
       $('feedback').textContent='The diners or starting points changed. Reopen the planner to review.';return;
     }
     const drive={points,max:+$('dateMax').value,gap:+$('dateGap').value,maxMiles:0,results:new Map()};
     draft={...when,drive:{max:drive.max,gap:drive.gap}};
     modal.close();leaveCity();
     $('area').value='';$('search').value='';category=-1;visibleCount=36;
     for(const k of ['matchesOnly','hideDairy','autoOnly'])$(k).checked=false;
     trip={mode:'at',...when,drive,point:pointFor('Halfway'),dateNight:true,one,updates:new Map()};
     render();
   };
 }
 function stop(){
   session?.controller?.abort();
   if(session)clearTimeout(session.expire);
   session=null;checked=[];
 }
 function prepare(){
   const panel=$('datePanel'),both=Together.both();
   if(trip.dateNight&&(!both||!validParty(trip.one)||!DateFit.future(trip)||
      JSON.stringify(origins())!==JSON.stringify(trip.drive.points)))trip={mode:'any'};
   if(session!==trip){
     if(session)stop();
     if(trip.dateNight){
       session=trip;
       const check=()=>{
         if(!session)return;
         if(!DateFit.future(session)){clearPlan();return}
         session.expire=setTimeout(check,30000);
       };
       check();
     }
   }
   panel.hidden=!both;
   $('finder').hidden=$('cuisineTools').hidden=!!session;
   if(!both)return;
   if(!session){
     panel.innerHTML='<div class="dateIntro"><div><strong>Plan our date</strong><p class="small">Compare menu options, hours and both drives.</p></div>'+
       '<button class="primary" id="rankDate">Rank for our date</button></div>';
     $('rankDate').onclick=edit;
   }
 }
 function refreshable(p){
   return (p.retired||p.unread||!p.openingHours)&&/^osm[nwr]\d+$/.test(p.id)&&Outings.inBay({lat:p.coordinates?.[0],lng:p.coordinates?.[1]});
 }
 async function refresh(p,signal){
   const [lat,lng]=p.coordinates;
   const rows=await Live.nearby({lat,lng,name:p.city||'Bay Area',label:'Shared restaurant'},2,signal);
   const row=rows.find(r=>r.id===p.id);
   if(!row)return p;
   if(!p.retired&&!p.unread)return {...p,openingHours:row.openingHours,coordinates:row.coordinates};
   // Discard archived menu evidence unless the public listing can be
   // verified again and the current menu read independently.
   try{
     const [lead,...options]=await Live.check(row,signal);
     if(lead)return {...row,...lead,options,unread:false,reviewOnly:[lead,...options].every(x=>x.uncertain)};
   }catch{signal.throwIfAborted()}
   return row;
 }
 async function run(plan,rows,signal){
   const update=()=>{if(!signal.aborted&&session===plan)render()};
   const route=async list=>{
     const open=list.filter(p=>schedule(p,plan).status==='open'&&!plan.drive.results.has(p.id));
     if(open.length)await Drive.mutual(plan.drive,open,plan,signal,update);
   };
   try{
     // Route public open listings independently of the local dietary result.
     await route(rows.filter(p=>!refreshable(p)||plan.updates.has(p.id)));
     const missing=rows.filter(p=>refreshable(p)&&!plan.updates.has(p.id));
     for(let i=0;i<missing.length;i+=2){
       signal.throwIfAborted();
       const batch=await Promise.all(missing.slice(i,i+2).map(async p=>{
         try{return await refresh(p,signal)}catch{signal.throwIfAborted();return p}
       }));
       signal.throwIfAborted();
       for(const row of batch)plan.updates.set(row.id,row);
       update();
       await route(batch);
     }
   }catch{if(!signal.aborted)plan.drive.partial=true}
   finally{if(!signal.aborted){plan.loading=false;update()}}
 }
 function rank(rows){
   const plan=session,drive=plan.drive;
   const signature=JSON.stringify(rows.map(p=>[p.id,p.coordinates,p.openingHours,!!p.unread,!!p.retired]).sort());
   const current=rows.map(p=>{
     const updated=plan.updates.get(p.id);
     return updated?{...updated,group:Party.compare(updated,activeDiners())}:p;
   });
   if(plan.signature!==signature){
     plan.controller?.abort();
     plan.controller=new AbortController();
     plan.signature=signature;plan.loading=true;
     const signal=plan.controller.signal;
     queueMicrotask(()=>{if(!signal.aborted)run(plan,current,signal)});
   }
   checked=current.map(p=>DateFit.assess(p,drive,allowed(p),blocked(p),schedule(p,plan),drive.results.get(p.id)));
   const ranked=checked.filter(r=>!r.reasons.length).sort(DateFit.compare);
   const skipped=checked.filter(r=>r.reasons.length);
   const date=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(plan.date+'T12:00Z'));
   const expanded=$('dateSkipped')?.open;
   $('datePanel').innerHTML='<div class="dateIntro"><div><strong>'+esc(date)+' · '+Outings.display(Outings.minutes(plan.time))+' PT</strong>'+
     '<p class="small">'+esc(names())+' · Up to '+drive.max+' min each · Within '+drive.gap+' min</p></div>'+
     '<div class="syncActions"><button id="rankDate" class="text">Change date or limits</button><button id="endDate" class="text">End ranking</button></div></div>'+
     '<p class="small" role="status">'+(plan.loading?'Checking public listings and routes…':ranked.length+' of '+rows.length+' mutual picks fit. ')+
     (drive.partial?' Some routes unavailable.':'')+'</p>'+
     (ranked.length?'<button class="dateBest" id="bestDate"><span>'+(plan.loading?'Leading so far':'Top pick')+' · '+esc(ranked[0].p.name)+'</span><b>'+ranked[0].route.times.map(t=>t.minutes).join(' / ')+' min</b></button>':'')+
     '<details id="dateHow" '+($('dateHow')?.open?'open':'')+'><summary>How we ranked these</summary><p class="small muted">We count dishes for the diner with the fewest choices first. Ties favor closer drive times, then shorter trips. Weekly hours cover arrival only. Verify last orders, ingredients and kitchen prep.</p></details>'+
     (skipped.length?'<details id="dateSkipped" '+(expanded?'open':'')+'><summary>'+skipped.length+' outside the ranking</summary>'+
       skipped.map(r=>'<button class="reviewRow" data-skipped="'+esc(r.p.id)+'"><strong>'+esc(r.p.name)+'</strong><span>'+esc(r.reasons.join(' · ').replace('Route unavailable',plan.loading?'Checking route':'Route unavailable'))+'</span></button>').join('')+'</details>':'');
   $('rankDate').onclick=edit;$('endDate').onclick=clearPlan;
   if(ranked.length)$('bestDate').onclick=()=>detail(ranked[0].p);
   if(skipped.length)$('dateSkipped').onclick=e=>{
     const b=e.target.closest('[data-skipped]');
     const row=skipped.find(r=>r.p.id===b?.dataset.skipped);
     if(row)detail(row.p);
   };
   return ranked.map(({p,minimum},i)=>({...p,rankLabel:'#'+(i+1)+' · '+(p.group.diners.length>1?'At least ':'')+minimum+
     (minimum===1?' dish':' dishes')+(p.group.diners.length>1?' per diner':'')+' to check'}));
 }
 function empty(){
   const busy=session.loading;
   return '<div class="empty"><h2>'+(busy?'Comparing your picks…':'No picks fit yet')+'</h2><p>'+
     (busy?'Results update as routes arrive.':checked.length?'See the reasons above, change the time or adjust the drive limits.':'Heart a place from Theirs to pick it together.')+'</p></div>';
 }
 return {prepare,rank,empty,edit};
})();
