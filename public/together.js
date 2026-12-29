// The saved list belongs to this browser. The separate shared list has one
// explicit destination, even if the browser has two profile connections.
const Together=(()=>{
 const storageKey='table-for-two.picks.v1';
 let model=read(),view='mine',busy=false,again=false,issue='',request;
 const verified=new Map();
 function read(){
   try{
     const p=JSON.parse(localStorage.getItem(storageKey));
     if(p?.pairId&&['send','receive'].includes(p.role)){
       PickList.validate(p.mine);PickList.validate(p.other);return p;
     }
   }catch{}
   return null;
 }
 function commit(next){
   if(next)localStorage.setItem(storageKey,JSON.stringify(next));
   else localStorage.removeItem(storageKey);
   model=next;
 }
 function connection(role){
   const pair=Pairing.load(role);
   return pair&&!pair.stop&&(role==='receive'||pair.paired)?pair:null;
 }
 function enabled(){return model&&!model.stopping&&connection(model.role)?.id===model.pairId}
 function clear(id){
   if(model?.pairId!==id)return;
   commit(null);issue='';view='mine';verified.clear();render();
 }
 const contains=(list,id)=>list.some(x=>x.id===id);
 function mine(id){return enabled()&&contains(model.mine,id)}
 function theirs(id){return enabled()&&contains(model.other,id)}
 function matches(id){
   if(!enabled()||view==='mine')return isSaved(id);
   return theirs(id)&&(view==='other'||mine(id));
 }
 function change(list,stopping=false){
   commit({...model,mine:list,stopping,dirty:true,change:crypto.randomUUID()});
   issue='';sync();
 }
 function choose(p,share){
   if(!enabled()||!Sharing.validId(p.id)||!!mine(p.id)===share)return;
   if(share&&model.mine.length>=PickList.limit){
     issue='100 shared picks reached. This save stays private.';panel();return;
   }
   try{change(share?[...model.mine,PickList.entry(p)]:model.mine.filter(x=>x.id!==p.id))}
   catch{issue='Could not update shared picks. Check browser storage.'}
 }
 function start(role){
   const pair=connection(role);
   if(!pair||model)return;
   try{
     // Existing saved places are never opt-in by implication.
     commit({role,pairId:pair.id,rev:0,seen:0,mine:[],other:[],dirty:false});
     issue='';render();sync();
   }catch{$('pickStatus').textContent='Cannot save settings. Check browser storage.'}
 }
 function sync(){
   if(!model||!request)return;
   if(busy){again=true;return}
   busy=true;
   exchange().catch(()=>{
     issue=model?.stopping?'Removal pending. Reopen online to finish.':'Offline or unavailable. Showing saved picks. Will retry.';
   }).finally(()=>{
     busy=false;panel();
     if(again){again=false;queueMicrotask(sync)}
   });
 }
 async function exchange(retry=true){
   const now=model;
   if(!now)return;
   const pair=connection(now.role);
   if(!pair||pair.id!==now.pairId)return;
   const payload={rev:now.rev,seen:now.seen};
   if(now.dirty)payload.box=await SyncBox.sealPicks(pair,++payload.rev,now.mine,now.role);
   if(now!==model||connection(now.role)?.id!==now.pairId)return;
   let reply;
   try{reply=await request(pair,'picks',payload)}
   catch(error){
     if(error.status===409&&retry)return exchange(false);
     if([404,410].includes(error.status)){clear(now.pairId);Pairing.kick(now.role);return}
     throw error;
   }
   if(model?.pairId!==now.pairId||connection(now.role)?.id!==now.pairId)return;
   if(reply.rev<now.rev||!Number.isSafeInteger(reply.rev))throw Error();
   if(reply.conflict){
     // A write may have completed offline before we saw its acknowledgement.
     if(!retry||reply.rev<now.rev)throw Error();
     commit({...model,rev:reply.rev});
     return exchange(false);
   }
   if(now.dirty&&reply.rev!==payload.rev)throw Error();
   if(now.stopping){clear(now.pairId);return}
   const incoming=reply.other;
   if(!Number.isSafeInteger(incoming?.rev)||incoming.rev<now.seen)throw Error();
   const changed=incoming.rev>now.seen;
   const other=changed?await SyncBox.openPicks({...pair,rev:now.seen},incoming,now.role==='send'?'receive':'send'):now.other;
   if(model?.pairId!==now.pairId||connection(now.role)?.id!==now.pairId)return;
   const latest=read();
   if(latest?.pairId!==now.pairId||latest.rev>reply.rev||latest.seen>incoming.rev)return;
   const dirty=latest.change!==now.change;
   commit({...latest,rev:reply.rev,other,seen:incoming.rev,checked:Date.now(),dirty});
   issue='';
   if(changed){
     for(const id of verified.keys())if(!contains(other,id))verified.delete(id);
     render();
     if(modal.open&&$('sharedVote'))$('sharedVote').innerHTML=badge($('sharedVote').dataset.place);
   }
   if(dirty)again=true;
 }
 function badge(id){
   if(!enabled()||!Sharing.validId(id))return '';
   if(!isSaved(id)&&!theirs(id))return '';
   const both=mine(id)&&theirs(id);
   return '<div class="vote">'+(both?'<strong>♥ Both picked</strong>':theirs(id)?'<strong>Their pick</strong>':mine(id)?'<span>Shared pick</span>':'')+
     (isSaved(id)?'<button class="text" data-vote="'+id+'">'+(mine(id)?'Make private':'Share pick')+'</button>':'')+'</div>';
 }
 function toggle(id,p){
   if(!p||!isSaved(id))return;
   choose(p,!mine(id));render();
 }
 function panel(){
   const box=$('pickPanel');
   if(!box)return;
   const on=enabled();
   box.hidden=!saved;
   const hint=$('pickHint');
   hint.hidden=saved||!on;
   if(!hint.hidden)hint.textContent=issue||'Shared picks on · New restaurant hearts are shared. Manage in Saved.';
   if(!saved)return;
   if(!on){
     view='mine';
     const choices=['send','receive'].filter(connection);
     const pending=Pairing.load('send')&&!Pairing.load('send').paired;
     const options=choices.map(role=>{
       const pair=connection(role);
       const name=state.people.find(p=>p.id===pair.diner)?.name||'diner';
       const label=role==='send'?'Recipient of '+name+'’s profile':'Sender of '+name+'’s profile';
       return '<button class="outline" data-start-picks="'+role+'">'+(choices.length>1?'Share with '+esc(label):'Share new saves')+'</button>';
     }).join('');
     box.innerHTML='<strong>Shared picks</strong><p class="small" id="pickStatus">'+
       (model?'Stopping shared picks. Keep this page open online to finish.':options?
        'On each phone, choose Share new saves. New hearts for public restaurants will sync with the paired phone. Existing saves stay private until you choose Share pick.':pending?
        'Waiting for the other phone to accept. If they already have, tap Sync now in Diners.':
        'Pair once through Diners → Share → Keep in sync. After acceptance, turn on shared picks here on both phones.')+
       '</p><div class="btns">'+(model?'<button class="text" data-poll>Retry</button>':options||'<button class="text" data-pair>Open Diners</button>')+'</div>';
     return;
   }
   const count=PickList.overlap(model.mine,model.other).length;
   const tabs=[['mine','Mine',state.saved.length],['other','Theirs',model.other.length],['both','Both',count]];
   const status=issue||(model.dirty?'Updating picks…':model.checked?'Checked '+new Date(model.checked).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'Checking picks…');
   box.innerHTML='<div class="pickTabs" role="group" aria-label="Saved restaurant lists">'+tabs.map(([id,label,n])=>
     '<button class="chip" data-list="'+id+'" aria-pressed="'+(view===id)+'">'+label+' '+n+'</button>').join('')+'</div>'+
     '<p class="small">'+(view==='mine'?'New hearts are shared. Older saves stay private until you tap Share pick.':view==='other'?'Heart a restaurant to pick it too.':'These are the places you both shared. Check each menu for your group.')+'</p>'+
     '<div class="syncActions"><span class="small" id="pickStatus" role="status">'+esc(status)+'</span>'+
     '<button class="text" data-poll>Sync now</button><button class="text" data-end-picks>Stop sharing picks</button></div>';
 }
 // A restaurant missing from this catalog starts unverified. Never turn
 // a peer's pick into an ingredient or kitchen confirmation.
 function extras(existing){
   if(!saved||!enabled()||view==='mine')return [];
   const known=new Set(existing.map(p=>p.id));
   return model.other.filter(p=>!known.has(p.id)).map(p=>verified.get(p.id)||{
     id:p.id,name:p.name||'Unavailable listing '+p.id,coordinates:p.point,cuisine:p.cuisine??4,
     kind:'Shared pick',city:'Shared place',type:'other',i:0,live:true,unread:true,
     dish:'No verified menu here',note:'Check this branch before relying on the menu.',fromShare:true
   });
 }
 async function lookup(p,button){
   const id=model?.pairId;
   button.disabled=true;button.textContent='Checking listing…';
   try{
     const [lat,lng]=p.coordinates,signal=AbortSignal.timeout(45000);
     const rows=await Live.nearby({lat,lng,name:'Shared place',label:'Shared place'},2,signal);
     const row=rows.find(x=>x.id===p.id);
     if(!row)throw Error();
     try{
       const [lead,...options]=await Live.check(row,signal);
       if(lead)Object.assign(row,lead,{options,unread:false,reviewOnly:[lead,...options].every(x=>x.uncertain)});
     }catch{}
     if(!button.isConnected||!modal.open||model?.pairId!==id||!theirs(p.id))return;
     verified.set(row.id,row);
     if(isSaved(row.id)){remember(row);persist()}
     render();
     detail({...row,fromShare:true,group:Party.compare(row,searchDiners(query()),query().foods)});
   }catch{button.textContent='Listing unavailable · Retry';button.disabled=false}
 }
 function init(fn){
   request=fn;
   if(model&&Pairing.load(model.role)?.id!==model.pairId)clear(model.pairId);
   $('pickPanel').onclick=e=>{
     const b=e.target.closest('button');
     if(!b)return;
     if(b.dataset.list){
       view=b.dataset.list;visibleCount=36;
       if(trip.drive&&!trip.dateNight)applyPlan(trip);else render();
     }else if(b.dataset.startPicks)start(b.dataset.startPicks);
     else if(b.hasAttribute('data-pair'))managePeople();
     else if(b.hasAttribute('data-poll'))sync();
     else if(b.hasAttribute('data-end-picks')){
       if(b.textContent!=='Confirm stop'){
         $('pickStatus').textContent='Remove your shared picks from their list? Your saves and profile connection stay in place.';
         b.textContent='Confirm stop';return;
       }
       view='mine';change([],true);render();
     }
   };
   window.addEventListener('storage',e=>{
     if(e.key===storageKey){model=read();verified.clear();render()}
   });
   const check=()=>{if(!document.hidden)sync()};
   window.setInterval(check,60000);
   document.addEventListener('visibilitychange',check);
   window.addEventListener('online',check);
   window.addEventListener('pageshow',e=>{if(e.persisted)check()});
   check();
 }
 return {both:()=>saved&&view==='both'&&enabled(),init,panel,badge,toggle,choose,clear,extras,lookup,matches,theirs,enabled,reset:()=>{view='mine'}};
})();
