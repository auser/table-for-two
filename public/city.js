// One active search. New requests and navigation invalidate older results.
// Resolved with Open-Meteo / GeoNames. Bypass ambiguous overseas names.
const bayCenters=[
 ['San Francisco',37.77493,-122.41942],
 ['San Mateo',37.56299,-122.32553],
 ['Mountain View',37.38605,-122.08385],
 ['Santa Clara',37.35411,-121.95524],
 ['San Jose',37.33939,-121.89496]
].map(([name,lat,lng])=>({name,lat,lng,label:name+', California'}));
function bayCenter(name){
 const key=DinnerSearch.norm(name).replace(/ (ca|california)$/,'');
 return bayCenters.find(c=>DinnerSearch.norm(c.name)===({sf:'san francisco',sj:'san jose','mt view':'mountain view'}[key]||key));
}
function shortcuts(){
 $('quickCities').innerHTML='<strong>Bay Area</strong>'+bayCenters.map((c,i)=>'<button data-center="'+i+'" aria-label="Search '+c.name+'" aria-pressed="'+(areaSearch?.city===c)+'">'+c.name+'</button>').join('');
}
let areaSearch=null,task=null,locations=[];
function cityStatus(message){$('liveStatus').textContent=message}
function busy(running){
 $('stopCity').hidden=!running;
 $('stopCity').textContent='Cancel';
 if(running)$('moreCity').hidden=$('scanProgress').hidden=true;
}
function stopCity(){
 task?.abort();
 task=null;
 busy(false);
}
function leaveCity(){
 clearDiscovery();
 areaSearch=null;shortcuts();
 $('cityOptions').hidden=$('moreCity').hidden=$('returnHome').hidden=true;
 $('where').hidden=false;$('scanProgress').hidden=$('scanDetails').hidden=true;
 cityStatus('');
}
async function runCity(fn){
 stopCity();
 const controller=new AbortController();
 task=controller;busy(true);
 try{await fn(controller.signal)}
 catch(e){
   if(!controller.signal.aborted&&discovery?.waiting){
     discovery=null;rankingStatus('Live lookup failed. Showing current filter results only.');
   }
   if(!controller.signal.aborted)cityStatus((e.name==='TimeoutError'?'Request timed out.':e.name==='TypeError'?'Could not reach the lookup service.':e.message)+' Try again or browse saved places.');
 }finally{if(task===controller){
   controller.abort();task=null;busy(false);
   const message=$('liveStatus').textContent;render();cityStatus(message);
 }}
}
function nextRows(){
 const pending=Live.prioritize(areaSearch.rows,category,query()).filter(p=>!p.tried);
 if(typeof trip==='undefined')return pending;
 const when=whenDining(),rows=pending.filter(p=>fitsPlan(p,when));
 return trip.nearest?rows.sort(byDistance):rows;
}
const menuReasons={
 identity:'Could not verify the location on another site.',
 timeout:'The menu took too long to load.',
 document:'Could not read the menu document.',
 policy:'Could not confirm permission for automated access.',
 size:'A menu file exceeded the size limit.',
 empty:'No page text was available.',
 noItems:'Page found, but no menu items identified.',
 unavailable:'Could not retrieve the menu.'
};
function showSources(checked){
 const box=$('scanDetails');
 box.hidden=!checked.length;
 const review=checked.filter(p=>p.reviewOnly).length,unavailable=checked.filter(p=>p.unread).length;
 $('scanSummary').textContent='Menu sources · '+(checked.length-unavailable-review)+' with details · '+review+' review only · '+unavailable+' unavailable';
 const count=checked.filter(p=>[p,...(p.options||[])].some(x=>x.agreement==='match')).length;
 if(count)$('scanSummary').textContent+=' · '+count+' with cross-checked dishes';
 if(!box.open)return;
 const status=p=>{
   const result=p.unread?p.note:p.reviewOnly?'Review only':'With details';
   const items=[p,...(p.options||[])];
   const agreed=items.filter(x=>x.agreement==='match').length;
   const conflicts=items.filter(x=>x.agreement==='conflict').length;
   const waiting=items.some(x=>x.agreement==='pending');
   const web=p.web==='searched'?'Web searched':p.web?'Web search unavailable':'';
   return [result,agreed&&agreed+' cross-checked',conflicts&&conflicts+' differing descriptions',
     waiting&&($('crossAI').checked?'AI check pending':'Enable Cross-check menus'),web].filter(Boolean).join(' · ');
 };
 // List cross-checked restaurants first for diners who still need
 // kitchen confirmation, even when they are outside the ranked results.
 const byEvidence=p=>[p,...(p.options||[])].filter(x=>x.agreement==='match').length;
 const ordered=checked.slice().sort((a,b)=>byEvidence(b)-byEvidence(a)||Number(a.unread)-Number(b.unread));
 $('scanRows').innerHTML=ordered.map(p=>{
   const sources=p.unread?'':[...new Set([p,...(p.options||[])].map(x=>(x.sourceLabel||'Website').split(' · ')[0]))].join(', ')+' · ';
   return '<button class="outline" data-check="'+esc(p.id)+'"><span>'+esc(p.name)+'</span><span class="small muted">'+esc(sources+status(p))+'</span></button>';
 }).join('');
}
function progress(){
 if(!areaSearch)return;
 const {rows,city,km,paused}=areaSearch;
 const checked=rows.filter(p=>p.tried),found=checked.filter(p=>!p.unread).length;
 showSources(checked);
 const remaining=nextRows().length;
 $('moreCity').hidden=!!task||!remaining;
 $('moreCity').textContent=paused?'Resume search':'Search remaining';
 $('scanProgress').hidden=!rows.length;
 $('scanProgress').max=checked.length+remaining||1;
 $('scanProgress').value=checked.length;
 const state=!rows.length?'Try a larger distance.':!remaining?'Search complete for this selection.':
   (paused?'Paused · ':task?'Searching · ':'')+remaining+' left';
 const scope=city.pin||typeof trip!=='undefined'&&trip.radius?'Directory · '+rows.length+' sites in area':city.label+' · '+rows.length+' websites within '+km+' km';
 cityStatus(scope+' · '+checked.length+' checked · '+
   found+(found===1?' menu read · ':' menus read · ')+(checked.length-found)+' unavailable · '+state);
}
function delay(ms,signal){
 signal.throwIfAborted();
 return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},ms);
   function abort(){clearTimeout(timer);reject(signal.reason)}
   signal.addEventListener('abort',abort,{once:true});
 });
}
// Shared across searches so changing a filter or resuming cannot skip a cooldown.
let retryAt=0;
async function batch(signal,list){
 let cursor=0,limited=false;
 async function worker(){
   while(cursor<list.length&&!limited){
     signal.throwIfAborted();
     const p=list[cursor++];
     try{
       const [lead,...options]=await Live.check(p,signal);
       signal.throwIfAborted();
       const reviewOnly=[lead,...options].every(item=>item.uncertain);
       Object.assign(p,lead,{options,unread:false,fresh:true,reviewOnly,note:reviewOnly?
         'Review only. Confirm the location, dish and original menu text. These items have been excluded from recommendations.':'Extracted from a public page. Verify the dish, location, ingredients and preparation with the kitchen.'});
     }catch(e){
       signal.throwIfAborted();
       if(e.retryAfter){
         limited=true;
         retryAt=Math.max(retryAt,Date.now()+e.retryAfter);
         break;
       }
       p.web=e.web;p.dish='Menu unavailable';p.note=menuReasons[e.reason]||(e.name==='TimeoutError'?menuReasons.timeout:menuReasons.unavailable);
     }
     p.tried=true;
     remember(p);
     if(isSaved(p.id)||state.log[p.id])persist();
     if(!p.unread||!discovery)render();
     progress();
   }
 }
 await Promise.all([worker(),worker(),worker()]);
 signal.throwIfAborted();
 return limited;
}
async function scanMenus(signal,one=null){
 const area=areaSearch;
 task.scanning=true;
 $('stopCity').textContent='Pause search';
 if(!one)area.paused=false;
 progress();
 let consecutiveLimits=0;
 while(true){
   signal.throwIfAborted();
   const list=one?[one]:nextRows().slice(0,6);
   if(!list.length)break;
   while(retryAt>Date.now()){
     const ms=retryAt-Date.now();
     progress();
     cityStatus($('liveStatus').textContent+' · Reader busy. Retrying automatically in '+Math.ceil(ms/1000)+'s.');
     await delay(Math.min(ms,2147483647),signal);
   }
   const limited=await batch(signal,list);
   signal.throwIfAborted();
   if(limited){
     if(++consecutiveLimits>=4){
       area.paused=true;progress();
       cityStatus($('liveStatus').textContent+' · Reader is still busy. Resume later.');
       return;
     }
   }else consecutiveLimits=0;
   // Compare only at batch boundaries. Keep the rules ranking live throughout.
   task.checkpoint=true;render();task.checkpoint=false;
   if(one&&!limited)break;
   if(!nextRows().length)break;
   if(!limited)await delay(1500,signal);
 }
 progress();
}
function pauseSearch(){
 const scanning=task?.scanning;
 if(areaSearch?.auditing)openAssistant.cancelChecks();
 stopCity();
 if(scanning){areaSearch.paused=true;persist()}
 else if(discovery?.waiting)clearDiscovery();
 render();
 if(!scanning)cityStatus('Search canceled.');
}
function updateCuisine(){
 if(areaSearch&&!areaSearch.paused&&(!task||task.scanning)){
   runCity(scanMenus);
 }
 render();
}
async function selectLocation(city,signal,main=false,ranked=main){
 const km=trip.drive?(trip.drive.points.length===2||trip.drive.max>20?20:10):trip.radius?Outings.radius(trip.radius,city.pin):Number($('radius').value);
 cityStatus('Finding restaurants near '+city.label+'…');
 const rows=await Live.nearby(city,km,signal);
 signal.throwIfAborted();
 if(city.pin)for(const row of rows)row.km=distance(row)*1.609344;
 if(ranked)discovery.waiting=false;
 if(!main){
   const oldCities=[...new Set([...(areaSearch?[areaSearch.city.name]:[]),...places.map(p=>p.city),...DinnerSearch.bayCities,'South Bay','Peninsula'])];
   let words=$('search').value;
   for(const previous of oldCities.sort((a,b)=>b.length-a.length)){
     if(!previous||DinnerSearch.norm(previous)===DinnerSearch.norm(city.name))continue;
     const i=words.toLowerCase().indexOf(previous.toLowerCase());
     if(i!==-1&&(!i||words[i-1]===' ')&&(!words[i+previous.length]||words[i+previous.length]===' ')){
       words=words.slice(0,i)+' '+words.slice(i+previous.length);
     }
   }
   $('search').value=words.trim().replace(/ (in|near|around)$/i,'');
 }
 saved=false;visibleCount=36;areaSearch={rows,city,km};shortcuts();
 $('area').value='';$('where').hidden=true;$('returnHome').hidden=false;
 render();
 if(trip.drive)await routeMenus(rows,signal);
 signal.throwIfAborted();
 await scanMenus(signal);
}
function initCity(){
 $('scanDetails').ontoggle=()=>{if(areaSearch)showSources(areaSearch.rows.filter(p=>p.tried))};
 $('scanRows').onclick=e=>{
   const id=e.target.closest('[data-check]')?.dataset.check;
   if(!id||!areaSearch)return;
   const place=catalog().find(p=>p.id===id);
   if(place)detail(place);
 };
 shortcuts();
 $('quickCities').onclick=e=>{
   const button=e.target.closest('[data-center]');if(!button)return;
   $('cityQuery').value=bayCenters[+button.dataset.center].name;
   $('cityForm').requestSubmit();
 };
 $('cityForm').onsubmit=e=>{
   e.preventDefault();
   clearDiscovery();
   const name=$('cityQuery').value.trim();
   if(!name)return;
   if(trip.point)leaveCity();
   trip={mode:trip.mode,date:trip.date,time:trip.time};
   runCity(async signal=>{
     $('cityOptions').hidden=true;
     const local=bayCenter(name);
     if(local)return selectLocation(local,signal);
     cityStatus('Looking up '+name+'…');
     const found=await Live.cities(name,signal);
     signal.throwIfAborted();
     if(!found.length){cityStatus('No city found. Try just the city name, then choose a region.');return}
     locations=found;
     $('cityOptions').innerHTML=opts(found.map((p,i)=>[i,p.label]),0);
     $('cityOptions').hidden=false;
     await selectLocation(found[0],signal);
   });
 };
 $('cityOptions').onchange=()=>{clearDiscovery();runCity(signal=>selectLocation(locations[+$('cityOptions').value],signal))};
 $('mainSearch').onsubmit=submitSearch;
 $('moreCity').onclick=()=>runCity(scanMenus);
 $('returnHome').onclick=()=>reset();
 $('stopCity').onclick=pauseSearch;
}


