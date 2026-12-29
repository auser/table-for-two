// One outgoing and one incoming subscription per browser. Credentials never
// become part of the data model, the pin store or any downloadable export.
const Pairing=(()=>{
 const endpoint='https://table-for-two-menus.vercel.app/api/sync';
 const prefix='table-for-two.connection.v1.';
 const roles=['send','receive'],issues={},running={};
 let notice='';
 function load(role){
   try{
     const pair=JSON.parse(localStorage.getItem(prefix+role));
     if(pair&&typeof pair.id==='string'&&pair.token&&pair.diner)return pair;
   }catch{}
   return null;
 }
 function store(role,pair){
   if(pair)localStorage.setItem(prefix+role,JSON.stringify(pair));
   else localStorage.removeItem(prefix+role);
 }
 function current(role,pair){
   const active=load(role);
   return active?.id===pair.id&&active.rev===pair.rev&&active.stop===pair.stop&&active.pin===pair.pin;
 }
 function person(pair){return state.people.find(p=>p.id===pair?.diner)}
 function follows(id){return load('receive')?.diner===id}
 function canSend(id){return !load('send')&&!follows(id)}
 function available(id){return !load('receive')&&load('send')?.id!==id}
 async function request(pair,op,data={}){
   const response=await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
     headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(30000),
     body:JSON.stringify({op,id:pair.id,token:pair.token,...data})});
   const result=await response.json();
   if(!response.ok)throw Object.assign(Error(),{status:result?.error===response.status?response.status:503});
   if(op==='stop'?result?.stopped!==true:!Number.isSafeInteger(result?.rev)||result.rev<(op==='picks'?0:1))throw Error();
   return result;
 }
 function outgoing(pair){
   const d=person(pair);
   if(!d)throw Error();
   const profile=Sharing.profile(d,false),point=pins()['My place'];
   if(pair.pin&&point)profile.start=ProfileLink.startPoint(point);
   return profile;
 }
 async function offer(d,copy,point,visible){
   if(!canSend(d.id))throw Error();
   const pair={...await SyncBox.writer(),diner:d.id,pin:!!point,rev:1,checked:Date.now(),paired:false};
   const invite={id:pair.id,claim:SyncBox.secret(),key:pair.key};
   const link=await ProfileLink.seal(copy,point,invite);
   const doc=outgoing(pair);
   if(JSON.stringify(doc.start)!==JSON.stringify(point))throw Error();
   pair.fingerprint=await SyncBox.digest(JSON.stringify(doc));
   const box=await SyncBox.seal(pair,1,doc);
   if(!visible()||!canSend(d.id))throw Error();
   localStorage.setItem(prefix+'test','1');localStorage.removeItem(prefix+'test');
   await request(pair,'create',{invite:invite.claim,box});
   try{
     if(!visible()||!canSend(d.id))throw Error();
     pair.written=Date.now();
     store('send',pair);
   }catch(e){await request(pair,'stop').catch(()=>{});throw e}
   issues.send='';notice='';display();
   return link;
 }
 // The read credential is created by the recipient and isn't in the link.
 function reader(sync){
   return {id:sync.id,key:sync.key,token:SyncBox.secret(),rev:0};
 }
 function samePin(a,b){return a?.lat===b?.lat&&a?.lng===b?.lng}
 function updatePin(pair,point){
   if(!pair.pin)return;
   const previous=pins()['Their place'];
   if(!samePin(previous,pair.lastPin)){pair.pin=false;delete pair.lastPin;return}
   if(!samePin(previous,point)){
     // The open planner has a local copy of the old starting points.
     if(modal.open&&$('planForm'))modal.close();
     if(point)writePin('Their place',point,previous,true);
     else if(previous)forgetPin('Their place',previous,true);
   }
   pair.lastPin=point;
 }
 async function subscribe(sync,pair,d,pointConsent,previous,stillOpen){
   if(!available(sync.id)||load('send')?.diner===d.id)throw Error();
   localStorage.setItem(prefix+'test','1');localStorage.removeItem(prefix+'test');
   const claim=()=>request(pair,'claim',{invite:sync.claim});
   let data;
   try{data=await claim()}
   catch(e){
     if(e.status&&e.status!==503&&e.status!==409)throw e;
     await new Promise(resolve=>setTimeout(resolve,1200));
     if(!stillOpen())throw e;
     data=await claim();
   }
   const latest=await SyncBox.open(pair,data);
   if(!stillOpen()||!available(sync.id)){
     await request(pair,'stop').catch(()=>{});
     throw Error();
   }
   if(pointConsent&&!samePin(previous,pins()['Their place']))throw Error();
   const record={...pair,diner:d.id,pin:pointConsent,lastPin:previous,rev:data.rev,checked:Date.now()};
   if(!pointConsent)delete record.lastPin;
   const profile=Party.profile({...latest,name:d.name,active:d.active},d.id);
   profile.version=d.version;
   // Commit the profile before marking its revision as received.
   const people=state.people.filter(p=>p.id!==d.id);
   const index=state.people.findIndex(p=>p.id===d.id);
   people.splice(index<0?people.length:index,0,profile);
   localStorage.setItem(key,JSON.stringify({...state,people}));
   state.people=people;
   updatePin(record,latest.start);
   store('receive',record);
   issues.receive='';notice='';display();Together.panel();
 }
 function pinChanged(slot){
   if(slot==='My place'&&load('send')?.pin)kick('send');
   if(slot==='Their place'){
     const p=load('receive');
     if(p?.pin){p.pin=false;delete p.lastPin;store('receive',p);display()}
   }
 }
 function clear(role,pair){
   if(!current(role,pair))return;
   if(role==='receive')updatePin(pair,undefined);
   store(role,null);Together.clear(pair.id);Together.panel();issues[role]='';
   notice=role==='send'?'Sharing ended. Previously saved copies may remain.':'Sync ended. Last saved preferences kept. Check with the diner before using them.';
 }
 function stop(role){
   const p=load(role);
   if(!p)return;
   p.stop=true;store(role,p);Together.clear(p.id);
   issues[role]='Stopping…';display();kick(role);
 }
 async function send(pair,force){
   const profile=outgoing(pair);
   const fingerprint=await SyncBox.digest(JSON.stringify(profile));
   if(!current('send',pair))return;
   const changed=pair.fingerprint!==fingerprint||Date.now()-pair.written>14*86400000;
   if(!changed&&pair.paired&&!force&&Date.now()-pair.checked<900000)return;
   let reply;
   if(changed){
     const rev=pair.rev+1;
     const box=await SyncBox.seal(pair,rev,profile);
     if(!current('send',pair))return;
     try{reply=await request(pair,'write',{rev,box})}
     catch(e){
       if(e.status!==409)throw e;
       // Recover a lost acknowledgement, then publish the current state.
       const saved=await request(pair,'status');
       if(current('send',pair)&&saved.rev>pair.rev){
         store('send',{...pair,rev:saved.rev,fingerprint:null});
         kick('send');
       }else throw e;
       return;
     }
     pair.written=Date.now();
   }else reply=await request(pair,'status');
   if(!current('send',pair))return;
   if(!changed&&reply.rev!==pair.rev){
     if(reply.rev<pair.rev)throw Error();
     store('send',{...pair,rev:reply.rev,fingerprint:null});kick('send');return;
   }
   store('send',{...pair,checked:Date.now(),paired:reply.paired,rev:reply.rev,fingerprint});
   if(!pair.paired&&reply.paired)Together.panel();
 }
 async function receive(pair){
   const data=await request(pair,'read',{rev:pair.rev});
   if(!current('receive',pair))return;
   if(data.rev===pair.rev){
     store('receive',{...pair,checked:Date.now()});return;
   }
   const latest=await SyncBox.open(pair,data);
   if(!current('receive',pair))return;
   const old=person(pair);
   if(!old)return;
   const updated=Party.profile({...latest,name:old.name,active:old.active},old.id);
   const changed=JSON.stringify(Sharing.profile(old,false))!==JSON.stringify(Sharing.profile(updated,false));
   const before=pair.lastPin;
   updatePin(pair,latest.start);
   if(changed){
     updated.version=old.version+1;
     const people=state.people.map(p=>p.id===updated.id?updated:p);
     localStorage.setItem(key,JSON.stringify({...state,people}));
     state.people=people;
   }
   store('receive',{...pair,checked:Date.now(),rev:data.rev});
   if(changed||!samePin(before,pair.lastPin)){
     notice=changed?'Shared preferences updated. Menus checked again.':'Shared starting point updated. Recheck your drive.';
     render();
     // Never leave a stale recommendation or kitchen script on screen.
     if(modal.open&&$('record')){
       $('record').disabled=true;
       $('copy').disabled=true;
       $('inside').insertAdjacentHTML('afterbegin','<p class="warn">Shared information changed. Reopen the restaurant to check this menu again.</p>');
       modal.scrollTop=0;
     }
     if($('assistant').open)$('assistant').close();
     if(modal.open&&$('members'))managePeople();
   }
 }
 async function tick(role,force=false){
   const pair=load(role);
   if(!pair)return;
   if(running[role]){running[role].again=true;return}
   const job=running[role]={};
   if(!pair.stop&&role==='receive'&&Date.now()-pair.checked>90000){
     issues.receive='Checking for updates. Showing last saved preferences.';
     display();
   }
   try{
     if(pair.stop||!person(pair)){
       await request(pair,'stop');
       clear(role,pair);
     }else if(role==='send')await send(pair,force);
     else await receive(pair);
     issues[role]='';
   }catch(e){
     if(!current(role,pair))return;
     if([404,410,403].includes(e.status)){
       // Treat a missing relay record as disconnected, retaining the last
       // known dietary restrictions locally.
       if(e.status===403){issues[role]='Access denied. Check your connection before relying on updates.'}
       else clear(role,pair);
     }else issues[role]=pair.stop?'Stop pending. Reconnect and keep this page open.':
       role==='send'?'Update pending. Will retry automatically.':'Could not sync. Using last saved preferences. Verify with the diner.';
   }finally{
     running[role]=null;display();
     if(job.again)kick(role);
   }
 }
 function kick(role){
   if(load(role))queueMicrotask(()=>tick(role,true));
 }
 function controls(){
   return '<div id="connections">'+roles.filter(role=>load(role)).map(role=>{
     const p=load(role),sending=role==='send';
     return '<section class="pinShare"><strong>'+esc(person(p)?.name||'Diner')+' · '+(sending?'Sharing updates':'Receiving updates')+'</strong>'+
       '<p class="small" id="'+role+'Status"></p><div class="syncActions">'+
       '<button class="text" data-refresh="'+role+'">Sync now</button>'+
       (sending&&p.pin?'<button class="text" id="noPinSync">Stop sharing location</button>':'')+
       '<button class="text" data-stop="'+role+'">'+(sending?'Stop sharing':'Disconnect')+'</button></div></section>';
   }).join('')+'</div>';
 }
 function bind(){
   const box=$('connections');
   box.onclick=e=>{
     const b=e.target.closest('button');
     if(!b)return;
     if(b.dataset.refresh)kick(b.dataset.refresh);
     else if(b.id==='noPinSync'){
       const pair=load('send');
       if(pair){pair.pin=false;pair.fingerprint=null;store('send',pair);issues.send='Removing shared pin…';kick('send');managePeople()}
     }else if(b.dataset.stop)stop(b.dataset.stop);
   };
   display();
 }
 function display(){
   const bar=$('syncStatus');
   if(!bar)return;
   const labels=[];
   for(const role of roles){
     const p=load(role);
     if(!p)continue;
     const status=issues[role]||(p.stop?'Stop pending':role==='send'&&!p.paired?'Waiting for one recipient · Invite valid 24 hours':
       'Last checked '+new Date(p.checked).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}));
     const el=$(role+'Status');
     const pin=p.pin&&(role==='send'?pins()['My place']:p.lastPin);
     if(el)el.textContent=(pin?'Preferences + saved pin':'Preferences only')+' · '+status;
     labels.push(issues[role]||(p.stop?'Stopping sync…':role==='send'?(p.paired?'Sharing updates':'Invitation pending'):'Receiving updates'));
   }
   bar.hidden=!labels.length&&!notice;
   bar.textContent=[...labels,notice].filter(Boolean).join(' · ')+(labels.length?' · Manage in Diners':'');
   if(document.querySelector&&modal.open&&$('members')&&roles.some(r=>!!load(r)!==!!$(r+'Status')))managePeople();
 }
 function init(){
   if(typeof window.setInterval!=='function')return;
   const check=()=>{if(!document.hidden)for(const role of roles)tick(role)};
   document.addEventListener('visibilitychange',check);
   window.addEventListener('online',check);
   window.addEventListener('offline',()=>{
     if(load('receive'))issues.receive='Offline. Verify last saved preferences with the diner.';
     if(load('send'))issues.send='Offline. Reopen online to finish updates.';
     display();
   });
   window.addEventListener('pageshow',e=>{if(e.persisted)check()});
   window.addEventListener('storage',e=>{
     if(e.key===key&&e.newValue){
       try{const data=JSON.parse(e.newValue);if(Array.isArray(data.people)){Object.assign(state,data);render()}}catch{}
     }
     if(e.key===pinKey){
       if(modal.open&&$('planForm'))modal.close();
       if(trip.point)clearPlan();
     }
     if(e.key?.startsWith(prefix))display();
   });
   Together.init(request);
   window.setInterval(check,60000);
   display();check();
 }
 return {init,controls,bind,offer,available,canSend,reader,subscribe,pinChanged,follows,kick,stop,load};
})();
