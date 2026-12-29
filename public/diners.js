function activeDiners(){return state.people.filter(p=>p.active)}
function shortName(p){return esc(p.name)}
function profileBar(){
 const n=activeDiners().length;
 $('prefs').innerHTML=icon('sliders')+'Diners'+(state.people.length?'<span class="count">'+n+'</span>':'');
 $('prefs').setAttribute('aria-label','Diners'+(state.people.length?' · '+n+' selected':''));
 $('matchesOnly').disabled=!activeDiners().length;
 if(!activeDiners().length)$('matchesOnly').checked=false;
}
function managePeople(){
 const data=pins(),mine=data['My place'],theirs=data['Their place'];
 const points='<div class="pinShare"><strong>Meet halfway</strong>'+
   '<p class="small">'+(mine?'My place saved':'Set your own starting point')+(theirs?' · Their place saved':' · A friend can send theirs with their preferences.')+'</p>'+
   '<div class="btns"><button class="outline" id="setMyPlace">'+(mine?'Change my place':'Set my place')+'</button>'+
   '<button class="outline" id="setTheirPlace">'+(theirs?'Change their place':'Set their place')+'</button>'+
   (mine&&theirs?'<button id="planHalfway" class="primary">Plan halfway</button>':'')+'</div>'+
   (theirs?'<button id="removeTheirPin" class="text">Forget their place</button>':'')+'</div>';
 const list=state.people.map((d,i)=>'<div class="personRow"><label><input type="checkbox" data-member="'+i+'" '+(d.active?'checked':'')+'> '+shortName(d)+'</label><button class="outline" data-profile="'+i+'" aria-label="Share preferences for '+shortName(d)+'">Share</button><button class="outline" data-edit="'+i+'" aria-label="Edit '+shortName(d)+'">Edit</button></div>').join('');
 show('<div class="over">Group dining</div><h2 id="dt">Who’s eating?</h2><p class="muted">Check the diners joining this meal. Each person can have a different dish.</p><div id="members">'+list+'</div><div class="btns"><button id="createPerson" class="primary">Add a diner</button><button id="done" class="outline">Done</button></div>'+Pairing.controls()+points+'<label class="entry">Import a shared profile or food list<input id="import" type="file" accept=".json,application/json"></label><div id="result" role="status"></div><p class="muted small">Use nicknames and ask before recording someone’s restrictions. Profiles are stored here. Sharing and encrypted sync are optional. Anyone with access to this browser profile can read it.</p>');
 Pairing.bind();
 $('setMyPlace').onclick=()=>setMyPlace(managePeople);
 $('setTheirPlace').onclick=()=>setMyPlace(managePeople,'Their place');
 if(mine&&theirs)$('planHalfway').onclick=()=>Together.both()?DateNight.edit():editPlan(trip,'both');
 if(theirs)$('removeTheirPin').onclick=()=>{
   try{
     forgetPin('Their place',theirs);
     managePeople();
   }catch{$('feedback').textContent='Could not remove this pin. Reopen Diners and check browser storage.'}
 };
 $('done').onclick=()=>modal.close();
 $('members').onchange=e=>{state.people[+e.target.dataset.member].active=e.target.checked;persist();render()};
 $('members').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-profile'))shareProfile(state.people[+b.dataset.profile]);else editDiner(+b.dataset.edit)};
 $('createPerson').onclick=()=>editDiner();
 $('import').onchange=async()=>{
  const file=$('import').files[0];if(!file)return;
  try{
   if(file.size>50000)throw Error();
   const obj=JSON.parse(await file.text());
   if(!obj.foods&&!obj.name)throw Error();
   editDiner(-1,Party.profile(obj,crypto.randomUUID()));
  }catch{$('result').textContent='Choose a diner or food list JSON file under 50 KB.'}
 };
}
function editDiner(index=-1,initial,sharedPoint,sync){
 const canPair=sync&&Pairing.available(sync.id);
 const reader=canPair&&Pairing.reader(sync);
 const choices=state.people.filter(p=>p.id!==Pairing.load('send')?.diner);
 const syncReview=!sync?'':canPair?'<div class="pinShare"><div class="checks"><label><input id="acceptSync" type="checkbox" autocomplete="off"> Keep in sync</label></div>'+
   '<p class="small">Trust this sender before accepting. Their latest preferences will replace these fields now and on future changes. Check the saved profile after connecting. Your local nickname stays yours.'+
   (sharedPoint?' The sender includes their rounded pin in encrypted updates. Check the box below to save it here.':'')+' Disconnect in Diners.</p>'+
   '<label class="entry" id="syncTargetRow" hidden>Save updates to<select id="syncTarget">'+opts([["","A new diner"],...choices.map(p=>[p.id,"Replace preferences for "+p.name])],"")+'</select></label></div>':
   '<p class="small muted">A connection already exists. You can still save a one-time copy.</p>';
 const previousPoint=sharedPoint&&pins()['Their place'];
 const pointReview=sharedPoint?'<div class="pinShare"><strong>Shared starting point</strong>'+
   '<p class="small">'+sharedPoint.lat.toFixed(3)+', '+sharedPoint.lng.toFixed(3)+' · Approximate, fixed location. Your own pin stays unchanged.</p>'+
   '<div class="checks"><label><input type="checkbox" autocomplete="off" id="acceptPin">'+
   (previousPoint?'Replace the saved “Their place”':'Save as “Their place”')+' when I save this diner</label></div>'+
   '<p class="small muted">Leave unchecked to save preferences only. You can forget this pin in Diners.</p>'+
   (state.people.length?'<button class="text" type="button" id="pinOnly">'+(previousPoint?'Replace Their place only':'Save their pin only')+'</button>':'')+
   '<div role="status" id="pinError"></div></div>':'';
 const old=state.people[index];
 const d=old||initial||Party.profile({name:' '},crypto.randomUUID());
 const avoid=Party.split(d.avoid);
 const shortcuts=['Dairy','Eggs','Fish','Shellfish','Peanuts','Tree nuts','Soy','Sesame','Gluten','Wheat','Vegetarian','Vegan'];
 const selected=x=>avoid.some(t=>t.toLowerCase()===x.toLowerCase());
 const buttons=shortcuts.map(t=>'<button type="button" class="chip" aria-pressed="'+selected(t)+'">'+t+'</button>').join('');
 const list=Object.values(d.foods).join(' · ');
 show('<div class="over">Diner profile</div><h2 id="dt">'+(old?'Edit diner':initial?'Review shared diner':'Add a diner')+'</h2>'+(initial?'<p class="small muted">Check the sender and every restriction before saving. A one-time copy creates a new diner.</p>':'')+'<form id="dinerForm">'+syncReview+pointReview+
 '<label class="entry">Name or nickname<input required maxlength="40" id="personName" placeholder="e.g. Sam" value="'+esc(d.name.trim())+'"></label>'+
 '<label class="entry">Food allergies<input id="allergies" placeholder="e.g. peanuts, milk" value="'+esc(d.allergies)+'"></label><div class="small muted">Separate terms with commas. Allergy requests always include cross-contact questions.</div>'+
 '<h3>Foods to avoid</h3><div id="shortcuts">'+buttons+'</div>'+
 '<label class="entry">Other foods to avoid<input id="otherAvoid" placeholder="e.g. garlic, onion" value="'+esc(avoid.filter(t=>!shortcuts.some(k=>k.toLowerCase()===t.toLowerCase())).join(', '))+'"></label>'+
 '<label class="entry">Shared equipment<select id="contact">'+opts([['unsure','Ask the kitchen'],['avoid','Avoid cross-contact'],['shared','Cleaned equipment is OK']],d.contact)+'</select></label>'+
 '<div class="checks"><label><input type="checkbox" id="cooked" '+(d.cooked?'checked':'')+'> Cooked dishes only</label></div>'+
 '<details '+(list?'open':'')+'><summary>Only eat specific foods</summary><label class="entry">Food list (optional)<textarea id="only" placeholder="One food per line or separated by commas">'+esc(list)+'</textarea></label><p class="small muted">This limits the suggested requests. Always check every component of the meal.</p></details>'+
 '<details class="checks"><summary>Request types</summary>'+Object.entries(plans).map(([id,[n]])=>'<label><input class="inc" value="'+id+'" type="checkbox" '+(d.exclude.includes(id)?'':'checked')+'>'+n+'</label>').join('')+'</details>'+
 '<p id="editError" role="status"></p><div class="btns"><button type="button" class="outline" id="cancelDiner">Cancel</button><button class="primary">Save diner</button></div></form>'+
 (old?'<div class="row"><button class="text" id="exportDiner">Download profile</button><button id="deleteDiner" class="text">Delete diner</button></div>':''));
 $('shortcuts').onclick=e=>{if(e.target.tagName==='BUTTON')e.target.setAttribute('aria-pressed',e.target.getAttribute('aria-pressed')!=='true')};
 function saveSharedPoint(){
   try{writePin('Their place',sharedPoint,previousPoint);return true}
   catch{
     $('pinError').textContent='Could not save the pin. Reopen the link to check the current location or uncheck the box to save just the diner.';
     $('pinError').scrollIntoView({block:'center'});
     return false;
   }
 }
 if(sharedPoint){
   $('acceptPin').checked=false;
   if(state.people.length)$('pinOnly').onclick=()=>{if(saveSharedPoint())managePeople()};
 }
 const form=$('dinerForm'),submit=form.querySelector('button.primary');
 const follow=canPair&&$('acceptSync');
 function reviewMode(){
   const live=!!follow?.checked;
   if(follow){
     $('syncTargetRow').hidden=!live||!choices.length;
     const selected=live&&choices.find(p=>p.id===$('syncTarget').value);
     $('personName').disabled=!!selected;
     if(selected)$('personName').value=selected.name;
     if(sharedPoint&&state.people.length)$('pinOnly').hidden=live;
     submit.textContent=live?'Save & connect':'Save diner';
   }
   for(const field of form.querySelectorAll('#allergies,#shortcuts button,#otherAvoid,#contact,#cooked,#only,.inc'))field.disabled=live;
 }
 if(follow){
   follow.checked=false;
   follow.onchange=reviewMode;$('syncTarget').onchange=reviewMode;
 }
 $('cancelDiner').onclick=managePeople;
 form.onsubmit=async e=>{
  e.preventDefault();
  const live=!!follow?.checked;
  const target=live&&choices.find(p=>p.id===$('syncTarget').value);
  const name=target?target.name:$('personName').value.trim();
  if(!name||state.people.some((x,i)=>index!==i&&x.id!==target?.id&&Party.normalize(x.name)===Party.normalize(name))){
   $('editError').textContent='Choose a distinct nickname.';return;
  }
  const only=$('only').value.trim();
  const foods=only===list?d.foods:only?{Foods:Party.split(only).join(' · ')}:{};
  const avoid=[...document.querySelectorAll('#shortcuts [aria-pressed=true]')].map(x=>x.textContent).concat($('otherAvoid').value).join(', ');
  let person=Party.profile({name,allergies:$('allergies').value,avoid,foods,
    contact:$('contact').value,cooked:$('cooked').checked,active:old?old.active:true,
    exclude:[...document.querySelectorAll('.inc:not(:checked)')].map(el=>el.value)},d.id);
  if(live){
    const status=$('editError');
    const accept=!!sharedPoint&&$('acceptPin').checked;
    status.textContent='Connecting securely…';
    const fields=[...form.querySelectorAll('input,select,button,textarea')].filter(n=>!n.disabled);
    for(const field of fields)field.disabled=true;
    const visible=()=>modal.open&&form.isConnected;
    try{
      if(target){person.id=target.id;person.version=target.version+1;person.active=target.active}
      await Pairing.subscribe(sync,reader,person,accept,previousPoint,visible);
    }catch(err){
      for(const field of fields)field.disabled=false;
      status.textContent=[403,404,410].includes(err.status)?'This pairing was already claimed, stopped or expired. Ask for a new invitation.':'Could not connect. Check your network and storage, then retry.';
      return;
    }
  }else if(sharedPoint&&$('acceptPin').checked&&!saveSharedPoint())return;
  if(old){person.version=old.version+1;state.people[index]=person}
  else if(!live)state.people.push(person);
  persist();render();managePeople();
  if(old&&Pairing.load('send')?.diner===person.id)Pairing.kick('send');
 };
 if(!old)return;
 if(Pairing.follows(d.id)){
   for(const field of form.querySelectorAll('input,select,button,textarea'))field.disabled=true;
   $('cancelDiner').disabled=false;$('cancelDiner').textContent='Done';
   submit.hidden=$('deleteDiner').hidden=true;
   $('editError').textContent='Kept in sync by the sender. Disconnect in Diners to edit or delete locally.';
   form.onsubmit=e=>e.preventDefault();
 }
 $('exportDiner').onclick=()=>{
  const {id,version,active,...portable}=d;
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(portable,null,2)],{type:'application/json'}));
  a.download='diner-profile.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
 };
 $('deleteDiner').onclick=()=>{
  if($('deleteDiner').textContent!=='Confirm deletion'){$('deleteDiner').textContent='Confirm deletion';return}
  if(Pairing.load('send')?.diner===d.id)Pairing.stop('send');
  state.people.splice(index,1);persist();render();managePeople();
 };
}
function groupCard(p){
 const g=p.group;
 if(p.live&&p.uncertain&&!g.diners.length)return '<p>'+esc(p.dish)+'</p><p class="small findings">Limited description · Check the menu</p>';
 if(!g.diners.length)return '<p>Ask for '+esc(p.dish)+'</p><p class="small findings">'+g.items.length+' menu '+(g.items.length===1?'lead':'leads')+' · Verify ingredients</p>';
 const rows=g.diners.slice(0,3).map(({person,best})=>
  '<div class="pair lvl'+best.level+'"><b>'+shortName(person)+'</b><span>'+esc(best.level===2?'Conflict · '+best.conflict.join(', '):best.level===1?'Check · '+best.questions.join(', '):best.item.dish)+'</span></div>').join('');
 return rows+(g.diners.length>3?'<p class="muted small">+'+(g.diners.length-3)+' more diners</p>':'');
}
function groupDetails(p){
 const group=p.group;
 const info=group.diners.map(({person,choices,best})=>{
   const row=({item,level,conflict,questions,hits})=>'<div class="option lvl'+level+'"><b>'+esc(item.dish)+'</b><div class="small">'+esc(level===2?'Conflict · '+conflict.join(', '):level===1?'Check · '+questions.join(', '):'No listed conflict detected. Verify the full recipe.')+'</div>'+
    (hits.length?'<small>Food list terms · '+esc(hits.join(', '))+'</small>':'')+'<p class="small muted">'+esc(item.evidence||'No description available')+'</p></div>';
   return '<section class="box"><div class="over">'+esc(person.name)+'</div>'+row(best)+
     (choices.length>1?'<details><summary>Other dishes ('+(choices.length-1)+')</summary>'+choices.slice(1).map(row).join('')+'</details>':'')+
     (person.allergies||person.contact==='avoid'?'<p class="small">Check separate utensils, equipment and cooking oil.</p>':'')+'</section>';
 }).join('');
 const sources=item=>{
   if(!item.references)return '';
   const status={match:'AI cross-checked · Confirm with the kitchen',conflict:'Descriptions differ · Review only',
     partial:'Partial evidence',pending:'Matching text · Awaiting on-device AI',review:'AI could not confirm agreement'};
   return '<details class="sourceNotes"><summary>'+esc(status[item.agreement]||'Source details')+'</summary>'+
     item.references.map(r=>'<p class="small"><a target="_blank" rel="noopener noreferrer" href="'+esc(r.url)+'">'+
       esc(new URL(r.url).hostname)+' · '+esc(r.label)+'</a><br>'+esc(r.text)+'</p>').join('')+'</details>';
 };
 const menu=group.items.map(item=>'<div class="option"><b>'+esc(item.dish)+'</b><p>'+esc(item.evidence||'No description')+'</p><span class="muted small">'+esc([item.sourceLabel,item.uncertain?'Review only':'',item.checked||'User entry'].filter(Boolean).join(' · '))+'</span> '+(item.source?'<a class="small" target="_blank" rel="noopener noreferrer" href="'+esc(item.source)+'">Source</a>':'')+sources(item)+'</div>').join('');
 return (info?(p.reviewOnly?'<h3>Questions by diner</h3>':'<h3>Dish ideas by diner</h3>')+info:'')+'<details '+(!info||p.reviewOnly||group.items.some(x=>x.references)?'open':'')+'><summary>Menu evidence ('+group.items.length+')</summary>'+menu+'</details>'+
 '<p class="small muted">Short excerpts can omit ingredients or include nearby items. Check every recipe and shared surface with the kitchen.</p>';
}