// The main search never sends free text to a geocoder. Only canonical city
// names from the local directory or an explicitly selected city can be used.
let discovery=null;
function clearDiscovery(){
 $('rankStatus').hidden=true;
 if(task?.scanning&&areaSearch)areaSearch.paused=true;
 stopCity();
 cityStatus('');
 if(areaSearch?.auditing)openAssistant.cancelChecks();
 $('crossStatus').textContent='';
 if(!discovery)return;
 discovery=null;
 openAssistant.cancelMain();
}
function rankingStatus(message){
 $('rankStatus').textContent=message;
 $('rankStatus').hidden=!message;
}
function resetComparisons(area){
 for(const p of area.rows){
   if(!p.tried||p.unread)continue;
   const items=[p,...p.options];
   if(!items.some(x=>x.agreement==='match'))continue;
   for(const item of items){
     if(item.agreement==='match'){item.agreement='pending';item.uncertain=true}
   }
   p.reviewOnly=items.every(x=>x.uncertain);
   if(p.reviewOnly)p.note='Review only. Verify the location and original menu with the kitchen.';
   area.checks?.groups.delete(p);
   if(isSaved(p.id)||state.log[p.id]){remember(p);persist()}
 }
}
// Only the public excerpts of previously screened pairs reach the worker.
function checkSources(){
 const area=areaSearch;
 if(!area||area.paused||area.auditError||area.auditing||!$('crossAI').checked||discovery?.waiting)return;
 const p=area.rows.find(r=>r.tried&&!r.unread&&[r,...r.options].some(x=>x.agreement==='pending'));
 if(!p)return;
 const item=[p,...p.options].find(x=>x.agreement==='pending');
 const pair=item.pair;
 area.auditing=item;
 const started=openAssistant.crosscheck(pair,{
   status:message=>{if(areaSearch===area)$('crossStatus').textContent=message},
   cancel:()=>{area.auditing=null;$('crossStatus').textContent=''},
   fail:reason=>{
     area.auditing=null;area.auditError=true;
     if(areaSearch!==area)return;
     $('crossStatus').textContent=reason+' Unchecked items remain review only.';
     render();
   },
   done:verdict=>{
     if(areaSearch!==area||area.auditing!==item||item.pair!==pair)return;
     area.auditing=null;
     $('crossStatus').textContent='';
     item.agreement=verdict;
     if(verdict==='match'){
       item.uncertain=false;
       if(p.uncertain){
         // Keep the primary card, source and phone script on the same dish.
         const old={};
         for(const key of Object.keys(item)){old[key]=p[key];p[key]=item[key]}
         p.options[p.options.indexOf(item)]=old;
       }
       p.reviewOnly=false;
       p.note='Cross-checked menu descriptions. Confirm the location, ingredients and shared equipment before ordering.';
     }
     area.checks?.groups.delete(p);
     if(isSaved(p.id)||state.log[p.id]){remember(p);persist()}
     progress();render();
   }
 });
 if(!started)area.auditing=null;
}
function rankResults(places,q){
 checkSources();
 const flow=discovery;
 if(!flow)return places;
 if(flow.waiting)return [];
 const people=activeDiners();
 const eligible=places.filter(p=>allowed(p)&&!blocked(p));
 const ranked=MenuAssistant.shortlist(eligible,q,Party,DinnerSearch,flow.cache??=new WeakMap());
 const nearest=trip.nearest&&planOrigin();
 if(nearest)ranked.sort((a,b)=>byDistance(a.p,b.p));
 const list=ranked.slice(0,6);
 const context=JSON.stringify([people.map(p=>[p.id,p.version]),list.map(r=>[r.p.id,r.orders])]);
 if(flow.model&&(nearest||flow.model.context!==context)){
   flow.model=null;
 }
 if(!people.length&&q.group){
   rankingStatus('Select who’s eating in Diners to rank for everyone. These menus have not been checked against any profiles.');
   return eligible;
 }
 const n=people.length;
 const basis=trip.drive?'Sorted by drive time among menus passing the current checks.':nearest?'Nearest first among menus passing the current checks.':n?(n===1?'Ranked by dish options for one diner.':'Ranked for '+n+' diners. Places with more options for the most limited diner come first.'):'No diners selected. Ranked by menu options only.';
 if(!ranked.length){
   rankingStatus(task||areaSearch?.auditing?'Checking menus for possible dishes…':'No menu matched all checks. Open Menu sources for dishes to verify with the kitchen.');
   return [];
 }
 if(!nearest&&!areaSearch?.auditing&&(!task||task.checkpoint)&&!flow.model&&!flow.inference&&!flow.aiError&&$('useAI').checked&&list.length>1){
   const model=flow.model={context,message:'Preparing on-device comparison…'};
   flow.inference=model;
   const current=()=>discovery===flow&&flow.model===model;
   const update=message=>{if(current()){model.message=message;rankingStatus(basis+' '+message)}};
   openAssistant.rankMain(list,flow.prompt,{
     status:update,
     cancel:()=>{flow.inference=null;update('AI comparison paused. Showing the rules ranking.')},
     fail:reason=>{
       flow.inference=null;
       flow.aiError=reason+' Showing the rules ranking.';
       if(discovery===flow)render();
     },
     done:data=>{
       flow.inference=null;
       if(discovery!==flow)return;
       if(!current()){render();return}
       model.choice=list[data.index].p.id;
       model.message='On-device AI picked a first option from '+list.length+' candidates. Other results follow the profile ranking.';
       render();
     }
   });
 }
 const choice=flow.model?.choice;
 const first=ranked.findIndex(r=>r.p.id===choice);
 if(first>0)ranked.unshift(...ranked.splice(first,1));
 rankingStatus(nearest?basis:basis+' '+(flow.aiError||flow.model?.message||(list.length===1?'One menu to check.':'Using local rules.')));
 return ranked.map(({p,orders,minimum},i)=>{
   // Keep the dish shown in each card and its kitchen script in sync.
   for(const [j,d] of p.group.diners.entries()){
     d.best=d.choices.find(x=>x.item===orders[j].item);
     d.choices=[d.best,...d.choices.filter(x=>x!==d.best)];
   }
   p.rankLabel=(p.id===choice?'✦ AI pick':'#'+(i+1))+' · '+(n>1?'At least ':'')+minimum+
     (minimum===1?' dish':' dishes')+(n>1?' each':'')+' to check';
   return p;
 });
}
function submitSearch(e){
 e.preventDefault();
 clearDiscovery();
 const request=Outings.intent($('search').value);
 const prompt=request.text;
 $('search').value=prompt;
 const q=query();
 const typed=q.areas.length===1?q.areas[0]:null;
 if(q.cuisines.length)category=-1;
 const timing=request.mode?{mode:request.mode,date:request.date,time:request.time}:{};
 if(request.meet){
   editPlan({...trip,...timing,fromSearch:true},'both');
   return;
 }
 if(trip.drive&&(request.origin||request.radius||q.areas.length)){
   leaveCity();
   trip={mode:trip.mode,date:trip.date,time:trip.time};
 }
 const point=request.origin?pointFor(slots.find(s=>s.toLowerCase()===request.origin)):trip.point;
 const selected=$('area').value;
 if(request.origin&&!point||request.radius&&!point&&!typed&&!areaSearch&&(!selected||['pen','south'].includes(selected))){
   editPlan({...trip,...timing,point:null,radius:request.radius||3,needsPin:true,fromSearch:true});
   return;
 }
 Object.assign(trip,timing);
 if(trip.drive){
   applyPlan(trip,true);
   return;
 }
 if(point&&(!q.areas.length||request.origin)){
   applyPlan({...trip,point,radius:request.radius||trip.radius||3,nearest:request.radius||request.origin?true:trip.nearest},true);
   return;
 }
 if(typed&&trip.point){
   leaveCity();trip={mode:trip.mode,date:trip.date,time:trip.time};
 }
 if(request.radius)Object.assign(trip,{radius:request.radius,nearest:true});
 const locationPhrase=/\b(?:in|near|around)\s+\w/i.test(prompt);
 const name=typed||(!q.areas.length&&!locationPhrase&&(areaSearch?.city.name||(!['pen','south'].includes(selected)&&selected)));
 const city=bayCenter(name);
 if(!name||(!city&&!DinnerSearch.bayCities.includes(name)&&name!==areaSearch?.city.name)){
   if(q.areas.length>1||!locationPhrase){
     discovery={prompt};render();
     cityStatus('Comparing current menus. Include one city to discover new restaurants.');
   }else{
     render();$('citySettings').open=true;
     cityStatus('Enter a city in Other cities to start a live search. Only the city name will be sent.');
   }
   return;
 }
 discovery={prompt,waiting:true};
 $('cityQuery').value=name;
 $('cityOptions').hidden=true;
 saved=false;visibleCount=36;
 render();
 runCity(async signal=>{
   let location=city||(areaSearch?.city.name===name?areaSearch.city:null);
   if(!location){
     cityStatus('Looking up '+name+' in California…');
     const results=await Live.cities(name,signal);
     signal.throwIfAborted();
     location=results.find(c=>DinnerSearch.norm(c.name)===DinnerSearch.norm(name)&&/\bCalifornia\b/.test(c.label));
     if(!location)throw Error('Could not confirm that city in California. Choose it in Other cities.');
     location={...location,name};
   }
   await selectLocation(location,signal,true);
 });
}
