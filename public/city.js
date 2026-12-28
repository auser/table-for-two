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
 $('moreCity').disabled=running;
 $('lookup').disabled=running;
 $('cityOptions').disabled=running;
}
function stopCity(){
 task?.abort();
 task=null;
 busy(false);
}
function leaveCity(){
 stopCity();areaSearch=null;shortcuts();
 $('cityOptions').hidden=$('moreCity').hidden=$('returnHome').hidden=true;
 $('where').hidden=false;
 cityStatus('');
}
async function runCity(fn){
 stopCity();
 const controller=new AbortController();
 task=controller;busy(true);
 try{await fn(controller.signal)}
 catch(e){
   if(!controller.signal.aborted)cityStatus((e.name==='TimeoutError'?'Request timed out.':e.name==='TypeError'?'Could not reach the lookup service.':e.message)+' Try again or browse saved places.');
 }finally{if(task===controller){task=null;busy(false)}}
}
function nextRows(){
 return Live.prioritize(areaSearch.rows,category,query()).filter(p=>!p.tried);
}
function progress(){
 if(!areaSearch)return;
 const {rows,city,km}=areaSearch,checked=rows.filter(p=>p.tried),found=checked.filter(p=>!p.unread);
 const remaining=nextRows().length;
 $('moreCity').hidden=!remaining;
 $('moreCity').textContent='Check '+Math.min(6,remaining)+' more';
 cityStatus(city.label+' · '+rows.length+' websites within '+km+' km of center · '+found.length+(found.length===1?' menu read · ':' menus read · ')+(checked.length-found.length)+' unavailable'+
   (rows.length===0?' · Try a larger distance.':remaining?' · '+remaining+' left in this cuisine.':' · No further websites in this selection.'));
}
async function batch(signal,one=null){
 const list=one?[one]:nextRows().slice(0,6);
 let complete=0,notice='';
 const status=()=>cityStatus(areaSearch.city.label+' · '+areaSearch.rows.length+' restaurants found · Checking menus '+complete+' of '+list.length+'…');
 status();
 let cursor=0;
 async function worker(){
   while(cursor<list.length&&!notice){
     const p=list[cursor++];
     try{
       const [lead,...options]=await Live.check(p,signal);
       signal.throwIfAborted();
       Object.assign(p,lead,{options,unread:false,fresh:true,note:'Extracted from a public page. Verify the dish, location, ingredients and preparation with the kitchen.'});
     }catch(e){
       signal.throwIfAborted();
       if(/limit/i.test(e.message)){notice=e.message;break}
       p.dish='Menu unavailable';p.note='Could not identify menu items. The website may be blocked, image-only or missing a menu. Contact the restaurant.';
     }
     p.tried=true;complete++;
     remember(p);render();status();
   }
 }
 await Promise.all([worker(),worker(),worker()]);
 signal.throwIfAborted();persist();render();progress();
 if(notice)cityStatus($('liveStatus').textContent+' '+notice);
}
async function selectLocation(city,signal){
 const km=Number($('radius').value);
 cityStatus('Finding restaurants near '+city.label+'…');
 const rows=await Live.nearby(city,km,signal);
 signal.throwIfAborted();
 const oldCities=[...new Set([...(areaSearch?[areaSearch.city.name]:[]),...places.map(p=>p.city),...bayCenters.map(c=>c.name),'South Bay','Peninsula'])];
 let words=$('search').value;
 for(const previous of oldCities.sort((a,b)=>b.length-a.length)){
   if(!previous||DinnerSearch.norm(previous)===DinnerSearch.norm(city.name))continue;
   const i=words.toLowerCase().indexOf(previous.toLowerCase());
   if(i!==-1&&(!i||words[i-1]===' ')&&(!words[i+previous.length]||words[i+previous.length]===' ')){
     words=words.slice(0,i)+' '+words.slice(i+previous.length);
   }
 }
 $('search').value=words.trim().replace(/ (in|near|around)$/i,'');
 saved=false;visibleCount=36;areaSearch={rows,city,km};shortcuts();
 $('area').value='';$('where').hidden=true;$('returnHome').hidden=false;
 render();
 await batch(signal);
}
function initCity(){
 shortcuts();
 $('quickCities').onclick=e=>{
   const button=e.target.closest('[data-center]');if(!button)return;
   $('cityQuery').value=bayCenters[+button.dataset.center].name;
   $('cityForm').requestSubmit();
 };
 $('cityForm').onsubmit=e=>{
   e.preventDefault();
   const name=$('cityQuery').value.trim();
   if(!name)return;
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
 $('cityOptions').onchange=()=>runCity(signal=>selectLocation(locations[+$('cityOptions').value],signal));
 $('search').onkeydown=e=>{
   if(e.key==='Enter'&&areaSearch&&!task&&nextRows().length){
     e.preventDefault();runCity(signal=>batch(signal));
   }
 };
 $('moreCity').onclick=()=>runCity(signal=>batch(signal));
 $('returnHome').onclick=()=>reset();
 $('stopCity').onclick=()=>{stopCity();progress();cityStatus('Stopped. '+(areaSearch?$('liveStatus').textContent:''))};
}

