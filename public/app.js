'use strict';
const $=id=>document.getElementById(id), modal=$('dialog');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
 heart:'M20.5 5.7C18 3.2 14.3 4 12 6.5 9.7 4 6 3.2 3.5 5.7 0 9.6 3.6 15.1 12 21c8.4-5.9 12-11.4 8.5-15.3Z',
 pin:'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0 M14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 sliders:'M3 7h6m4 0h8M3 17h10m4 0h4M13 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 plus:'M12 4v16M4 12h16',down:'M6 9l6 6 6-6',close:'M6 6l12 12M6 18 18 6',
 dice:'M7 2h10q5 0 5 5v10q0 5-5 5H7q-5 0-5-5V7q0-5 5-5M7 7h.6v.6H7zM12 12h.6v.6H12zM16.5 16.5h.6v.6h-.6z',
 copy:'M9 9h12v12H9zM5 15H3V3h12v2',
 phone:'M5 3h4l1 5-2 2q2 4 6 6l2-2 5 1v4q0 2-3 2C10 20 4 14 3 6q0-3 2-3Z'
};
const icon=(key,size=19,fill=false)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="'+(fill?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[key]+'"/></svg>';
const opts=(items,selected)=>items.map(([v,label])=>'<option value="'+esc(v)+'" '+(String(selected)===String(v)?'selected':'')+'>'+esc(label)+'</option>').join('');
const link=(url,label,c='')=>'<a class="link '+c+'" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+label+'</a>';
const maps=q=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q);
const key='table-for-two.pages.v1';
let places=[],feed=null;
let state={saved:[],custom:[],log:{},cooked:false,exclude:[],contact:'unsure'};
try{Object.assign(state,JSON.parse(localStorage.getItem(key)))}catch{}
function persist(){try{localStorage.setItem(key,JSON.stringify(state))}catch{$('local').textContent='Storage unavailable. Changes last only until reload.'}}
let saved=false,category=-1,shown=[],previous=null;
function catalog(){
 const current=[...state.custom,...places];
 const archive=Object.values(state.archive||{}).filter(p=>!current.some(x=>x.id===p.id)).map(p=>({...p,retired:true,fresh:false}));
 return current.concat(archive).map(p=>{
  const review=analyze(p,state.profile);
  return {...p,review,flags:[...new Set([...(p.flags||[]),...review.flags])]};
 });
}
function remember(p){
 if(p.id.startsWith('osm')){
  state.archive??={};
  const {review,flags,...item}=p;
  if(isSaved(p.id)||state.log[p.id])state.archive[p.id]=item;
  else delete state.archive[p.id];
 }
}
function updateFeed(){
 $('loadProfile').textContent=state.profile?'Manage food list':'Load food list';
 $('matchesOnly').disabled=!state.profile;
 $('feedTitle').textContent=feed?.date?'Menu refresh · '+feed.date:'Starter menus · Dec 28, 2026';
 $('stats').textContent=(feed?.date?(feed.discoveryOK?feed.discovered+' restaurant websites found':'Discovery unavailable')+' · '+feed.matched+' of '+feed.attempted+' sites returned menu matches. ':'Showing dated starter entries. ')+(state.profile?'Food list loaded on this device.':'Load a local food list to compare ingredients.');
}
const isSaved=id=>state.saved.includes(id);
const blocked=p=>['ingredients','equipment'].some(k=>state.log[p.id]?.[k]==='no');
const allowed=p=>!p.retired&&!p.review?.missing.length&&!(state.profile?.noDairy&&p.review?.dairy)&&!(p.type==='raw'&&state.cooked)&&!state.exclude.includes(p.type);
const norm=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
$('prefs').innerHTML=icon('sliders')+'Food list';
$('add').innerHTML=icon('plus')+'New place';
$('pick').innerHTML=icon('dice')+'Pick for me';
$('close').innerHTML=icon('close');
$('where').innerHTML=icon('pin')+'<select aria-label="Area" id="area"></select>'+icon('down',16);
$('find').innerHTML=icon('search')+'<input type="search" placeholder="Search places" aria-label="Search names, cities or dishes" id="search">';
function render(){
 updateFeed();
 const city=$('area').value;
 const cities=[...new Set(catalog().map(p=>p.city))].filter(x=>x!=='San Francisco').sort();
 $('area').innerHTML=opts([['','All areas'],['San Francisco','San Francisco'],['pen','Peninsula'],...cities.map(c=>[c,c])],city);
 $('all').setAttribute('aria-pressed',!saved);$('saved').setAttribute('aria-pressed',saved);
 $('num').textContent=state.saved.length;
 $('title').textContent=saved?'Saved places':'Where should we eat?';
 $('intro').textContent=saved?'Your shortlist, with the latest kitchen notes on this device.':'Find a dish, check the ingredients and plan your call.';
 $('chips').innerHTML=['All',...types].map((t,i)=>'<button class="chip" data-cat="'+(i-1)+'" aria-pressed="'+(category===i-1)+'">'+t+'</button>').join('');
 const a=$('area').value,q=norm($('search').value.trim());
 shown=catalog().filter(p=>(!saved||isSaved(p.id))&&(category<0||category===p.cuisine)&&(!a||(a==='pen'?p.city!=='San Francisco':p.city===a))&&norm([p.name,p.area,p.city,p.dish,types[p.cuisine],plans[p.type][0]].join(' ')).includes(q)&&(saved||(!p.retired&&!(p.type==='raw'&&state.cooked)&&!state.exclude.includes(p.type)))
 &&(!$('autoOnly').checked||p.id.startsWith('osm'))
 &&(!$('matchesOnly').checked||p.review.hits.length&&allowed(p)&&!blocked(p)&&!p.review.dairy&&!p.flags.length)
 &&(!$('hideDairy').checked||!p.review.dairy))
 .sort((a,b)=>Number(allowed(b)&&!blocked(b))-Number(allowed(a)&&!blocked(a))||
 Number(b.fresh===true)-Number(a.fresh===true)||Number(b.review.hits.length>0)-Number(a.review.hits.length>0)||
 Number(b.id.startsWith('osm'))-Number(a.id.startsWith('osm')));
 $('count').textContent=shown.length+(shown.length===1?' place':' places');
 $('pick').disabled=!shown.some(p=>allowed(p)&&!blocked(p));
 $('grid').innerHTML=shown.map(p=>{
 const fav=isSaved(p.id),log=state.log[p.id],flag=blocked(p)||!allowed(p);
 const badge=p.retired?'Archived':p.review.dairy?'Dairy mentioned':blocked(p)?'Cannot accommodate':!allowed(p)?'Filtered out':log?.ingredients==='yes'&&log?.equipment==='yes'?'Recheck on visit':log?.ingredients==='yes'?'Check equipment':p.type==='pho'?'Check broth':p.type==='thai'?'Custom order':'Call ahead';
 return '<article class="card" data-place="'+esc(p.id)+'">'+picture(p.type,p.i)+(p.id.startsWith('osm')?'<span class="found">Auto-discovered</span>':'')+'<button class="round" data-save="'+p.id+'" aria-label="Save '+esc(p.name)+'" aria-pressed="'+fav+'">'+icon('heart',20,fav)+'</button><div class="body"><div class="meta"><b>'+types[p.cuisine]+'</b> · '+esc(p.area?p.area+', SF':p.city)+'</div><h2>'+esc(p.name)+'</h2><p>'+'Ask for '+esc(p.dish)+'</p><p class="small findings">'+esc(p.review.dairy?'Check dairy before ordering':p.flags.length?'Review · '+p.flags.slice(0,4).join(', '):p.review.hits.length?'Listed · '+p.review.hits.join(', '):'Full ingredients unknown')+'</p><div class="row"><span class="tag '+(flag?'no':log?.equipment==='yes'?'gray':'')+'">'+badge+'</span><button class="open" data-id="'+p.id+'" aria-label="View order for '+esc(p.name)+'">View order</button></div></div></article>';
 }).join('')||'<div class="empty"><h2>'+(saved?'No saved places here':'No matches yet')+'</h2><p>Try another area, clear your filters or add a restaurant.</p><button class="outline" id="reset">Explore all</button></div>';
}
function reset(mode=false){for(const k of ['matchesOnly','hideDairy','autoOnly'])$(k).checked=false;saved=mode;category=-1;$('area').value='';$('search').value='';render()}
$('all').onclick=()=>reset();$('saved').onclick=()=>reset(true);
$('area').onchange=render;$('search').oninput=render;
$('chips').onclick=e=>{const b=e.target.closest('[data-cat]');if(b){category=Number(b.dataset.cat);render();$('chips').querySelector('[aria-pressed=true]').focus({preventScroll:true})}};
function heart(id){const p=catalog().find(x=>x.id===id);state.saved=isSaved(id)?state.saved.filter(v=>v!==id):[...state.saved,id];if(p)remember(p);persist();render()}
$('grid').onclick=e=>{
 const save=e.target.closest('[data-save]');
 if(save){heart(save.dataset.save);return}
 const card=e.target.closest('[data-place]');
 if(card){
  const place=catalog().find(p=>p.id===card.dataset.place);
  if(place)detail(place);
 }else if(e.target.closest('#reset'))reset();
};
$('pick').onclick=()=>{let list=shown.filter(p=>allowed(p)&&!blocked(p));if(list.length>1)list=list.filter(p=>p.id!==previous);if(list.length)detail(list[Math.floor(Math.random()*list.length)])};
function show(html){
 $('inside').innerHTML=html+'<div role="status" id="feedback"></div>';
 if(!modal.open)modal.showModal();modal.scrollTop=0;
}
$('close').onclick=()=>modal.close();
modal.onclick=e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}};
async function copy(t){
 try{await navigator.clipboard.writeText(t);$('feedback').textContent='Copied.';return true}
 catch{$('feedback').innerHTML='<label class="entry">Select and copy this text<textarea readonly>'+esc(t)+'</textarea></label>';$('feedback').querySelector('textarea').select();return false}
}
function script(p){
 const [,order,checks,equipment]=plans[p.type];
 const extras=p.flags?.length?' The menu mentions '+p.flags.join(', ')+'. Can you check each of those specifically and prepare the dish separately?':'';
 const cross=state.contact==='avoid'?'We need to avoid cross-contact. Can you use ':state.contact==='shared'?'Shared equipment is acceptable if cleaned. Could you use ':'We’re checking how shared equipment is handled. Can you use ';
 return 'Hi! I’m planning dinner for two at '+p.name+'. One of us has a limited food list.'+(state.profile?.noDairy?' We need a dairy-free preparation.':'')+' Could the chef check whether you can serve '+order+'?\n\n'+checks+extras+' Could you verify every ingredient, including any butter, milk, whey, milk powder, cooking spray or prepared sauces? We need to check any extras before ordering.\n\n'+cross+equipment+'? What else touches the food during preparation? If anything is uncertain, please let us know.';
}
function detail(p){
 previous=p.id;
 const log=state.log[p.id]||{}, custom=p.id.startsWith('u');
 const choice=(k,label)=>'<label class="entry">'+label+'<select id="'+k+'">'+opts([['','Unconfirmed'],['yes','Kitchen confirmed'],['no','Cannot accommodate']],log[k])+'</select></label>';
 const caution=p.type==='pho'?'Recipes vary. Review the entire broth and chicken seasoning and confirm the exact noodles. A familiar dish name alone cannot establish a match.':p.type==='raw'?'This request uses raw fish. Choose cooked salmon instead if raw fish is unsuitable.':'Ask for the exact preparation below. The standard sides and seasonings may differ.';
 show('<div class="over">'+types[p.cuisine]+' · '+esc(p.city)+'</div><h2 id="dt">'+esc(p.name)+'</h2><p class="muted">'+esc([p.address,p.city].filter(Boolean).join(', '))+'</p>'+
 '<div class="btns">'+(p.phone?'<a class="link primary" href="tel:+1'+p.phone+'">'+icon('phone',16)+' '+p.phone.replace(/(\d{3})(\d{3})(\d{4})/,'$1-$2-$3')+'</a>':'')+(p.url?link(p.source||p.url,'Menu'):'')+link(maps([p.name,p.address,p.city,'CA'].join(' ')),'Map')+'<button class="outline" id="fav"></button></div>'+
 '<h3>Ask for '+esc(p.dish)+'</h3><p>'+esc(p.note)+'</p>'+analysisBox(p)+'<div class="warn">'+(blocked(p)?'Your notes say the kitchen cannot accommodate this request. ':!allowed(p)?'Excluded by your current food filters. ':'')+caution+'</div>'+
 '<div class="box"><h3>Ask the kitchen</h3>'+script(p).split('\n\n').map(s=>'<p>'+esc(s)+'</p>').join('')+'<button class="outline" id="copy">'+icon('copy',17)+'Copy call script</button></div>'+
 '<h3>Kitchen notes</h3><p class="small muted">Record both answers separately. Reconfirm on each visit.</p><div class="two">'+choice('ingredients','Ingredients match')+choice('equipment','Prep meets your needs')+'</div>'+
 '<label class="entry">What did they say?<textarea id="notes" maxlength="1500" placeholder="Who you spoke with, changes to request…">'+esc(log.notes)+'</textarea></label>'+
 '<div class="btns"><button class="primary" id="record">Save notes</button><button class="outline" id="another">Another pick</button></div><p id="last" class="muted small">'+(log.date?'Last saved '+esc(log.date):'')+'</p>'+(custom?'<button class="text" id="remove">Remove this place</button>':''));
 const update=()=>{$('fav').innerHTML=icon('heart',17,isSaved(p.id))+(isSaved(p.id)?'Saved':'Save');$('fav').setAttribute('aria-pressed',isSaved(p.id));$('another').disabled=!shown.some(x=>x.id!==p.id&&allowed(x)&&!blocked(x))};
 update();$('fav').onclick=()=>{heart(p.id);update()};
 $('copy').onclick=async()=>{if(await copy(script(p)))$('copy').textContent='Copied'};
 $('record').onclick=()=>{state.log[p.id]={ingredients:$('ingredients').value,equipment:$('equipment').value,notes:$('notes').value,date:new Date().toLocaleString(),evidence:p.evidence};remember(p);persist();render();detail(p);$('last').scrollIntoView({block:'nearest'})};
 $('another').onclick=()=>$('pick').click();
 if(custom)$('remove').onclick=()=>{if($('remove').textContent!=='Confirm removal'){$('remove').textContent='Confirm removal';return}state.custom=state.custom.filter(x=>x.id!==p.id);state.saved=state.saved.filter(id=>id!==p.id);delete state.log[p.id];persist();modal.close();render()};
}
$('prefs').onclick=()=>{
 const foods=state.profile?.foods||{};
 show('<div class="over">Your preferences</div><h2 id="dt">Food list</h2><p>Load a personal JSON file once per browser. This app keeps your food list and notes in local browser storage. Only import on a trusted device.</p><label class="entry">Food list file<input id="import" type="file" accept=".json,application/json"></label><p class="small" id="result" role="status"></p>'+(state.profile?'<button class="text" id="forget">Forget this list</button>':'')+'<div class="warn">'+(state.profile?.noDairy?'Avoid dairy. ':'')+'Menu excerpts can miss ingredients. Always verify the recipe and equipment.</div>'+
 '<label class="entry">Shared equipment<select id="contact">'+opts([['unsure','Unsure — ask about shared equipment'],['avoid','Avoid cross-contact'],['shared','Cleaned shared equipment is OK']],state.contact)+'</select></label>'+
 '<div class="checks"><label><input id="cooked" type="checkbox" '+(state.cooked?'checked':'')+'>Cooked dishes only</label><h3>Include these requests</h3>'+
 Object.entries(plans).map(([id,[n]])=>'<label><input class="inc" value="'+id+'" type="checkbox" '+(state.exclude.includes(id)?'':'checked')+'>'+n+'</label>').join('')+'</div><button class="primary" id="apply">Apply preferences</button><h3>Original food list</h3>'+
 Object.entries(foods).map(([title,list])=>'<details><summary>'+esc(title)+'</summary><p>'+esc(list)+'</p></details>').join('')+'<p class="small muted">Composite foods and named brands apply only as listed. Ask about any substitution. Saved places remain visible even if filtered out.</p>');
 $('import').onchange=async()=>{
  const file=$('import').files[0];if(!file)return;
  try{
   if(file.size>50000)throw Error();
   const data=JSON.parse(await file.text());
   if(!data.foods||typeof data.foods!=='object'||Array.isArray(data.foods)||!Object.keys(data.foods).length||!Object.values(data.foods).every(x=>typeof x==='string'&&x.trim())||typeof data.noDairy!=='boolean')throw Error();
   state.profile={foods:data.foods,noDairy:data.noDairy};
   for(const log of Object.values(state.log))if(log.ingredients==='yes')log.ingredients='';
   persist();modal.close();render();
  }catch{$('result').textContent='Choose a valid food list JSON file under 50 KB.'}
 };
 if($('forget'))$('forget').onclick=()=>{delete state.profile;$('matchesOnly').checked=false;persist();modal.close();render()};
 $('apply').onclick=()=>{if(state.contact!==$('contact').value){
 for(const log of Object.values(state.log))if(log.equipment==='yes')log.equipment='';
 }
 state.contact=$('contact').value;state.cooked=$('cooked').checked;state.exclude=[...document.querySelectorAll('.inc:not(:checked)')].map(x=>x.value);persist();modal.close();render()};
};
function scan(t,c){
 const results=[];
 for(const line of t.split(/\n/)){
  const s=norm(line);
  const type=/\b(pho ga|chicken pho|chicken noodle soup|pho chicken)\b/.test(s)?'pho':/\b(thighs?|momo)\b/.test(s)?'skewer':/\b(salmon|sake sashimi)\b/.test(s)?(/sashimi|nigiri|raw|maki|roll/.test(s)?'raw':c===1?'thai':'grill'):null;
  if(!type)continue;
  const flags=s.match(/\b(milk|butter|buttermilk|milkfat|cream|creamy|ghee|yogurt|cheese|parmesan|whey|casein|lactose|dairy|onions?|scallions?|ginger|garlic|basil|oil|curry|sauce|soy|tare|glaze|ponzu|miso|teriyaki|mayo|sugar|vinegar|fried|smoked|spicy|stock|broth|tofu|tuna|shrimp|marinated|sesame)\b/g)||[];
  results.push({line:line.trim().slice(0,450),type,flags:[...new Set(flags)]});
  if(results.length===30)break;
 }
 return results;
}
$('add').onclick=()=>{
 const area=$('area').value;
 show('<div class="over">Expand your list</div><h2 id="dt">Find a new place</h2><p>Search Maps, then paste menu lines here to generate an order request. Only the cuisine and city go into the Maps search.</p>'+
 '<form id="new"><div class="two"><label class="entry">Cuisine<select id="cuisine">'+opts(types.map((v,i)=>[i,v]),Math.max(0,category))+'</select></label><label class="entry">City<select id="city">'+opts(['San Francisco','Daly City','South San Francisco','San Bruno','Millbrae','Burlingame','San Mateo','Foster City','Belmont','San Carlos','Redwood City','Menlo Park','Palo Alto','Los Altos','Mountain View'].map(v=>[v,v]),area==='pen'?'San Mateo':area)+'</select></label></div><div id="mapsearch" class="btns"></div>'+
 '<label class="entry">Restaurant name<input id="name" required maxlength="75" placeholder="Name of restaurant"></label><label class="entry">Phone (optional)<input type="tel" id="tel" placeholder="415 555 0100"></label><label class="entry">Menu URL (optional)<input type="url" id="url" placeholder="https://…"></label>'+
 '<label class="entry">Menu text (optional)<textarea maxlength="50000" id="menu" placeholder="One dish per line, including the description"></textarea></label><p class="muted small">Looks for salmon, chicken thigh and chicken phở keywords. Flags some common extras. Other ingredients may be missing or overlooked.</p><div id="matches"></div>'+
 '<label class="entry">Request to generate<select id="request"></select></label><div class="btns"><button class="primary">Add place &amp; view request</button></div><p class="small" role="alert" id="error"></p></form>');
 let selection=null;
 function scanMenu(){
  selection=null;const c=+$('cuisine').value;
  const results=scan($('menu').value,c);
  $('matches').innerHTML=results.length?'<h3>Select a menu line</h3>'+results.map(({line,type,flags},i)=>'<button type="button" class="match" data-i="'+i+'" aria-pressed="false">'+esc(line)+'<span>Ask for '+plans[type][0].toLowerCase()+(flags.length?' · Check '+flags.join(', '):' · Review all ingredients')+'</span></button>').join(''):$('menu').value?'<p class="warn">No matching keywords. Choose a request manually and check availability.</p>':'';
  $('matches').onclick=e=>{const b=e.target.closest('button');if(!b)return;selection=results[b.dataset.i];$('request').value=selection.type;document.querySelectorAll('.match').forEach(x=>x.setAttribute('aria-pressed',x===b))};
 }
 function configure(){
  const c=+$('cuisine').value;
  $('mapsearch').innerHTML=link(maps(types[c]+' restaurants in '+$('city').value+', CA'),icon('search')+'Search Google Maps');
  $('request').innerHTML=opts(Object.entries(plans).map(([id,[name]])=>[id,name]),['grill','thai','raw','pho'][c]);scanMenu();
 }
 configure();$('cuisine').onchange=$('city').onchange=configure;$('menu').oninput=scanMenu;
 $('new').onsubmit=e=>{
  e.preventDefault();
  const name=$('name').value.trim(),phone=$('tel').value.replace(/\D/g,'').replace(/^1(?=\d{10}$)/,''),url=$('url').value.trim(),type=$('request').value;
  if(!name||($('tel').value&&!/^\d{10}$/.test(phone))||(url&&!/^https?:\/\//i.test(url))){$('error').textContent='Check the restaurant name, 10-digit phone number and http or https link.';return}
  if(!allowed({type})){$('error').textContent='That request is excluded by your food preferences. Choose another request.';return}
  const p={id:'u'+Date.now(),evidence:selection?.line,i:state.custom.length+2,flags:selection?.flags||[],name,city:$('city').value,cuisine:+$('cuisine').value,phone,url,type,dish:plans[type][0],note:selection?'Your menu excerpt — '+selection.line+(selection.flags.length?' · Check '+selection.flags.join(', ')+'.':'')+' Confirm that a separate preparation is possible.':'Custom request. Check whether the kitchen offers this dish and review every ingredient.'};
  state.custom.unshift(p);state.saved.push(p.id);persist();reset();detail(catalog().find(x=>x.id===p.id));
 };
};

function analysisBox(p){
 const {hits,missing,dairy}=p.review;
 const date=p.checked?(p.fresh?'Matched on ':p.id.startsWith('osm')?'Retained from ':'Menu reference · ')+p.checked:'User entry';
 return '<div class="box"><div class="over">'+esc(date)+'</div><p>'+esc(p.evidence||'No menu excerpt available.')+'</p>'+
 (dairy?'<p><b>Possible dairy ingredient.</b> Check the label and recipe.</p>':'')+
 (state.profile?'<p><b>Food list terms</b> · '+esc(hits.join(', ')||'No explicit matches')+'</p>':'<p>Load a food list to compare.</p>')+
 (missing.length?'<p><b>Request outside the list</b> · '+esc(missing.join(', '))+'</p>':'')+
 '<p><b>Review</b> · '+esc(p.flags.join(', ')||'Ask for the full recipe')+'</p><p class="muted small">Keywords can refer to nearby dishes and may miss ingredients. Ask for the full recipe before ordering.</p></div>';
}
$('loadProfile').onclick=()=>$('prefs').click();
for(const k of ['matchesOnly','hideDairy','autoOnly'])$(k).onchange=render;
async function load(){
 try{
  const res=await fetch('./catalog.json',{cache:'no-cache'});
  if(!res.ok)throw Error();
  const data=await res.json();
  if(!Array.isArray(data.places)||!data.places.length)throw Error();
  feed=data;places=data.places;
 }catch{
  places=await (await fetch('./starters.json')).json();
 }
 for(const p of places){
  const log=state.log[p.id];
  if(log&&log.evidence!==p.evidence&&log.ingredients==='yes')log.ingredients='';
  if(isSaved(p.id)||log)remember(p);
 }
 persist();render();
}
render();
load().catch(()=>{$('stats').textContent='Could not load menus. Please reload the page.'});
