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
// Keep location storage independent of diner records and exports. Don't
// replace a pin that changed in another tab after the preview was shown.
function writePin(slot,p,expected,remote=false){
 if(!slots.includes(slot)||!Outings.inBay(p))throw Error();
 const data=pins(),previous=data[slot];
 if(previous?.lat!==expected?.lat||previous?.lng!==expected?.lng)throw Error();
 data[slot]={lat:p.lat,lng:p.lng};
 localStorage.setItem(pinKey,JSON.stringify(data));
 if(!remote)Pairing.pinChanged(slot);
 if(trip.point?.name===slot||trip.point?.name==='Halfway'&&slot!=='Date spot')clearPlan();
 return data[slot];
}
function forgetPin(slot,expected,remote=false){
 const data=pins();
 if(!expected||data[slot]?.lat!==expected.lat||data[slot]?.lng!==expected.lng)throw Error();
 delete data[slot];
 localStorage.setItem(pinKey,JSON.stringify(data));
 if(!remote)Pairing.pinChanged(slot);
 if(trip.point?.name===slot||trip.point?.name==='Halfway'&&slot!=='Date spot')clearPlan();
}
function placeFields(theirs=false){
 return (
  '<div class="pinSearch"><label class="entry">Bay Area place or coordinates<input autocomplete="off" spellcheck="false" maxlength="150" id="address" placeholder="Ferry Building, SF"></label>'+
  '<button class="outline" type="button" id="findPin">Find place</button></div>'+
  '<p class="small muted">Find place sends addresses and landmarks to Photon. '+(theirs?'Paste coordinates to skip address lookup.':'Use your location or paste coordinates to skip address lookup.')+'</p>'+
  '<div id="pinList"></div><p role="status" class="small" id="pinFeedback"></p>');
}
function connectPlaceLookup(form,choose){
 let serial=0,locating=false;
 const input=$('address'),feedback=$('pinFeedback');
 const valid=n=>n===serial&&modal.open&&form.isConnected;
 function reset(){
   serial++;locating=false;input.value='';$('pinList').replaceChildren();
 }
 function locate(){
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
 }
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
 function ready(){
   if(locating){feedback.textContent='Waiting for your location…';return false}
   if(input.value.trim()){input.focus();feedback.textContent='Choose a place or clear the search field.';return false}
   return true;
 }
 return {locate,reset,ready};
}
function pinNotice(){
 return typeof Pairing!=='undefined'&&Pairing.load('send')?.pin?
   '<p class="warn">Saving My place shares the new rounded pin with your connected diner. You can stop location sharing in Diners.</p>':'';
}
function setMyPlace(back,slot='My place'){
 const current=pins()[slot],theirs=slot==='Their place';
 const warning=theirs?(Pairing.load('receive')?.pin?
   '<p class="warn">Replacing this pin stops automatic location updates on this phone. Their food preferences will still sync.</p>':''):pinNotice();
 show('<div class="over">Starting point</div><h2 id="dt">Set '+slot.toLowerCase()+'</h2>'+
   '<p>'+(theirs?'Enter a starting point they’ve agreed to share. This saves it on your phone only.':'Choose where you’ll leave from. You can use a nearby landmark.')+'</p>'+
   '<form id="myPlaceForm">'+(theirs?'':'<button id="locateMe" class="outline" type="button">'+icon('pin')+' Use my location</button>')+
   placeFields(theirs)+warning+
   '<div class="btns"><button class="primary" id="saveMyPlace" disabled>'+(current?'Replace ':'Save as ')+slot+'</button>'+
   '<button type="button" class="outline" id="cancelPlace">Cancel</button></div></form>');
 const form=$('myPlaceForm'),feedback=$('pinFeedback'),save=$('saveMyPlace');
 let selected;
 const lookup=connectPlaceLookup(form,(point,label)=>{
   lookup.reset();selected=point;save.disabled=false;
   feedback.textContent=label||'Selected '+(point.name==='Use my location'?'current location':'coordinates')+' · '+point.lat.toFixed(3)+', '+point.lng.toFixed(3);
 });
 if(!theirs)$('locateMe').onclick=()=>{selected=null;save.disabled=true;lookup.locate()};
 $('address').addEventListener('input',()=>{selected=null;save.disabled=true});
 $('cancelPlace').onclick=()=>back();
 form.onsubmit=e=>{
   e.preventDefault();
   if(!selected||!lookup.ready())return;
   try{writePin(slot,selected,current)}
   catch{feedback.textContent='Could not save. Check browser storage and reopen the starting point.';return}
   back();
 };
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
function byDistance(a,b){
 if(!trip.drive)return distance(a)-distance(b);
 const results=trip.drive.results;
 return Drive.compare(results.get(a.id),results.get(b.id));
}
function driveLabel(p,details){
 const drive=trip.drive,result=drive.results.get(p.id);
 if(!result)return '';
 const lines=result.times.map((t,i)=>{
   let text=drive.points[i].name+' · '+t.minutes+' min · '+t.miles.toFixed(1)+' mi';
   if(details&&trip.mode==='at'){
     const leave=Outings.minutes(trip.time)-t.minutes;
     text+=' · Leave by '+Outings.display((leave+1440)%1440)+(leave<0?' the day before':'')+' PT';
   }
   return '<span>'+esc(text)+'</span>';
 });
 const gap=result.times.length===2?'<strong>'+result.gap+' min apart</strong>':'';
 const covered=result.times.filter(t=>t.covered>0).length;
 const source=!covered?'Road estimate only · No traffic data':covered===result.times.length?'Typical freeway traffic included':
   'Freeway traffic only for '+drive.points[result.times.findIndex(t=>t.covered>0)].name;
 return '<div class="driveTimes">'+lines.join('')+gap+'<small>'+esc(source)+'</small></div>';
}
function startDrive(next,main){
 const ranked=main||!!discovery;
 leaveCity();
 const drive={...next.drive,results:new Map(),screened:0,total:0,history:null,partial:false,noCandidates:false};
 trip={...next,drive,nearest:true,radius:undefined};
 visibleCount=36;
 $('area').value='';
 if(ranked&&!saved)discovery={prompt:$('search').value,waiting:true};
 runCity(async signal=>{
   cityStatus('Finding a starting point along the driving route…');
   render();
   if(saved){
     await routeMenus(catalog().filter(p=>Together.matches(p.id)),signal);
     cityStatus('');
     return;
   }
   const center=await Drive.center(drive.points,signal);
   signal.throwIfAborted();
   await selectLocation(Outings.approximate(center),signal,false,ranked);
 });
}
async function routeMenus(rows,signal){
 const {drive,mode}=trip,when=whenDining();
 const candidates=rows.filter(p=>p.coordinates&&Outings.inBay({lat:p.coordinates[0],lng:p.coordinates[1]})&&
   (mode==='any'||schedule(p,when).status==='open'));
 const list=saved?candidates.filter(p=>(category<0||category===p.cuisine)&&DinnerSearch.matches(p,query())):
   Live.prioritize(candidates,category,query());
 if(!list.length){
   drive.noCandidates=true;
   return;
 }
 cityStatus('Checking routes and typical freeway speeds…');
 await Drive.calculate(drive,list,when,mode==='at',signal,()=>{
   cityStatus('Checked '+drive.results.size+' of '+drive.total+' detailed routes.');
   render();
 });
 signal.throwIfAborted();
 render();
}
function schedule(p,when){
 const [lat,lng]=p.coordinates||[];
 return Outings.hours(Outings.inBay({lat,lng})?p.openingHours:null,when);
}
function fitsPlan(p,when){
 return (!trip.drive||Drive.fits(trip.drive.results.get(p.id),trip.drive))&&(!trip.radius||distance(p)<=trip.radius)&&(trip.mode==='any'||schedule(p,when).status==='open');
}
function planFilter(rows){
 const when=whenDining(),parts=[],active=!!(trip.point||trip.radius||trip.mode!=='any');
 const point=planOrigin();
 if(trip.radius)parts.push('Within '+trip.radius+' mi of '+(point?.name||'city center'));
 if(trip.drive){
   const d=trip.drive;
   parts.push('Up to '+d.max+' min per driver');
   if(d.maxMiles)parts.push('Up to '+d.maxMiles+' road mi each');
   if(d.partial)parts.push('Some routes unavailable');
   if(d.points.length===2)parts.push('Within '+d.gap+' min of each other');
   if(d.noCandidates)parts.push('No mapped candidates for this cuisine and time');
   if(d.screened)parts.push(d.results.size+' compared from '+d.screened+' mapped places');
   if(d.history===false)parts.push('Traffic data unavailable · Road estimates only');
   else if(d.history)parts.push('Typical freeway traffic where available · No live incidents');
 }else if(trip.nearest&&point)parts.push('Nearest first');
 if(trip.mode==='at')parts.push('Open '+trip.date.slice(5).replace('-','/')+' at '+Outings.display(Outings.minutes(trip.time))+' PT');
 if(trip.mode==='now')parts.push('Open now · PT');
 let unknown=0;
 const filtered=rows.filter(p=>{
   if(trip.drive&&!Drive.fits(trip.drive.results.get(p.id),trip.drive))return false;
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
 $('drivePlan').setAttribute('aria-pressed',!!trip.drive);
 $('plan').setAttribute('aria-pressed',!trip.drive&&(!!trip.radius||trip.mode==='at'));
 return filtered;
}
function hoursLine(p,details=false){
 const h=schedule(p,whenDining()),mi=trip.drive?Infinity:distance(p);
 const label=(Number.isFinite(mi)?(mi<0.1?'Under 0.1':mi.toFixed(1))+' mi · ':'')+
    (h.status==='unknown'?'':trip.mode==='at'?trip.date.slice(5)+' at '+Outings.display(Outings.minutes(trip.time))+' PT · ':'')+h.label;
 return (trip.drive?driveLabel(p,details):'')+'<div class="hoursLine small '+h.status+'">'+esc(label)+'</div>'+
   (details?'<p class="small muted">'+(p.openingHours?'OpenStreetMap · '+esc(p.openingHours)+'<br>':'')+
    'Confirm hours and last orders with the restaurant.'+(Number.isFinite(mi)?' Straight-line distance from '+esc(planOrigin().name)+'.':'')+'</p>':'');
}
function clearPlan(){
 if(areaSearch?.city.pin||trip.point)leaveCity();
 trip={mode:'any'};
 updateCuisine();
}
function applyPlan(next,main=false){
 if(next.drive)return startDrive(next,main);
 if(trip.drive)leaveCity();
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
function editPlan(initial=trip,requested=''){
 const startMode=requested||(initial.drive?.points.length===2?'both':initial.drive?'one':'miles');
 const data=pins(),now=Outings.pacific();
 let point=initial.point;
 const city=areaSearch&&!areaSearch.city.pin?areaSearch.city:null;
 const current=city?city.name+' center':saved?'Saved places':'Current results';
 show('<h2 id="dt">Distance &amp; hours</h2><form id="planForm">'+
  '<label class="entry">Compare by<select id="travelMode">'+opts([['miles','Distance'],['one','Drive time'],['both','Similar drives from both homes']],startMode)+'</select></label>'+
  '<h3>Start from</h3><div class="pinActions" id="pinActions"></div>'+
  '<p class="small muted">Save your starting point below or in Diners. A friend can include theirs in a private preferences link.</p>'+
  placeFields()+pinNotice()+
  '<label class="entry" id="storePin">Remember on this device<select id="pinSlot">'+opts([['','Just this search'],...slots.map(n=>[n,n+(data[n]?' (replace)':'')])],'')+'</select></label>'+
  '<button class="outline" type="button" id="savePin" hidden>Save pin</button>'+
  '<p class="small" id="pinSummary"></p>'+
  '<button class="text" type="button" id="forgetPin">Forget saved pin</button>'+
  '<div class="tripTime" id="howFar"><label class="entry">Straight-line radius<select id="miles">'+opts([0.5,1,2,3,5,10].map(n=>[n,n+' mi']),initial.radius||3)+'</select></label>'+
  '<label class="entry">Sort by<select id="tripSort">'+opts([['distance','Nearest first'],['menu','Menu match']],initial.nearest===false?'menu':'distance')+'</select></label></div>'+
  '<div id="byCar"><div class="tripTime"><label class="entry">Max drive<select id="driveMax">'+opts([10,15,20,30,45,60,90].map(n=>[n,n+' min']),initial.drive?.max||45)+'</select></label>'+
  '<label class="entry" id="gapField">Max difference<select id="driveGap">'+opts([3,5,10,15,20,30].map(n=>[n,n+' min']),initial.drive?.gap??10)+'</select></label></div>'+
  '<label class="entry">Road miles per driver<select id="roadMiles">'+opts([[0,'No mileage limit'],...[1,2,3,5,10,15,20,25,30,45,60].map(n=>[n,'Up to '+n+' mi'])],initial.drive?.maxMiles||0)+'</select></label>'+
  '<p class="small muted">Compares up to 20 routes from 80 nearby candidates. Traffic estimates use typical Caltrans freeway speeds where available. Local streets use standard road times. No live incidents.</p>'+
  '<label class="routeConsent"><input id="routeConsent" type="checkbox">I agree to send approximate starting points (rounded to 0.001°) and destinations to OSRM while this filter is active. Routes may be logged. Use nearby landmarks for privacy.</label>'+
  '<p class="small muted">Routes by <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noreferrer">OSRM</a> · <a href="https://benkrasnow.github.io/Bay_Area_traffic_data/" target="_blank" rel="noreferrer">Bay Area Traffic Trends</a> · About 6 MB on first use.</p></div>'+
  '<label class="entry">Hours · Pacific time<select id="timeMode">'+opts([['any','Any hours'],['now','Open now'],['at','Open at a specific time']],initial.mode)+'</select></label>'+
  '<div class="tripTime" id="tripTime"><label class="entry">Date<input id="tripDate" type="date" min="'+now.date+'" value="'+(initial.date||now.date)+'"></label>'+
  '<label class="entry">Arrival<input id="tripHour" type="time" value="'+(initial.time||'19:00')+'"></label></div>'+
  '<p class="small muted">Choose a date and arrival time for typical traffic then. Otherwise drive estimates assume leaving now. Open filters hide unclear hours. Check holiday hours and kitchen closing times.</p>'+
  '<div class="btns"><button type="submit" class="primary">Apply filters</button><button type="button" class="outline" id="cancelPlan">Cancel</button></div></form>');
 const form=$('planForm'),feedback=$('pinFeedback');
 const lookup=connectPlaceLookup(form,choose);
 const time=()=>{
   const at=$('timeMode').value==='at';
   $('tripTime').hidden=!at;
   for(const el of [$('tripDate'),$('tripHour')]){el.disabled=!at;el.required=at}
 };
 if(startMode!=='miles'&&initial.mode==='any'&&!initial.drive){
   $('timeMode').value='at';
   if(now.time>='19:00')$('tripDate').value=new Date(Date.parse(now.date+'T12:00Z')+86400000).toISOString().slice(0,10);
 }
 time();$('timeMode').onchange=time;
 function controls(){
   const mode=$('travelMode').value,both=mode==='both';
   const half=$('pinActions').querySelector('[data-half]');
   if(half)half.hidden=mode!=='miles';
   $('byCar').hidden=mode==='miles';
   $('routeConsent').required=mode!=='miles';
   $('gapField').hidden=!both;
   $('howFar').hidden=mode!=='miles'||!point&&!city;
   $('savePin').hidden=!$('pinSlot').value;
   $('pinSummary').textContent=both?slots.slice(0,2).map(s=>s+(data[s]?' ✓':' needed')).join(' · '):'';
 }
 $('travelMode').onchange=controls;
 $('pinSlot').onchange=controls;
 function choose(value,label){
   lookup.reset();point=value;
   const names=[current,'Use my location',...Object.keys(data)];
   if(pointFor('Halfway',data))names.push('Halfway');
   $('pinActions').innerHTML=names.map((n,i)=>'<button type="button" '+(n==='Halfway'?'data-half ':'')+'data-pin="'+i+'" aria-pressed="'+(point?point.name===n:i===0)+'">'+esc(n)+'</button>').join('');
   $('pinActions').onclick=e=>{
     const key=e.target.closest('[data-pin]')?.dataset.pin;
     if(!key)return;
     if(key==='1')lookup.locate();else choose(pointFor(names[key],data));
   };
   $('storePin').hidden=!point||!!data[point.name]||point.name==='Halfway';
   $('pinSlot').value='';
   $('forgetPin').hidden=!data[point?.name];
   controls();
   feedback.textContent=label||(point?'From '+(point.name==='Use my location'?'your current location':point.name):'');
 }
 function savePin(){
   const slot=$('pinSlot').value;
   if(!slot||!point)return true;
   try{
     data[slot]=writePin(slot,point,data[slot]);
     for(const opt of $('pinSlot').options)if(opt.value===slot)opt.textContent=slot+' (replace)';
     choose(pointFor(slot,data),slot+' saved on this device.');
     return true;
   }catch{feedback.textContent='Could not save. Reopen the planner to check saved pins or choose Just this search.';return false}
 }
 $('savePin').onclick=()=>{if(lookup.ready())savePin()};
 choose(point);
 $('forgetPin').onclick=()=>{
   const name=point.name;
   try{
     forgetPin(name,data[name]);delete data[name];
     for(const opt of $('pinSlot').options)if(opt.value===name)opt.textContent=name;
     choose(null,'Pin removed from this device.');
   }catch{feedback.textContent='Could not remove this pin.'}
 };
 $('cancelPlan').onclick=()=>modal.close();
 form.onsubmit=e=>{
   e.preventDefault();
   if(!lookup.ready())return;
   if(initial.needsPin&&!point){feedback.textContent='Choose a starting point first.';return}
   if(!savePin())return;
   let drive;
   const travel=$('travelMode').value;
   if(travel!=='miles'){
     const both=travel==='both';
     const starts=both?slots.slice(0,2).map(s=>pointFor(s,data)):[point];
     if(!starts.every(Boolean)||!both&&point.name==='Halfway'){
       feedback.textContent=both?'Save My place and Their place first.':'Choose a starting point first.';
       feedback.scrollIntoView({block:'center'});return;
     }
     if($('timeMode').value==='at'){
       const latest=Outings.pacific();
       if($('tripDate').value+$('tripHour').value<=latest.date+latest.time){
         feedback.textContent='Choose a future arrival time or Open now.';feedback.scrollIntoView({block:'center'});return;
       }
     }
     if(!both&&starts[0].name==='Use my location')starts[0]={...starts[0],name:'Current location'};
     drive={points:starts,maxMiles:+$('roadMiles').value,max:+$('driveMax').value,gap:+$('driveGap').value};
     if(both)point=pointFor('Halfway',data);
   }
   if(point?.name==='Use my location')point={...point,name:'Current location'};
   const mode=$('timeMode').value;
   modal.close();
   applyPlan({point,mode,drive,...(mode==='at'?{date:$('tripDate').value,time:$('tripHour').value}:{}),
     ...(point||city?{radius:+$('miles').value,nearest:$('tripSort').value==='distance'}:{})},!!initial.fromSearch);
 };
}
function initPlan(){
 $('plan').onclick=()=>editPlan(trip,'miles');
 $('drivePlan').onclick=()=>Together.both()?DateNight.edit():editPlan(trip,trip.drive?.points.length===2||!trip.drive&&pointFor('Halfway')?'both':'one');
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
