// Pins are separate from diner profiles, exports and the public map lookup.
const pinKey='table-for-two.pins.v1';
const slots=['My place','Their place','Date spot'];
let trip={mode:'any'};
function pins(){
 const result={};
 try{
   const data=JSON.parse(localStorage.getItem(pinKey));
   for(const name of slots)if(Outings.inBay(data?.[name]))result[name]={lat:data[name].lat,lng:data[name].lng};
 }catch{}
 return result;
}
function pointFor(name,data=pins()){
 if(name==='Halfway'&&data[slots[0]]&&data[slots[1]]){
   const a=data[slots[0]],b=data[slots[1]];
   return {lat:(a.lat+b.lat)/2,lng:(a.lng+b.lng)/2,name};
 }
 return data[name]?{...data[name],name}:null;
}
function whenDining(){return trip.mode==='at'?trip:Outings.pacific()}
function planOrigin(){return trip.point||areaSearch?.city}
function distance(p){return Outings.miles(planOrigin(),p.coordinates)}
function byDistance(a,b){return distance(a)-distance(b)}
function schedule(p,when){
 const [lat,lng]=p.coordinates||[];
 return Outings.hours(Outings.inBay({lat,lng})?p.openingHours:null,when);
}
function fitsPlan(p,when){
 return (!trip.radius||distance(p)<=trip.radius)&&(trip.mode==='any'||schedule(p,when).status==='open');
}
function planFilter(rows){
 const when=whenDining(),parts=[],active=!!(trip.point||trip.radius||trip.mode!=='any');
 const point=planOrigin();
 if(trip.radius)parts.push('Within '+trip.radius+' mi of '+(point?.name||'city center'));
 if(trip.nearest&&point)parts.push('Nearest first');
 if(trip.mode==='at')parts.push('Open '+trip.date.slice(5).replace('-','/')+' at '+Outings.display(Outings.minutes(trip.time))+' PT');
 if(trip.mode==='now')parts.push('Open now · PT');
 let unknown=0;
 const filtered=rows.filter(p=>{
   if(trip.radius&&!Number.isFinite(distance(p))){unknown++;return false}
   if(trip.radius&&distance(p)>trip.radius)return false;
   if(trip.mode==='any')return true;
   const h=schedule(p,when);
   if(h.status==='unknown')unknown++;
   return h.status==='open';
 });
 if(unknown)parts.push(unknown+' hidden · '+(trip.radius&&trip.mode!=='any'?'distance or hours':trip.radius?'distance':'hours')+' unknown');
 if(trip.mode!=='any')parts.push('Verify special hours');
 $('planStatus').textContent=parts.join(' · ');
 $('clearPlan').hidden=!active;
 $('nowOnly').setAttribute('aria-pressed',trip.mode==='now');
 $('plan').setAttribute('aria-pressed',!!trip.radius||trip.mode==='at');
 return filtered;
}
function hoursLine(p,details=false){
 const h=schedule(p,whenDining()),mi=distance(p);
 const label=(Number.isFinite(mi)?(mi<0.1?'Under 0.1':mi.toFixed(1))+' mi · ':'')+
    (h.status==='unknown'?'':trip.mode==='at'?trip.date.slice(5)+' at '+Outings.display(Outings.minutes(trip.time))+' PT · ':'')+h.label;
 return '<div class="hoursLine small '+h.status+'">'+esc(label)+'</div>'+
   (details?'<p class="small muted">'+(p.openingHours?'OpenStreetMap · '+esc(p.openingHours)+'<br>':'')+
    'Confirm hours and last orders with the restaurant.'+(Number.isFinite(mi)?' Straight-line distance from '+esc(planOrigin().name)+'.':'')+'</p>':'');
}
function clearPlan(){
 if(areaSearch?.city.pin||trip.point)leaveCity();
 trip={mode:'any'};
 updateCuisine();
}
function applyPlan(next,main=false){
 const same=trip.point?.lat===next.point?.lat&&trip.point?.lng===next.point?.lng;
 trip=next;visibleCount=36;
 if(saved){render();return}
 if(!next.point&&(areaSearch?.city.pin||!same))leaveCity();
 const city=next.point?Outings.approximate(next.point):areaSearch?.city;
 if(city&&(main||!same||!areaSearch||next.radius&&areaSearch.km<Outings.radius(next.radius,city.pin))){
   const ranked=main||!!discovery;
   if(next.point){leaveCity();$('area').value='';$('cityOptions').hidden=true}
   else clearDiscovery();
   if(ranked)discovery={prompt:$('search').value,waiting:true};
   render();
   runCity(signal=>selectLocation(city,signal,main,ranked));
 }else updateCuisine();
}
function editPlan(initial=trip){
 const data=pins(),now=Outings.pacific();
 let point=initial.point,serial=0,locating=false;
 const city=areaSearch&&!areaSearch.city.pin?areaSearch.city:null;
 const current=city?city.name+' center':saved?'Saved places':'Current results';
 show('<h2 id="dt">Distance &amp; hours</h2><form id="planForm">'+
  '<h3>Start from</h3><div class="pinActions" id="pinActions"></div>'+
  '<p class="small muted">Use your location or find a place to set a radius. Save both homes to search halfway.</p>'+
  '<div class="pinSearch"><label class="entry">Bay Area place or coordinates<input autocomplete="off" spellcheck="false" maxlength="150" id="address" placeholder="Ferry Building, SF"></label>'+
  '<button class="outline" type="button" id="findPin">Find place</button></div>'+
  '<p class="small muted">Find place sends place names or addresses to Photon. For privacy, use your location or paste latitude, longitude. Nearby searches use a rounded point.</p>'+
  '<div id="pinList"></div><p role="status" class="small" id="pinFeedback"></p>'+
  '<label class="entry" id="storePin">Remember on this device<select id="pinSlot">'+opts([['','Just this search'],...slots.map(n=>[n,n+(data[n]?' (replace)':'')])],'')+'</select></label>'+
  '<button class="text" type="button" id="forgetPin">Forget saved pin</button>'+
  '<div class="tripTime" id="howFar"><label class="entry">Straight-line radius<select id="miles">'+opts([0.5,1,2,3,5,10].map(n=>[n,n+' mi']),initial.radius||3)+'</select></label>'+
  '<label class="entry">Sort by<select id="tripSort">'+opts([['distance','Nearest first'],['menu','Menu match']],initial.nearest===false?'menu':'distance')+'</select></label></div>'+
  '<label class="entry">Hours · Pacific time<select id="timeMode">'+opts([['any','Any hours'],['now','Open now'],['at','Open at a specific time']],initial.mode)+'</select></label>'+
  '<div class="tripTime" id="tripTime"><label class="entry">Date<input id="tripDate" type="date" min="'+now.date+'" value="'+(initial.date||now.date)+'"></label>'+
  '<label class="entry">Arrival<input id="tripHour" type="time" value="'+(initial.time||'19:00')+'"></label></div>'+
  '<p class="small muted">Open filters hide missing or unclear schedules. Check holiday hours and kitchen closing times.</p>'+
  '<div class="btns"><button type="submit" class="primary">Apply filters</button><button type="button" class="outline" id="cancelPlan">Cancel</button></div></form>');
 const form=$('planForm'),feedback=$('pinFeedback'),input=$('address');
 const valid=n=>n===serial&&modal.open&&$('planForm')===form;
 const time=()=>{
   const at=$('timeMode').value==='at';
   $('tripTime').hidden=!at;
   for(const el of [$('tripDate'),$('tripHour')]){el.disabled=!at;el.required=at}
 };
 time();$('timeMode').onchange=time;
 function choose(value,label){
   serial++;locating=false;point=value;input.value='';$('pinList').replaceChildren();
   const names=[current,'Use my location',...Object.keys(data)];
   if(pointFor('Halfway',data))names.push('Halfway');
   $('pinActions').innerHTML=names.map((n,i)=>'<button type="button" data-pin="'+i+'" aria-pressed="'+(point?point.name===n:i===0)+'">'+esc(n)+'</button>').join('');
   $('pinActions').onclick=e=>{
     const key=e.target.closest('[data-pin]')?.dataset.pin;
     if(!key)return;
     if(key==='1'){
       const id=++serial;
       locating=true;feedback.textContent='Locating…';
       const failed=()=>{if(!valid(id))return;locating=false;feedback.textContent='Location unavailable. Allow location access or find a place below.'};
       if(!navigator.geolocation)return failed();
       navigator.geolocation.getCurrentPosition(({coords})=>{
         if(!valid(id))return;
         locating=false;const p={lat:coords.latitude,lng:coords.longitude,name:'Use my location'};
         if(Outings.inBay(p))choose(p);
         else feedback.textContent='Outside the Bay Area. Try a local place.';
       },failed,{timeout:12000,maximumAge:60000});
     }else choose(pointFor(names[key],data));
   };
   $('storePin').hidden=!point||!!data[point.name]||point.name==='Halfway';
   $('pinSlot').value='';
   $('forgetPin').hidden=!data[point?.name];
   $('howFar').hidden=!point&&!city;
   feedback.textContent=label||(point?'From '+(point.name==='Use my location'?'your current location':point.name):'');
 }
 choose(point);
 $('forgetPin').onclick=()=>{
   const name=point.name;
   try{
     const remaining=pins();delete remaining[name];
     localStorage.setItem(pinKey,JSON.stringify(remaining));delete data[name];
     if(trip.point?.name===name||trip.point?.name==='Halfway')clearPlan();
     for(const opt of $('pinSlot').options)if(opt.value===name)opt.textContent=name;
     choose(null,'Pin removed from this device.');
   }catch{feedback.textContent='Could not remove this pin.'}
 };
 input.oninput=()=>{serial++;locating=false;$('pinList').replaceChildren();feedback.textContent=''};
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('findPin').click()}};
 $('findPin').onclick=async()=>{
   const raw=input.value.trim(),id=++serial;
   if(!raw){input.focus();return}
   const coords=raw.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
   if(coords){
     const p={lat:+coords[1],lng:+coords[2],name:'Selected pin'};
     if(Outings.inBay(p))choose(p);
     else feedback.textContent='Enter Bay Area latitude, longitude.';
     return;
   }
   if(!/[a-z]/i.test(raw)){feedback.textContent='Use latitude, longitude or a place name.';return}
   feedback.textContent='Looking up places…';
   $('pinList').replaceChildren();
   try{
     const url=new URL('https://photon.komoot.io/api/');
     url.search=new URLSearchParams({q:raw,bbox:'-123.6,36.8,-121.2,38.95',limit:5,lang:'en'});
     const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(12000)});
     if(!response.ok)throw Error();
     const {features}=await response.json();
     if(!valid(id))return;
     for(const f of features){
       const [lng,lat]=f.geometry.coordinates,p={lat,lng,name:'Selected place'};
       if(!Outings.inBay(p))continue;
       const a=f.properties,btn=document.createElement('button');
       btn.type='button';
       btn.textContent=[a.name,[a.housenumber,a.street].filter(Boolean).join(' '),a.city,a.postcode].filter(Boolean).join(', ');
       btn.onclick=()=>choose(p,'From '+btn.textContent);
       $('pinList').append(btn);
     }
     feedback.textContent=$('pinList').childElementCount?'Choose your starting point.':'No match. Include the city or use coordinates.';
   }catch{if(valid(id))feedback.textContent='Place lookup unavailable. Try your location or coordinates.'}
 };
 $('cancelPlan').onclick=()=>modal.close();
 form.onsubmit=e=>{
   e.preventDefault();
   if(locating){feedback.textContent='Waiting for your location…';return}
   if(input.value.trim()){input.focus();feedback.textContent='Choose a place or clear the search field.';return}
   if(initial.needsPin&&!point){feedback.textContent='Choose a starting point first.';return}
   const slot=$('pinSlot').value;
   if(slot&&point){
     try{
       localStorage.setItem(pinKey,JSON.stringify({...pins(),[slot]:{lat:point.lat,lng:point.lng}}));
       point={...point,name:slot};
     }catch{feedback.textContent='Storage unavailable. Choose Just this search.';return}
   }
   if(point?.name==='Use my location')point={...point,name:'Current location'};
   const mode=$('timeMode').value;
   modal.close();
   applyPlan({point,mode,...(mode==='at'?{date:$('tripDate').value,time:$('tripHour').value}:{}),
     ...(point||city?{radius:+$('miles').value,nearest:$('tripSort').value==='distance'}:{})},!!initial.fromSearch);
 };
}
function initPlan(){
 $('plan').onclick=()=>editPlan();
 $('clearPlan').onclick=clearPlan;
 $('nowOnly').onclick=()=>applyPlan({...trip,mode:trip.mode==='now'?'any':'now'});
 if(typeof window.setInterval==='function'){
   let last=Outings.pacific().time;
   const refresh=()=>{
     const minute=Outings.pacific().time;
     if(document.hidden||last===minute||trip.mode==='at')return;
     last=minute;
     if(trip.mode==='now'&&areaSearch&&!task&&!areaSearch.paused&&nextRows().length)runCity(scanMenus);
     render();
   };
   window.setInterval(refresh,30000);
   document.addEventListener('visibilitychange',refresh);
 }
}
