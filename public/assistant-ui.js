'use strict';
const openAssistant=(()=>{
 const dialog=$('assistant'), field=$('requestAI'), status=$('aiStatus'),run=$('runAI');
 const hasGPU=typeof navigator!=='undefined'&&!!navigator.gpu&&typeof Worker!=='undefined';
 let main=null;
 let single=null,worker=null,phase='off',job=0,timer=null,rows=[],pending=null;

 function stateAI(next,message){
   phase=next;status.textContent=message;
   if(main&&message)main.status(message);
   const busy=next==='loading'||next==='ranking';
   run.disabled=busy||!hasGPU;
   run.textContent=next==='loading'?'Loading model…':next==='ranking'?'Comparing…':
     next==='ready'?'Compare with AI':'Enable AI & compare';
   $('turnOff').hidden=next==='off';
   $('turnOff').textContent=busy?'Cancel and unload':'Turn off AI';
   $('modelProgress').hidden=next!=='loading';
   field.disabled=busy;
 }
 function shutdown(message){
   clearTimeout(timer);worker?.terminate();worker=null;
   job++;pending=null;
   stateAI('off',message);
 }
 function clearResults(){
   $('answers').innerHTML='';$('appliedAI').textContent='';rows=[];
 }
 function cancelMain(){
   if(!main)return;
   const listener=main;main=null;
   shutdown('');rows=[];
   listener.cancel();
 }
 function open(p=null){
   cancelMain();
   single=p;
   clearResults();
   field.value='';
   $('assistantScope').textContent=p?'Compare dishes at '+p.name+'.':
     'Compare the restaurants in your current results. Narrow the list with city and cuisine filters first.';
   stateAI(phase,phase==='ready'?'AI is ready on this device.':hasGPU?'':'WebGPU is unavailable. Use Compare with rules on this device.');
   dialog.showModal();dialog.scrollTop=0;
 }
 function candidates(){
   const request=field.value.trim();
   const source=single?[single]:shown;
   const q=DinnerSearch.parse(request,source.map(p=>p.city));
   const eligible=source.filter(p=>allowed(p)&&!blocked(p));
   const checked=MenuAssistant.choices(eligible,q,!!single,Party,DinnerSearch);
   const tags=q.labels.slice();
   if(q.unsupported.length)tags.push('Not checked · '+q.unsupported.join(', '));
   $('appliedAI').textContent=(activeDiners().length?activeDiners().length+' selected diners':'No saved diners selected')+
     (tags.length?' / '+tags.join(' / '):'')+'. Only recognized filters and active profiles are enforced.';
   return checked;
 }
 function display(index,topic,ai){
   // Do not reuse a ranking if the menu or filter context has changed.
   const fresh=candidates();
   const key=list=>JSON.stringify(list.map(r=>[r.p.id,r.orders]));
   if(!rows.length||key(rows)!==key(fresh)){
     clearResults();status.textContent='The results changed. Compare again to use the latest menus.';return;
   }
   const likely=MenuAssistant.fallback(rows[index]);
   if(topic==='broth'||(likely==='broth'&&topic==='sauces'))topic=likely;
   const ordered=[index,...rows.map((_,i)=>i).filter(i=>i!==index)];
   const content=ordered.map((i,rank)=>{
     const {p,orders}=rows[i];
     const dishes=orders.map(({name,item})=>'<p>'+(name?esc(name)+' · ':'')+'<b>'+esc(item.dish)+'</b></p>'+
       '<p class="small muted evidence">'+esc(item.evidence)+'</p>').join('');
     return '<section class="box '+(rank?'':'topChoice')+'">'+
       (!rank?'<div class="over">'+(ai?(rows.length===1?'One option to ask about':'AI pick to ask about'):'First rules-based option')+'</div>':'')+
       '<h3>'+esc(p.name)+'</h3>'+dishes+
       (!rank?'<p><b>Ask the kitchen</b></p><p>'+esc(MenuAssistant.topics[topic])+'</p>':'')+
       (!single?'<button class="outline" data-result="'+i+'">View menu and checks</button>':'')+'</section>';
   }).join('');
   $('answers').innerHTML='<p class="warn">Menu leads only. Confirm every ingredient and shared equipment directly with the kitchen.</p>'+content;
 }
 function baseline(reason){
   if(rows.length)display(0,MenuAssistant.fallback(rows[0]),false);
   status.textContent=reason;
 }
 function fail(reason){
   if(main){
     const listener=main;main=null;
     shutdown('');rows=[];listener.fail(reason);return;
   }
   shutdown(reason);
   baseline(reason+' Showing the rules-based comparison.');
 }
 function rank(){
   clearTimeout(timer);
   stateAI('ranking','Comparing '+rows.length+' options on this device…');
   timer=setTimeout(()=>fail('Local inference timed out.'),420000);
   worker.postMessage(pending);
 }
 function start(){
   stateAI('loading','Loading Qwen in this browser. You can cancel at any time.');
   $('modelProgress').removeAttribute('value');
   timer=setTimeout(()=>fail('Model loading timed out.'),300000);
   try{
     const instance=new Worker('./chef-worker.mjs?v=3',{type:'module'});
     worker=instance;
     worker.onerror=()=>{if(worker===instance)fail('The local model could not start.')};
     worker.onmessage=({data})=>{
       if(worker!==instance)return;
       if(data.kind==='progress'){
         if(Number.isFinite(data.fraction)){
           $('modelProgress').value=data.fraction;
           main?.status('Loading AI on this device · '+Math.round(data.fraction*100)+'%');
         }
       }else if(data.kind==='ready')rank();
       else if(data.kind==='unsupported')fail('No compatible WebGPU adapter was found.');
       else if(data.kind==='failed')fail(data.stage==='load'?'Model unavailable. Check storage, connection and WebGPU.':'The model could not complete the comparison.');
       else if(MenuAssistant.accept(data,rows,job)){
         clearTimeout(timer);pending=null;
         if(main){
           const listener=main;main=null;rows=[];
           stateAI('ready','AI is ready on this device.');
           listener.done(data);return;
         }
         stateAI('ready',rows.length===1?'One option passed the rules. AI helped select a kitchen question.':
           'AI compared '+rows.length+' options on this device. Confirm the suggested order with the kitchen.');
         display(data.index,data.topic,true);
       }else fail('The model response could not be verified.');
     };
     worker.postMessage({kind:'init'});
   }catch{fail('Web workers are unavailable.')}
 }
 function runModel(request){
   pending=MenuAssistant.packet(rows,request||'Simple preparation with clearly described ingredients',++job);
   if(phase==='ready')rank();else start();
 }
 function compare(useAI){
   if(phase==='loading'||phase==='ranking')shutdown('');
   clearResults();
   rows=candidates();
   if(!rows.length){
     status.textContent='No option matched the request and dietary checks. Try a broader preference or ask the kitchen. No AI recommendation was made.';
     return;
   }
   if(!useAI||!hasGPU){
     baseline('Rules only. Basic temperature and soup preferences can narrow the list.');return;
   }
   runModel(field.value.trim());
 }
 $('assistantOpen').onclick=()=>open();
 $('assistantClose').onclick=()=>dialog.close();
 dialog.onclose=()=>{
   if(phase==='ranking'||phase==='loading')shutdown('');
   field.value='';single=null;clearResults();
 };
 field.oninput=()=>{clearResults();status.textContent=hasGPU?'':'WebGPU is unavailable. Compare with rules instead.'};
 run.onclick=()=>{setOptIn(true);compare(true)};
 $('rulesOnly').onclick=()=>compare(false);
 $('turnOff').onclick=()=>{setOptIn(false);shutdown('Model unloaded. Dietary checks remain active.');clearResults()};
 $('answers').onclick=e=>{
   const b=e.target.closest('[data-result]');
   if(!b)return;
   const p=rows[+b.dataset.result]?.p;
   if(p){dialog.close();detail(p)}
 };
 $('clearModel').onclick=async()=>{
   setOptIn(false);shutdown('Removing cached model files…');clearResults();
   const prefix=new URL('./ai-runtime/',location.href).href;
   try{
     for(const name of await caches.keys()){
       if(!name.startsWith('webllm/'))continue;
       const cache=await caches.open(name);
       for(const r of await cache.keys())if(r.url.startsWith(prefix))await cache.delete(r);
     }
     status.textContent='WebLLM model cache cleared. Saved diners and notes are unchanged.';
   }catch{status.textContent='Unable to clear the model cache in this browser.'}
 };
 function setOptIn(enabled){
   $('useAI').checked=enabled;
   try{localStorage.setItem('table-for-two.webllm',enabled?'on':'off')}catch{}
   if(!enabled&&discovery){discovery.model=null;render()}
 }
 $('useAI').disabled=!hasGPU;
 if(!hasGPU)$('aiHint').textContent='WebGPU unavailable';
 try{$('useAI').checked=hasGPU&&localStorage.getItem('table-for-two.webllm')==='on'}catch{}
 $('useAI').onchange=()=>{
   const enabled=$('useAI').checked;
   cancelMain();
   if(!enabled)shutdown('');
   setOptIn(enabled);
   if(discovery){discovery.model=null;discovery.aiError=null}
   if(areaSearch||discovery)render();
 };
 open.cancelMain=cancelMain;
 // The CPU comparison worker runs independently of optional WebLLM ranking.
 let checker=null,check=null,serial=0,checkTimer,loaded=false;
 function closeChecker(){
   clearTimeout(checkTimer);
   checker?.terminate();checker=null;loaded=false;
   const active=check;check=null;
   return active;
 }
 open.cancelChecks=()=>closeChecker()?.cancel();
 open.crosscheck=(pair,listener)=>{
   if(check)return false;
   const id=++serial;
   check=listener;
   const fail=()=>{if(id===serial)closeChecker()?.fail('Menu comparison unavailable. Toggle Cross-check menus to retry.')};
   function running(){
     clearTimeout(checkTimer);
     listener.status('Cross-checking menu descriptions on this device…');
     checkTimer=setTimeout(fail,6000);
   }
   try{
     checker??=new Worker('./pair-worker.mjs?v=1',{type:'module'});
     const instance=checker;
     checker.onerror=checker.onmessageerror=fail;
     checker.onmessage=({data})=>{
       if(checker!==instance||check!==listener||id!==serial)return;
       if(data?.job!==id)return fail();
       if(data.kind==='ready'&&!loaded){loaded=true;running();return}
       if(!loaded||data.kind!=='comparison'||!['match','review'].includes(data.verdict)||
          (data.verdict==='match'&&!(Number.isFinite(data.similarity)&&data.similarity>=0.90&&data.similarity<=1)))return fail();
       clearTimeout(checkTimer);check=null;
       listener.done(data.verdict);
     };
     if(loaded)running();
     else{
       listener.status('Loading the 30 MB menu checker on this device…');
       checkTimer=setTimeout(fail,45000);
     }
     checker.postMessage({job:id,pair});
   }catch{fail()}
   return true;
 };
 const toggle=$('crossAI');
 toggle.disabled=typeof Worker==='undefined'||typeof WebAssembly==='undefined';
 if(toggle.disabled)$('crossHint').textContent='Browser support unavailable';
 try{
   const preference=localStorage.getItem('table-for-two.crosscheck')??localStorage.getItem('table-for-two.webllm');
   toggle.checked=!toggle.disabled&&preference==='on';
 }catch{}
 toggle.onchange=()=>{
   try{localStorage.setItem('table-for-two.crosscheck',toggle.checked?'on':'off')}catch{}
   if(!toggle.checked)open.cancelChecks();
   $('crossStatus').textContent='';
   if(areaSearch){
     areaSearch.auditError=false;
     if(!toggle.checked)resetComparisons(areaSearch);
     render();
   }
 };
 open.rankMain=(list,request,listener)=>{
   if(dialog.open||!hasGPU){listener.cancel();return}
   cancelMain();
   main=listener;rows=list;
   runModel(request);
 };
 return open;
})();

