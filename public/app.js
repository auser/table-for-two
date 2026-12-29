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
Party.migrate(state);
function persist(){try{localStorage.setItem(key,JSON.stringify(state))}catch{$('local').textContent='Storage unavailable. Changes last only until reload.'}}
let visibleCount=36;
let saved=false,category=-1,shown=[],previous=null;
function query(){
 return DinnerSearch.parse(Outings.intent($('search').value).text,[...state.custom,...places,...(areaSearch?.rows||[]),...Object.values(state.archive||{})].map(p=>p.city));
}
function searchDiners(q){
 const diners=activeDiners().map(d=>({...d,avoid:[d.avoid,...q.avoid].filter(Boolean).join(', '),cooked:d.cooked||q.cooked}));
 if(!diners.length&&(q.avoid.length||q.cooked||q.foods.length))diners.push(Party.profile({name:'Search',avoid:q.avoid.join(', '),cooked:q.cooked},'temp'));
 for(const d of diners)d.filterKey=q.avoid.join('|');
 return diners;
}
function catalog(q=query()){
 const diners=searchDiners(q);
 const current=areaSearch?areaSearch.rows:[...state.custom,...places];
 if(areaSearch){
   // A new menu should not re-evaluate every previous dish. Reset the
   // per-search cache on any profile or filter change.
   const key=JSON.stringify([diners,q]);
   if(areaSearch.checks?.key!==key)areaSearch.checks={key,groups:new WeakMap()};
   const groups=areaSearch.checks.groups;
   return current.map(p=>{
     if(p.unread)return {...p,group:{diners:[],items:[],leads:0,conflicts:0,unknown:1}};
     if(!groups.has(p))groups.set(p,Party.compare(p,diners,q.foods));
     const group=groups.get(p);
     return {...p,group:{...group,diners:group.diners.map(d=>({...d}))}};
   });
 }
 const archive=Object.values(state.archive||{}).filter(p=>!current.some(x=>x.id===p.id)).map(p=>({...p,retired:true,fresh:false}));
 return current.concat(archive,Together.extras(current.concat(archive))).map(p=>{
  return {...p,group:Party.compare(p,diners,q.foods)};
 });
}
function remember(p){
 if(p.id.startsWith('osm')){
  if(p.live&&p.unread&&state.archive?.[p.id]?.evidence&&(isSaved(p.id)||state.log[p.id]))return;
  state.archive??={};
  const {group,fromShare,rankLabel,reviewEvidence,point,km,...item}=p;
  if(isSaved(p.id)||state.log[p.id])state.archive[p.id]=item;
  else delete state.archive[p.id];
 }
}
function updateFeed(){
 profileBar();
 if(areaSearch){
   $('feedTitle').textContent='On-demand search · '+areaSearch.city.label;
   $('stats').textContent=' · Website excerpts can be incomplete or out of date.';
   if(!task)progress();
   return;
 }
 $('feedTitle').textContent=feed?.date?'Menu refresh · '+feed.date:'Starter menus · Dec 28, 2026';
 $('stats').textContent=feed?.date?' · '+feed.matched+' of '+feed.attempted+' sites returned matches.'+(!feed.discoveryOK?' Discovery unavailable. Using cached places.':''):' · Starter entries only.';
}
const isSaved=id=>state.saved.includes(id);
function currentLog(p){
 const log=state.log[p.id]||{};
 if(log.scope&&log.scope===Party.scope(p))return log;
 return {...log,ingredients:log.ingredients==='no'?'no':'',equipment:log.equipment==='no'?'no':'',prior:!!log.date};
}
const blocked=p=>['ingredients','equipment'].some(k=>currentLog(p)[k]==='no');
const allowed=p=>!p.reviewIndex&&!p.unread&&(p.group.leads>0||(!p.group.diners.length&&!p.uncertain&&!Party.codes(p).length))&&!p.retired&&!p.group.conflicts&&!p.group.unknown;
const norm=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

