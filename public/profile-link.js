// A self-contained encrypted snapshot. Only the payload goes in the URL.
// The separate code is generated on the sender's device, never user-chosen.
const ProfileLink=(()=>{
 const area=typeof module!=='undefined'?require('./outings'):Outings;
 const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
 const random=n=>crypto.getRandomValues(new Uint8Array(n));
 const maxBytes=50000,maxToken=7600;
 const encode=s=>new TextEncoder().encode(s);
 const aad='table-for-two/profile/v1';
 function base64(bytes){
   return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 }
 function unpack(token){
   if(typeof token!=='string'||token.length>maxToken||token.length<62||!/^1\.[A-Za-z0-9_-]+$/.test(token))throw Error();
   const data=token.slice(2);
   const bytes=Uint8Array.from(atob(data.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
   if(base64(bytes)!==data)throw Error();
   return bytes;
 }
 async function key(code,salt){
   const raw=code.toUpperCase().replace(/[\s-]/g,'');
   if(raw.length!==16||![...raw].every(c=>alphabet.includes(c)))throw Error();
   const material=await crypto.subtle.importKey('raw',encode(raw),'PBKDF2',false,['deriveKey']);
   return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,
     {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 }
 async function transform(data,stream){
   const reader=new Blob([data]).stream().pipeThrough(stream).getReader();
   const out=new Uint8Array(maxBytes);
   let used=0;
   for(;;){
     const {value,done}=await reader.read();
     if(done)return out.subarray(0,used);
     if(used+value.length>maxBytes){await reader.cancel();throw Error()}
     out.set(value,used);used+=value.length;
   }
 }
 // Only the two rounded numbers travel. The address, slot name and any
 // location metadata are never copied into the profile.
 function startPoint(point){
   if(!area.inBay(point))throw Error();
   return {lat:Number(point.lat.toFixed(3)),lng:Number(point.lng.toFixed(3))};
 }
 function validate(p,receiving=false){
   if(receiving&&p&&Object.hasOwn(p,'start')){
     const rounded=startPoint(p.start);
     if(Object.keys(p.start).length!==2||p.start.lat!==rounded.lat||p.start.lng!==rounded.lng)throw Error();
     const {start,...profile}=p;
     return {...validate(profile),start:rounded};
   }
   if(!p||typeof p!=='object'||Array.isArray(p)||typeof p.name!=='string'||!p.name.trim()||p.name.length>40||
     typeof p.avoid!=='string'||typeof p.allergies!=='string'||typeof p.cooked!=='boolean'||
     !['avoid','shared','unsure'].includes(p.contact)||!p.foods||typeof p.foods!=='object'||Array.isArray(p.foods)||
     Object.keys(p.foods).some(k=>k!=='Foods'||typeof p.foods[k]!=='string')||!Array.isArray(p.exclude)||
     p.exclude.some(k=>!['grill','skewer','raw','thai','pho','other'].includes(k))||
     Object.keys(p).some(k=>!['name','avoid','allergies','cooked','contact','foods','exclude'].includes(k)))throw Error();
   return p;
 }
 function invitation(value){
   if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==3||
     !['id','claim','key'].every(k=>typeof value[k]==='string'&&/^[0-9a-f]{64}$/.test(value[k])))throw Error();
   return value;
 }
 async function seal(copy,point,sync){
   const profile=validate(copy);
   const bytes=encode(JSON.stringify({...profile,...(point===undefined?{}:{start:startPoint(point)}),
     ...(sync===undefined?{}:{sync:invitation(sync)})}));
   if(bytes.length>maxBytes)throw RangeError();
   const data=await transform(bytes,new CompressionStream('deflate'));
   const code=Array.from(random(16),v=>alphabet[v&31]).join('').match(/.{4}/g).join('-');
   const salt=random(16),iv=random(12);
   const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode(aad)},await key(code,salt),data);
   const token='1.'+base64(new Uint8Array([...salt,...iv,...new Uint8Array(ciphertext)]));
   if(token.length>maxToken)throw RangeError();
   return {token,code};
 }
 async function open(token,code){
   const bytes=unpack(token);
   const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(16,28),additionalData:encode(aad)},
     await key(code,bytes.subarray(0,16)),bytes.subarray(28));
   const json=await transform(data,new DecompressionStream('deflate'));
   const {sync,...profile}=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(json));
   return {...validate(profile,true),...(sync===undefined?{}:{sync:invitation(sync)})};
 }
 return {seal,open,unpack,startPoint,validate};
})();
if(typeof module!=='undefined')module.exports=ProfileLink;
