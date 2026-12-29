// Send only on an explicit tap from the preview. Sync requires explicit consent on both devices.
function shareProfile(d,includeName=false){
 const syncAllowed=Pairing.canSend(d.id);
 const mine=pins()['My place'];
 const start=mine&&ProfileLink.startPoint(mine);
 show('<div class="over">Share a copy</div><h2 id="dt">My preferences</h2>'+
   '<p>Share only with permission. The link and QR need a separate unlock code. You choose who receives each.</p>'+
   '<div class="checks"><label><input type="checkbox" id="useName"> Include nickname</label></div>'+
   '<div class="pinShare">'+
   (start?'<div class="checks"><label><input id="includePin" type="checkbox" autocomplete="off"> Include my starting point</label></div>':'<strong>Meet halfway</strong>')+
   '<p class="small">'+(start?'My place · '+start.lat.toFixed(3)+', '+start.lng.toFixed(3)+'. Anyone with the link and code can see and save this approximate location. It could reveal your home.':'Set My place to optionally share a starting point.')+' Choose a public landmark for privacy.</p>'+
   '<button class="text" id="shareSetPlace">'+(start?'Change my place':'Set my place')+'</button></div>'+
   (syncAllowed?'<div class="pinShare"><div class="checks"><label><input id="keepSync" type="checkbox" autocomplete="off"> Keep in sync</label></div>'+
    '<p id="syncScope" class="small"></p><p class="small">One phone can accept within 24 hours. Updates are encrypted on this device. The other phone checks every minute while open. Stop any time in Diners. Copies already saved may remain. Reconnect after 60 days of sender inactivity.</p></div>':
    '<p class="small muted">One-time copy. Manage existing connections in Diners.</p>')+
   '<p class="small muted">One diner only. No kitchen notes, favorites or other diners. After pairing, you can both opt into shared restaurant picks in Saved.</p><div class="box" id="preview"></div>'+
   '<button class="primary" id="makeProfile">Create private link &amp; QR</button>'+
   '<details><summary>Share an unencrypted file instead</summary><p class="small muted">The file excludes your starting point. Anyone with the JSON file can read your preferences. Send privately and use Diners → Import.</p>'+
   '<div class="btns"><button class="primary" id="sendFile">Share file</button><button class="outline" id="downloadFile">Download file</button></div></details>');
 let file,snapshot;
 const follow=syncAllowed&&$('keepSync');
 if(follow)follow.checked=false;
 const include=$('includePin'),setPlace=$('shareSetPlace');
 $('useName').checked=includeName;
 if(include)include.checked=false;
 setPlace.onclick=()=>{
   const useName=$('useName').checked;
   setMyPlace(()=>shareProfile(d,useName));
 };
 function preview(){
   if(follow){
     $('syncScope').textContent=include?.checked?'When enabled, send food changes and every new saved My place pin, rounded to three decimals. No live GPS.':'When enabled, send changes to this diner’s food preferences only. Location stays off.';
     $('makeProfile').textContent=follow.checked?'Create pairing link & QR':'Create private link & QR';
   }
   const copy=snapshot=Sharing.profile(d,$('useName').checked);
   const lines=[['Name',copy.name],['Allergies',copy.allergies],['Avoid',copy.avoid],['Food list',Object.values(copy.foods).join(' · ')],
     ['Cooked only',copy.cooked?'Yes':'No'],['Equipment',({unsure:'Ask the kitchen',avoid:'Avoid cross-contact',shared:'Cleaned equipment is OK'})[copy.contact]],
     ['Excluded requests',copy.exclude.map(k=>plans[k]?.[0]||k).join(', ')]];
   if(include?.checked)lines.unshift(['Starting point for link and QR',start.lat.toFixed(3)+', '+start.lng.toFixed(3)]);
   $('preview').innerHTML=lines.map(([k,v])=>'<p><b>'+k+'</b><br>'+esc(v||'None listed')+'</p>').join('');
   file=new File([JSON.stringify(copy,null,2)],'diner-profile.json',{type:'application/json'});
   $('sendFile').hidden=!navigator.canShare?.({files:[file]});
   $('downloadFile').disabled=$('sendFile').disabled=file.size>50000;
   $('feedback').textContent=file.size>50000?'Too large for import. Keep the profile under 50 KB.':'';
 }
 if(follow)follow.onchange=preview;
 if(include)include.onchange=preview;
 $('useName').onchange=preview;preview();
 const create=$('makeProfile');
 create.onclick=async()=>{
   const point=include?.checked?start:undefined;
   const pairing=!!follow?.checked;
   if(follow)follow.disabled=true;
   create.disabled=setPlace.disabled=$('useName').disabled=true;
   if(include)include.disabled=true;
   create.textContent='Encrypting on this device…';
   try{
     if(point){
       const current=pins()['My place'];
       if(!current||mine.lat!==current.lat||mine.lng!==current.lng){
         shareProfile(d,$('useName').checked);
         $('feedback').textContent='Your starting point changed. Review it before sharing.';
         return;
       }
     }
     const visible=()=>modal.open&&create.isConnected;
     const result=pairing?await Pairing.offer(d,snapshot,point,visible):await ProfileLink.seal(snapshot,point);
     if(visible())showPrivateLink(result,!!point,pairing);
   }catch(e){
     if(!create.isConnected)return;
     create.disabled=setPlace.disabled=$('useName').disabled=false;
     if(include)include.disabled=false;
     if(follow)follow.disabled=false;
     preview();
     $('feedback').textContent=e instanceof RangeError?'This profile is too large for a link. No fields were dropped.':pairing?'Could not create the pairing. Check your connection and browser storage, or uncheck Keep in sync to share a one-time copy.':'Private sharing needs a current browser on HTTPS. No link was created.';
   }
 };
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

function showPrivateLink({token,code},withPoint,pairing){
 const url=location.origin+location.pathname+'#profile='+token;
 show('<div class="over">Encrypted on this device</div><h2 id="dt">Share preferences</h2>'+
   '<p id="sharedScope" class="small">'+(withPoint?'Includes preferences and one approximate starting point.':'Preferences only. No location included.')+'</p>'+
   (pairing?'<p class="pinShare">Pair one phone within 24 hours. Anyone with the link and code can accept first. Only give them to the intended recipient. Manage sharing in Diners.</p>':'')+
   '<h3>1. Send the link or show the QR</h3>'+
   '<div class="btns"><button class="primary" id="sendLink">Share link</button><button class="outline" id="copyLink">Copy link</button><button class="outline" id="showQR">Show QR</button></div>'+
   '<div id="qrArea" hidden><canvas id="qr" role="img" aria-label="Encrypted profile link"></canvas><p class="small muted">Scan with the other phone’s camera. The code to unlock it is separate.</p></div>'+
   '<h3>2. Give the code separately</h3><p>Tell them in person or use a different private channel. Anyone with both can read this copy.</p>'+
   '<div class="btns"><button class="outline" id="showCode">Reveal code</button><button class="outline" id="copyCode">Copy code</button></div>'+
   '<output id="unlockCode" hidden></output>'+
   '<p class="small muted">Keep this open until they have both. Closing discards the code here. The original snapshot stays readable with the code. Only an accepted pairing gets future changes.</p>'+
   '<button class="text" id="finishShare">Done</button>');
 const qr=$('qr'),area=$('qrArea'),secret=$('unlockCode'),status=$('feedback');
 const toggle=$('showQR'),reveal=$('showCode');
 function hideCode(){secret.hidden=true;secret.textContent='';reveal.textContent='Reveal code'}
 function hideQR(){area.hidden=true;toggle.textContent='Show QR'}
 const send=$('sendLink');
 send.hidden=!navigator.share;
 send.onclick=async()=>{
   try{await navigator.share({title:'Table for Two',url})}
   catch(e){if(e.name!=='AbortError')status.textContent='Use Copy link to send it privately.'}
 };
 async function put(value,success){
   try{await navigator.clipboard.writeText(value);status.textContent=success}
   catch{status.textContent='Clipboard unavailable. Choose Share link or reveal the code in person.'}
 }
 $('copyLink').onclick=()=>put(url,'Encrypted link copied. Send it before copying the code.');
 $('copyCode').onclick=()=>put(code,'Code copied. Use a separate channel.');
 reveal.onclick=()=>{
   if(!secret.hidden)return hideCode();
   hideQR();secret.textContent=code;secret.hidden=false;reveal.textContent='Hide code';
 };
 toggle.onclick=async()=>{
   if(!area.hidden)return hideQR();
   hideCode();toggle.disabled=true;status.textContent='';
   try{
     if(url.length>2300)throw RangeError();
     const {qrcode}=await import('./qrcode.mjs');
     if(!qr.isConnected||!modal.open)return;
     const symbol=qrcode(0,'M');
     symbol.addData(url,'Byte');symbol.make();
     const n=symbol.getModuleCount(),scale=8;
     qr.width=qr.height=(n+8)*scale;
     const c=qr.getContext('2d');
     c.fillStyle='white';c.fillRect(0,0,qr.width,qr.height);c.fillStyle='black';
     for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(symbol.isDark(y,x))c.fillRect((x+4)*scale,(y+4)*scale,scale,scale);
     hideCode();area.hidden=false;toggle.textContent='Hide QR';
     toggle.scrollIntoView({block:'nearest'});
   }catch{status.textContent='QR unavailable for this link. Send the encrypted link instead.'}
   finally{toggle.disabled=false}
 };
 $('finishShare').onclick=()=>modal.close();
}

// Read and remove the encrypted fragment before fetching the catalog.
// A failed unlock, closing the dialog, or previewing never writes a profile.
function receiveProfile(){
 if(!location.hash.startsWith('#profile='))return;
 const token=location.hash.slice(9);
 history.replaceState(null,'',location.pathname+location.search);
 try{ProfileLink.unpack(token)}
 catch{
   show('<h2 id="dt">Incomplete profile link</h2><p>Ask the sender for the full link or scan again. Nothing was saved.</p>');return;
 }
 show('<div class="over">Private share</div><h2 id="dt">Unlock preferences</h2>'+
   '<p>Get the separate code from the sender. You can review the profile before saving it to this browser.</p>'+
   '<label class="entry">Unlock code<input type="password" id="keyInput" maxlength="36" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX"></label>'+
   '<div class="checks"><label><input id="revealInput" type="checkbox"> Show code</label></div>'+
   '<div class="btns"><button class="primary" id="unlock">Unlock &amp; review</button><button class="outline" id="cancelUnlock">Cancel</button></div>');
 const input=$('keyInput'),button=$('unlock'),status=$('feedback');
 $('cancelUnlock').onclick=()=>modal.close();
 $('revealInput').onchange=e=>{input.type=e.target.checked?'text':'password'};
 input.onkeydown=e=>{if(e.key==='Enter')button.click()};
 button.onclick=async()=>{
   button.disabled=true;status.textContent='Unlocking on this device…';
   try{
     const copy=await ProfileLink.open(token,input.value);
     if(!button.isConnected||!modal.open)return;
     input.value='';
     const {start,sync,...profile}=copy;
     editDiner(-1,Party.profile(profile,crypto.randomUUID()),start,sync);
   }catch{
     status.textContent='Could not unlock. Check the code and link with the sender. Nothing was saved.';
     button.disabled=false;
   }
 };
}
