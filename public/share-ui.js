// Send only on an explicit tap from the preview. No account or sync service.
function shareProfile(d){
 show('<div class="over">Share a copy</div><h2 id="dt">My preferences</h2>'+
   '<p>Share only your own preferences or a profile you have permission to share. This plain JSON file contains dietary information. Anyone with a copy can read it.</p>'+
   '<div class="checks"><label><input type="checkbox" id="useName"> Include nickname</label></div>'+
   '<div class="box" id="preview"></div><p class="small muted">No notes, saved places or other diners. Send privately. The recipient can review the file in Diners → Import before saving.</p>'+
   '<div class="btns"><button class="primary" id="sendFile">Share file</button><button class="outline" id="downloadFile">Download file</button></div>');
 let file;
 function preview(){
   const copy=Sharing.profile(d,$('useName').checked);
   const lines=[['Name',copy.name],['Allergies',copy.allergies],['Avoid',copy.avoid],['Food list',Object.values(copy.foods).join(' · ')],
     ['Cooked only',copy.cooked?'Yes':'No'],['Equipment',({unsure:'Ask the kitchen',avoid:'Avoid cross-contact',shared:'Cleaned equipment is OK'})[copy.contact]],
     ['Excluded requests',copy.exclude.map(k=>plans[k]?.[0]||k).join(', ')]];
   $('preview').innerHTML=lines.map(([k,v])=>'<p><b>'+k+'</b><br>'+esc(v||'None listed')+'</p>').join('');
   file=new File([JSON.stringify(copy,null,2)],'diner-profile.json',{type:'application/json'});
   $('sendFile').hidden=!navigator.canShare?.({files:[file]});
   $('downloadFile').disabled=$('sendFile').disabled=file.size>50000;
   $('feedback').textContent=file.size>50000?'Too large for import. Keep the profile under 50 KB.':'';
 }
 $('useName').onchange=preview;preview();
 $('downloadFile').onclick=()=>{
   const a=document.createElement('a');
   a.href=URL.createObjectURL(file);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
 };
 $('sendFile').onclick=async()=>{
   try{await navigator.share({files:[file],title:'Table for Two preferences'})}
   catch(e){if(e.name!=='AbortError'&&$('sendFile'))$('feedback').textContent='Could not share here. Download the file and send it privately.'}
 };
}
function sharePicks(single){
 const choices=new Map();
 const pool=single?[single]:[...Object.values(state.archive||{}),...places].filter(p=>isSaved(p.id)).concat(shown);
 for(const p of pool)if(Sharing.validId(p.id))choices.set(p.id,p);
 const list=[...choices.values()].sort((a,b)=>Number(isSaved(b.id))-Number(isSaved(a.id)));
 show('<div class="over">Table for Two</div><h2 id="dt">Share places</h2>'+
   '<p>Pick up to 12 places. Anyone with the link can see these choices. Your diners, filters, notes and menu checks stay private.</p>'+
   '<p class="small muted">The link contains public restaurant IDs and, for live results, restaurant coordinates. Each person checks the menus with their own diners.</p>'+
   '<div class="checks selection" id="selection">'+list.map((p,i)=>'<label><input type="checkbox" value="'+i+'" '+(single?'checked':'')+'><span>'+esc(p.name)+'<br><small>'+esc(p.address||p.city)+(isSaved(p.id)?' · Saved':'')+'</small></span></label>').join('')+'</div>'+
   (list.length?'':'<p>No public places in this view. Save a restaurant or explore more places.</p>')+
   '<p class="small muted">Manually added places stay on this device.</p><div class="btns"><button class="primary" id="sendPicks">Share link</button><button class="outline" id="copyPicks">Copy link</button></div>'+
   '<button class="text" id="profileInstead">Share my preferences</button>');
 let url;
 function prepare(){
   const picked=Array.from($('selection').querySelectorAll(':checked'),n=>list[n.value]);
   const invalid=!picked.length||picked.length>12;
   $('sendPicks').hidden=!navigator.share;
   $('sendPicks').disabled=$('copyPicks').disabled=invalid;
   $('feedback').textContent=picked.length>12?'Choose 12 places or fewer.':picked.length+' selected';
   url=invalid?'':location.origin+location.pathname+'#picks='+Sharing.encode(picked);
 }
 $('selection').onchange=prepare;prepare();
 $('profileInstead').onclick=managePeople;
 $('copyPicks').onclick=async()=>{if(await copy(url)&&$('copyPicks'))$('feedback').textContent='Link copied. Send it privately.'};
 $('sendPicks').onclick=async()=>{
   try{await navigator.share({title:'Table for Two',text:'Which place would you like? Check the menus with your diners.',url})}
   catch(e){if(e.name!=='AbortError'&&$('sendPicks'))$('feedback').textContent='Could not share. Try Copy link.'}
 };
}
let incoming=[],sharedTask;
function receivePicks(){
 sharedTask?.abort();incoming=[];
 $('lookupShared').disabled=false;$('shareStatus').textContent='';
 const raw=location.hash;
 $('sharedPanel').hidden=!raw.startsWith('#picks=');
 if($('sharedPanel').hidden)return;
 try{incoming=Sharing.parse(raw.slice(7)).map(ref=>({...ref,place:places.find(p=>p.id===ref.id)}))}
 catch{$('sharedItems').textContent='This link is incomplete or invalid. Ask for another copy.';$('lookupShared').hidden=true;return}
 renderShared();
}
function renderShared(){
 if(!incoming.length)return;
 $('sharedItems').innerHTML=incoming.map(({place,lat},i)=>{
   if(!place)return '<p class="muted">Place '+(i+1)+(lat==null?' · No longer in this catalog.':' · Needs a public map lookup.')+'</p>';
   const p={...place,group:place.unread?{diners:[],items:[]}:Party.compare(place,activeDiners())};
   const status=blocked(p)?'Cannot accommodate':place.unread?'Menu unavailable · Call directly':!p.group.diners.length?'Choose diners to compare':
     p.group.conflicts?'Conflict for a diner':!allowed(p)?'Kitchen review needed':'Menu lead only · Verify with kitchen';
   return '<button class="reviewRow" data-incoming="'+i+'"><strong>'+esc(p.name)+'</strong><span>'+esc(p.address||p.city)+'</span><small>'+status+'</small></button>';
 }).join('');
 $('lookupShared').hidden=!incoming.some(r=>(!r.place||r.place.unread)&&r.lat!=null);
}
async function lookupShared(){
 const controller=new AbortController(),signal=controller.signal;
 sharedTask=controller;$('lookupShared').disabled=true;
 try{
   for(const entry of incoming){
     if(entry.place&&!entry.place.unread||entry.lat==null)continue;
     $('shareStatus').textContent='Checking public map and menu listings…';
     try{
       const rows=await Live.nearby({lat:entry.lat,lng:entry.lng,name:'Shared place',label:'Shared place'},2,signal);
       const p=rows.find(p=>p.id===entry.id);
       if(!p)continue;
       signal.throwIfAborted();
       entry.place=p;renderShared();
       const [lead,...options]=await Live.check(p,signal);
       signal.throwIfAborted();
       Object.assign(p,lead,{options,unread:false,reviewOnly:[lead,...options].every(x=>x.uncertain),
         note:'Shared place. Check this location, the entire recipe and shared equipment.'});
       entry.place=p;renderShared();
     }catch(e){if(signal.aborted)return;if(e.retryAfter)break}
   }
   $('shareStatus').textContent=incoming.some(r=>(!r.place||r.place.unread)&&r.lat!=null)?'Some places or menus were unavailable. Retry later.':'Lookup complete. Confirm with each kitchen.';
 }finally{if(sharedTask===controller){$('lookupShared').disabled=false;renderShared()}}
}
function initSharing(){
 $('share').onclick=()=>sharePicks();
 $('lookupShared').onclick=lookupShared;
 $('sharedItems').onclick=e=>{
   const row=e.target.closest('[data-incoming]');if(!row)return;
   const p=incoming[row.dataset.incoming].place;
   detail({...p,fromShare:true,group:p.unread?{diners:[],items:[]}:Party.compare(p,activeDiners())});
 };
 $('dismissShared').onclick=()=>{
   history.replaceState(null,'',location.pathname+location.search);receivePicks();
 };
 window.addEventListener('hashchange',receivePicks);
 receivePicks();
}