$('add').innerHTML=icon('plus')+'<span class="longLabel">New place</span><span class="shortLabel">Add</span>';
$('pick').innerHTML=icon('dice')+'<span class="longLabel">Pick a place</span><span class="shortLabel">Pick one</span>';
$('close').innerHTML=icon('close');
$('where').innerHTML=icon('pin')+'<select aria-label="Area" id="area"></select>'+icon('down',16);
$('find').innerHTML=icon('search')+'<input type="search" maxlength="175" enterkeyhint="search" autocomplete="off" spellcheck="false" placeholder="Sushi in Mountain View" aria-label="Search dishes, cities and restrictions" id="search">';
function render(){
 updateFeed();
 Together.panel();
 DateNight.prepare();
 const city=$('area').value;
 const q=query();
 const entries=catalog(q);
 const notes=[...q.labels,...q.text.map(x=>(discovery?'Preference · ':'Keyword · ')+x)];
 if(q.unsupported.length)notes.push('Not checked · '+q.unsupported.join(', '));
 if(q.group&&!activeDiners().length)notes.push('Select profiles in Diners to check everyone');
 if(q.avoid.length||q.cooked)notes.push('Applied to everyone for this search');
 $('understood').textContent=notes.length?notes.join('  /  '):trip.point?'Search by cuisine or dish.':'Add a city to discover new places.';
 const cities=[...new Set(entries.map(p=>p.city))].filter(x=>x!=='San Francisco').sort();
 $('area').innerHTML=opts([['','All areas'],['San Francisco','San Francisco'],['pen','Peninsula'],['south','South Bay'],...cities.map(c=>[c,c])],city);
 $('all').setAttribute('aria-pressed',!saved);$('saved').setAttribute('aria-pressed',saved);
 $('num').textContent=state.saved.length;
 $('title').textContent=saved?'Saved places':trip.drive?.points.length===2?'Meet halfway':areaSearch?'Near '+planOrigin().name:'Where should we eat?';

 $('chips').innerHTML=['All',...types].map((t,i)=>'<button class="chip" data-cat="'+(i-1)+'" aria-pressed="'+(category===i-1)+'">'+t+'</button>').join('');
 const a=$('area').value;
 const browsing=trip.dateNight?[]:planFilter(entries.filter(p=>(!saved||Together.matches(p.id))&&(category<0||category===p.cuisine)&&
   (!a||(a==='pen'?DinnerSearch.regions.Peninsula.includes(p.city):a==='south'?DinnerSearch.regions['South Bay'].includes(p.city):p.city===a))&&
   DinnerSearch.matches(p,discovery?{...q,text:[]}:q)&&
   (saved||!p.retired)&&(!$('autoOnly').checked||p.id.startsWith('osm'))&&
   (!$('hideDairy').checked||!p.group.items.some(item=>analyze(item).dairy))));
 renderReviews(browsing,q);
 renderShared();
 shown=browsing.filter(p=>(saved||!p.reviewIndex)&&
   (!(q.avoid.length||q.cooked||q.group||$('matchesOnly').checked)||allowed(p)&&!blocked(p)))
 .sort((a,b)=>Number(blocked(a)||a.retired)-Number(blocked(b)||b.retired)||
    Number(!!a.unread)-Number(!!b.unread)||a.group.conflicts-b.group.conflicts||b.group.leads-a.group.leads||
    Number(b.fresh===true)-Number(a.fresh===true)||b.group.items.length-a.group.items.length);
 if(trip.nearest&&planOrigin())shown.sort((a,b)=>Number(blocked(a)||a.retired)-Number(blocked(b)||b.retired)||
   Number(allowed(b))-Number(allowed(a))||Number(!!a.unread)-Number(!!b.unread)||byDistance(a,b));
 shown=trip.dateNight?DateNight.rank(entries.filter(p=>Together.matches(p.id))):rankResults(shown,q);
 $('count').textContent=shown.length+(trip.dateNight?' ranked':'')+(shown.length===1?' place':' places');
 $('pick').disabled=!shown.some(p=>allowed(p)&&!blocked(p));
 $('showMore').hidden=shown.length<=visibleCount;
 $('showMore').textContent='Show more places ('+Math.max(0,shown.length-visibleCount)+')';
 $('grid').innerHTML=shown.slice(0,visibleCount).map(p=>{
 const fav=isSaved(p.id),log=currentLog(p),g=p.group,flag=blocked(p)||g.conflicts>0;
 const badge=p.unread?(p.tried?'Unavailable':'Unchecked'):p.retired?'Archived':blocked(p)?'Cannot accommodate':g.conflicts?g.conflicts+' with conflicts':
  log.ingredients==='yes'&&log.equipment==='yes'?'Recheck on visit':g.diners.length?g.leads+'/'+g.diners.length+' with leads':'Call ahead';
 return '<article class="card" data-place="'+esc(p.id)+'">'+picture(p.type,p.i)+(p.id.startsWith('osm')?'<span class="found">Auto-discovered</span>':'')+'<button class="round" data-save="'+p.id+'" aria-label="'+(Together.enabled()&&Sharing.validId(p.id)&&!fav?'Save and share ':'Save ')+esc(p.name)+'" aria-pressed="'+fav+'">'+icon('heart',20,fav)+'</button><div class="body">'+Together.badge(p.id)+(p.rankLabel?'<div class="rankLabel">'+esc(p.rankLabel)+'</div>':'')+'<div class="meta"><b>'+esc(p.live?p.kind:types[p.cuisine])+'</b> · '+esc(p.area?p.area+', SF':p.city)+'</div>'+hoursLine(p)+'<h2>'+esc(p.name)+'</h2>'+(g.items.some(x=>x.agreement==='match')?'<p class="small findings">Cross-checked menu · Confirm with kitchen</p>':'')+(p.unread?'<p class="menuState">'+esc(p.dish)+(p.url?' · View website':' · Check listing')+'</p>':groupCard(p))+'<div class="row"><span class="tag '+(flag?'no':log?.equipment==='yes'?'gray':'')+'">'+badge+'</span><button class="open" data-id="'+p.id+'" aria-label="View menu for '+esc(p.name)+'">'+(p.unread?'View place':'View menu')+'</button></div></div></article>';
 }).join('')||(trip.dateNight?DateNight.empty():'<div class="empty"><h2>'+(task?trip.drive&&!task.scanning?'Comparing drives…':'Checking restaurants…':saved?'No saved places here':'No matches yet')+'</h2><p>'+(task?'Menus will appear as they are read.':trip.drive?'Check the drive limits and arrival time, or try another cuisine. Only places with routes for all drivers can appear.':areaSearch?'Adjust the filters or try a wider radius. Unread menus cannot satisfy dietary filters.':'Try another area, clear your filters or search a city.')+'</p><button class="outline" id="reset">Explore all</button></div>');
}
function reset(mode=false){Together.reset();leaveCity();trip={mode:'any'};for(const k of ['matchesOnly','hideDairy','autoOnly'])$(k).checked=false;saved=mode;category=-1;$('area').value='';$('search').value='';render()}
const optionsToggle=$('optionsToggle');
optionsToggle.onclick=()=>optionsToggle.setAttribute('aria-expanded',optionsToggle.getAttribute('aria-expanded')!=='true');
$('all').onclick=()=>reset();$('saved').onclick=()=>{reset(true);if(Pairing.load('send')&&!Pairing.load('send').paired)Pairing.kick('send')};
$('showMore').onclick=()=>{visibleCount+=36;render()};
$('area').onchange=render;$('search').oninput=()=>{clearDiscovery();render()};
$('chips').onclick=e=>{const b=e.target.closest('[data-cat]');if(b){category=Number(b.dataset.cat);if(trip.drive)applyPlan(trip);else updateCuisine();$('chips').querySelector('[aria-pressed=true]').focus({preventScroll:true})}};
function heart(id,p=shown.find(x=>x.id===id)){state.saved=isSaved(id)?state.saved.filter(v=>v!==id):[...state.saved,id];if(p){remember(p);Together.choose(p,isSaved(id))}persist();render()}
$('grid').onclick=e=>{
 const vote=e.target.closest('[data-vote]');
 if(vote){Together.toggle(vote.dataset.vote,shown.find(p=>p.id===vote.dataset.vote));return}
 const save=e.target.closest('[data-save]');
 if(save){heart(save.dataset.save);return}
 const card=e.target.closest('[data-place]');
 if(card){
  const place=shown.find(p=>p.id===card.dataset.place);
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
function reviewFor(p,q={foods:[]}){
 if(blocked(p)||p.retired||p.unread)return;
 const review=KitchenReview.find(p,q,false);
 if(review||!p.reviewEvidence?.length||allowed(p))return review;
 const [item,...options]=p.reviewEvidence;
 if(p.group.items.some(x=>x.agreement==='conflict'))return;
 const group=Party.compare({...item,options},p.group.diners.map(d=>d.person),q.foods);
 const extra=KitchenReview.find({...p,group},q,false);
 return extra&&{p,checks:extra.checks};
}
function renderReviews(rows,q){
 const box=$('kitchenList');
 if(!activeDiners().length||discovery?.waiting){box.hidden=true;$('kitchenRows').innerHTML='';return}
 const results=rows.map(p=>reviewFor(p,q)).filter(Boolean);
 // A current listing wins over cached evidence. Offer a dated menu only
 // for a verified map ID when no live menu could be read.
 if(areaSearch&&!saved){
   for(const p of rows){
     if(!p.unread||!p.tried||blocked(p))continue;
     const cached=places.find(x=>x.id===p.id&&x.reviewIndex);
     if(!cached)continue;
     const fallback={...cached,group:Party.compare(cached,searchDiners(q),q.foods)};
     const review=reviewFor(fallback,q);
     if(review)results.push(review);
   }
 }
 box.hidden=!results.length;
 $('kitchenCount').textContent='Kitchen review · '+results.length+(results.length===1?' place':' places')+' to call';
 $('kitchenRows').innerHTML=results.map(({p,checks},i)=>
   '<button class="reviewRow" data-review="'+i+'"><strong>'+esc(p.name)+'</strong><small>'+esc(p.address||p.city)+'</small>'+
   checks.map(c=>'<span>'+esc(c.name)+' · '+esc(c.item.dish)+'</span>').join('')+
   '<small>Unconfirmed · View evidence and questions →</small></button>').join('');
 $('kitchenRows').onclick=e=>{
   const row=e.target.closest('[data-review]');
   if(row){const {p,checks}=results[row.dataset.review];detail(p,checks)}
 };
}
function reviewPanel(checks){
 if(!checks)return '';
 return '<div class="box reviewBox"><h3>Kitchen review · Unconfirmed</h3>'+
   checks.map(({item,name,issues,question})=>'<section><b>'+esc(name)+' · '+esc(item.dish)+'</b>'+
     '<p>'+esc(item.evidence)+'</p><p class="small"><a target="_blank" rel="noopener noreferrer" href="'+esc(item.source)+'">'+
     esc([item.sourceLabel||'Menu',item.checked].filter(Boolean).join(' · '))+'</a></p>'+
     '<p class="small">Check · '+esc(issues.join(', '))+'</p><p>'+esc(question)+'</p></section>').join('')+
   '<p>Confirm all ingredients and shared surfaces, utensils and oil. Skip the order if anything is unclear.</p></div>';
}
function script(p,reviewChecks){
 if(reviewChecks)return Party.call(p,reviewChecks);

 if(p.reviewOnly)return 'Is this the current menu at your location? Could the chef confirm the full ingredients and how you handle shared equipment?'+(p.group.diners.length?'\n\n'+Party.call(p):'');
 if(p.group.diners.length)return Party.call(p);
 if(p.unread)return 'Could the chef review the recipes and shared equipment with us?';
 if(p.type==='other')return 'Could you check every ingredient in '+p.dish+', including sauces, cooking fats and shared equipment?';
 const [,order,checks,equipment]=plans[p.type];
 const extras=p.flags?.length?' The menu mentions '+p.flags.join(', ')+'. Can you check each of those specifically and prepare the dish separately?':'';
 const cross=state.contact==='avoid'?'We need to avoid cross-contact. Can you use ':state.contact==='shared'?'Shared equipment is acceptable if cleaned. Could you use ':'We’re checking how shared equipment is handled. Can you use ';
 return 'Hi! I’m planning a meal at '+p.name+'. Could the chef check whether you can serve '+order+'?\n\n'+checks+extras+' Could you verify every ingredient, including any butter, milk, whey, milk powder, cooking spray or prepared sauces? We need to check any extras before ordering.\n\n'+cross+equipment+'? What else touches the food during preparation? If anything is uncertain, please let us know.';
}
function detail(p,checks=reviewFor(p)?.checks){
 previous=p.id;
 const log=currentLog(p), custom=p.id.startsWith('u');
 const choice=(k,label)=>'<label class="entry">'+label+'<select id="'+k+'">'+opts([['','Unconfirmed'],['yes','Kitchen confirmed'],['no','Cannot accommodate']],log[k])+'</select></label>';
 const caution=p.live?'Automatic extraction can miss ingredients. Check the source and confirm the full recipe and shared equipment.':p.type==='pho'?'Recipes vary. Review the entire broth and chicken seasoning and confirm the exact noodles. A familiar dish name alone cannot establish a match.':p.type==='raw'?'This request uses raw fish. Choose cooked salmon instead if raw fish is unsuitable.':'Ask for the exact preparation below. The standard sides and seasonings may differ.';
 show('<div class="over">'+esc(p.live?p.kind:types[p.cuisine])+' · '+esc(p.location||p.city)+'</div><h2 id="dt">'+esc(p.name)+'</h2><p class="muted">'+esc([p.address,p.city].filter(Boolean).join(', '))+'</p>'+hoursLine(p,true)+
 '<div class="btns">'+(p.phone?'<a class="link primary" href="tel:'+(p.live?'':'+1')+p.phone+'">'+icon('phone',16)+' '+(p.live?esc(p.phone):p.phone.replace(/(\d{3})(\d{3})(\d{4})/,'$1-$2-$3'))+'</a>':'')+(p.url?link(p.source||p.url,p.unread?'Website':'Menu'):'')+link(maps(p.coordinates?p.coordinates.join(','):[p.name,p.address,p.city].join(' ')),'Map')+'<button class="outline" id="fav"></button>'+(Sharing.validId(p.id)?'<button class="outline" id="shareOne">Share place</button>':'')+'</div>'+(checks||p.unread||p.reviewOnly?'':'<button class="outline askLocal" id="askHere">✦ Compare dishes on this menu</button>')+
 '<div id="sharedVote" data-place="'+esc(p.id)+'">'+Together.badge(p.id)+'</div>'+
 (p.unread&&p.coordinates&&Together.theirs(p.id)&&!areaSearch?'<button class="outline" id="lookupVote">Check public listing &amp; menu</button>':'')+
 reviewPanel(checks)+'<p class="muted small" style="margin-top:14px">'+esc(p.note)+'</p>'+(p.unread?(areaSearch&&!p.fromShare?'<button class="outline" id="readPlace">Check this menu</button>':''):groupDetails(p))+'<div class="warn">'+(blocked(p)?'Your notes say the kitchen cannot accommodate this request. ':!allowed(p)?'At least one request needs a different dish or more information. ':'')+caution+'</div>'+
 '<div class="box"><h3>Ask the kitchen</h3>'+script(p,checks).split('\n\n').map(s=>'<p>'+esc(s)+'</p>').join('')+'<button class="outline" id="copy">'+icon('copy',17)+'Copy call script</button></div>'+
 '<h3>Kitchen notes</h3><p class="small muted">'+(log.prior?'Older notes are preserved. Recheck for this group and menu.':'Confirm for the whole group. Recheck each visit.')+'</p><div class="two">'+choice('ingredients','Ingredients match')+choice('equipment','Prep meets your needs')+'</div>'+
 '<label class="entry">What did they say?<textarea id="notes" maxlength="1500" placeholder="Who you spoke with, changes to request…">'+esc(log.notes)+'</textarea></label>'+
 '<div class="btns"><button class="primary" id="record">Save notes</button><button class="outline" id="another">Another pick</button></div><p id="last" class="muted small">'+(log.date?'Last saved '+esc(log.date):'')+'</p>'+(custom?'<button class="text" id="remove">Remove this place</button>':''));
 if($('askHere'))$('askHere').onclick=()=>openAssistant(p);
 if($('readPlace'))$('readPlace').onclick=()=>{
   const row=areaSearch.rows.find(x=>x.id===p.id);
   modal.close();
   if(row)runCity(async signal=>{
     if(row.unread)await scanMenus(signal,row);
     signal.throwIfAborted();
     if(!modal.open)detail(catalog().find(x=>x.id===row.id));
     if(!areaSearch.paused)await scanMenus(signal);
   });
 };
 if($('lookupVote'))$('lookupVote').onclick=e=>Together.lookup(p,e.currentTarget);
 $('sharedVote').onclick=e=>{if(e.target.closest('[data-vote]')){Together.toggle(p.id,p);update()}};
 const update=()=>{$('sharedVote').innerHTML=Together.badge(p.id);$('fav').innerHTML=icon('heart',17,isSaved(p.id))+(isSaved(p.id)?'Saved':Together.enabled()&&Sharing.validId(p.id)?'Save & share':'Save');$('fav').setAttribute('aria-pressed',isSaved(p.id));$('another').disabled=!shown.some(x=>x.id!==p.id&&allowed(x)&&!blocked(x))};
 if($('shareOne'))$('shareOne').onclick=()=>sharePicks(p);
 update();$('fav').onclick=()=>{heart(p.id,p);update()};
 $('copy').onclick=async()=>{if(await copy(script(p,checks)))$('copy').textContent='Copied'};
 $('record').onclick=()=>{state.log[p.id]={scope:Party.scope(p),ingredients:$('ingredients').value,equipment:$('equipment').value,notes:$('notes').value,date:new Date().toLocaleString(),evidence:p.evidence};remember(p);persist();render();detail(p);$('last').scrollIntoView({block:'nearest'})};
 $('another').onclick=()=>$('pick').click();
 if(custom)$('remove').onclick=()=>{if($('remove').textContent!=='Confirm removal'){$('remove').textContent='Confirm removal';return}state.custom=state.custom.filter(x=>x.id!==p.id);state.saved=state.saved.filter(id=>id!==p.id);delete state.log[p.id];persist();modal.close();render()};
}
$('prefs').onclick=managePeople;
function scan(t,c){
 const results=[];
 for(const line of t.split(/\n/)){
  const s=norm(line);
  const type=/\b(pho ga|chicken pho|chicken noodle soup|pho chicken)\b/.test(s)?'pho':/\b(thighs?|momo)\b/.test(s)?'skewer':/\b(salmon|sake sashimi)\b/.test(s)?(/sashimi|nigiri|raw|maki|roll/.test(s)?'raw':c===1?'thai':'grill'):null;
  if(!s.trim())continue;
  const flags=s.match(/\b(milk|butter|buttermilk|milkfat|cream|creamy|ghee|yogurt|cheese|parmesan|whey|casein|lactose|dairy|onions?|scallions?|ginger|garlic|basil|oil|curry|sauce|soy|tare|glaze|ponzu|miso|teriyaki|mayo|sugar|vinegar|fried|smoked|spicy|stock|broth|tofu|tuna|shrimp|marinated|sesame)\b/g)||[];
  results.push({line:line.trim().slice(0,450),type:type||'other',flags:[...new Set(flags)]});
  if(results.length===30)break;
 }
 return results;
}
$('add').onclick=()=>{
 const area=$('area').value;
 show('<div class="over">Expand your list</div><h2 id="dt">Find a new place</h2><p>Search Maps, then paste menu lines here to generate an order request. Only the cuisine and city go into the Maps search.</p>'+
 '<form id="new"><div class="two"><label class="entry">Cuisine<select id="cuisine">'+opts(types.map((v,i)=>[i,v]),Math.max(0,category))+'</select></label><label class="entry">City or region<input id="city" required maxlength="100" value="'+esc(area&&!['pen','south'].includes(area)?area:'San Francisco')+'"></label></div><div id="mapsearch" class="btns"></div>'+
 '<label class="entry">Restaurant name<input id="name" required maxlength="75" placeholder="Name of restaurant"></label><label class="entry">Phone (optional)<input type="tel" id="tel" placeholder="415 555 0100"></label><label class="entry">Menu URL (optional)<input type="url" id="url" placeholder="https://…"></label>'+
 '<label class="entry">Menu text (optional)<textarea maxlength="50000" id="menu" placeholder="One dish per line, including the description"></textarea></label><p class="muted small">Each line becomes a separate option for your group, up to 30 dishes. Pick one to feature.</p><div id="matches"></div>'+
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
  $('mapsearch').innerHTML=link(maps((types[c]==='More'?'':types[c])+' restaurants in '+$('city').value),icon('search')+'Search Google Maps');
  $('request').innerHTML=opts(Object.entries(plans).map(([id,[name]])=>[id,name]),['grill','thai','raw','pho'][c]||'other');scanMenu();
 }
 configure();$('cuisine').onchange=configure;$('city').oninput=()=>{$('mapsearch').innerHTML=link(maps((types[+$('cuisine').value]==='More'?'':types[+$('cuisine').value])+' restaurants in '+$('city').value),icon('search')+'Search Google Maps')};$('menu').oninput=scanMenu;
 $('new').onsubmit=e=>{
  e.preventDefault();
  const name=$('name').value.trim(),phone=$('tel').value.replace(/\D/g,'').replace(/^1(?=\d{10}$)/,''),url=$('url').value.trim(),type=$('request').value;
  if(!name||($('tel').value&&!/^\d{10}$/.test(phone))||(url&&!/^https?:\/\//i.test(url))){$('error').textContent='Check the restaurant name, 10-digit phone number and http or https link.';return}

  const lines=scan($('menu').value,+$('cuisine').value);
  const lead=selection||lines[0];
  const p={id:'u'+Date.now(),evidence:lead?.line,i:state.custom.length+2,flags:selection?.flags||[],name,city:$('city').value,cuisine:+$('cuisine').value,phone,url,type:lead?.type||type,dish:lead?.line.slice(0,68)||plans[type][0],options:lines.filter(l=>l.line!==lead?.line).map(l=>({type:l.type,dish:l.line.slice(0,68),evidence:l.line,source:url})),note:selection?'Your menu excerpt — '+selection.line+(selection.flags.length?' · Check '+selection.flags.join(', ')+'.':'')+' Confirm that a separate preparation is possible.':'Custom request. Check whether the kitchen offers this dish and review every ingredient.'};
  state.custom.unshift(p);state.saved.push(p.id);persist();reset();detail(catalog().find(x=>x.id===p.id));
 };
};


for(const k of ['matchesOnly','hideDairy','autoOnly'])$(k).onchange=render;
async function load(){
 try{
  const res=await fetch('./catalog.json',{cache:'no-cache'});
  if(!res.ok)throw Error();
  const data=await res.json();
  if(!Array.isArray(data.places)||!data.places.length)throw Error();
  feed=data;places=data.places;
  for(const r of data.reviewSources||[]){
    if(!places.some(p=>p.id===r.id))places.push(KitchenReview.listing(r));
  }
 }catch{
  places=await (await fetch('./starters.json')).json();
 }
 for(const p of places){
  const log=state.log[p.id];
  if(isSaved(p.id)||log)remember(p);
 }
 initSharing();persist();render();Pairing.init();
}
window.addEventListener("hashchange",receiveProfile);
receiveProfile();
modal.onclose=()=>{if(!modal.open)$('inside').replaceChildren()};
initPlan();
initCity();
render();
load().catch(()=>{$('stats').textContent='Could not load menus. Please reload the page.'});
