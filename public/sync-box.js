// The invitation carries the content key inside the existing encrypted
// profile link. Relay credentials are independent of that key.
const SyncBox=(()=>{
 const profiles=typeof module!=='undefined'?require('./profile-link'):ProfileLink;
 const encode=s=>new TextEncoder().encode(s);
 const hex=b=>Array.from(b,n=>n.toString(16).padStart(2,'0')).join('');
 const secret=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
 const digest=async s=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encode(s))));
 async function writer(){
   const token=secret();
   return {token,id:await digest(token),key:secret()};
 }
 function params(pair,rev,iv){
   if(!Number.isSafeInteger(rev)||rev<1)throw Error();
   return {name:'AES-GCM',iv,additionalData:encode('table-for-two/sync/v1/'+pair.id+'/'+rev)};
 }
 function contentKey(pair){
   if(!/^[a-f0-9]{64}$/.test(pair.key))throw Error();
   return crypto.subtle.importKey('raw',Uint8Array.from(pair.key.match(/../g),n=>parseInt(n,16)),
     'AES-GCM',false,['encrypt','decrypt']);
 }
 async function seal(pair,rev,profile){
   const data=encode(JSON.stringify(profiles.validate(profile,true)));
   if(data.length>50000)throw RangeError();
   // Pad to reduce disclosure of the length of an individual field.
   const padded=new Uint8Array(Math.ceil((data.length+2)/1024)*1024);
   new DataView(padded.buffer).setUint16(0,data.length);
   padded.set(data,2);
   const iv=crypto.getRandomValues(new Uint8Array(12));
   const cipher=await crypto.subtle.encrypt(params(pair,rev,iv),await contentKey(pair),padded);
   const bytes=new Uint8Array([...iv,...new Uint8Array(cipher)]);
   let raw='';
   for(let i=0;i<bytes.length;i+=4096)raw+=String.fromCharCode(...bytes.subarray(i,i+4096));
   return btoa(raw).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 }
 async function open(pair,{rev,box}){
   if(typeof box!=='string'||box.length>72000||!/^[A-Za-z0-9_-]+$/.test(box)||rev<=(pair.rev||0))throw Error();
   const bytes=Uint8Array.from(atob(box.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
   const plain=await crypto.subtle.decrypt(params(pair,rev,bytes.subarray(0,12)),await contentKey(pair),bytes.subarray(12));
   const len=new DataView(plain).getUint16(0);
   if(len>50000||plain.byteLength<len+2)throw Error();
   const json=new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(plain,2,len));
   return profiles.validate(JSON.parse(json),true);
 }
 return {secret,digest,writer,seal,open};
})();
if(typeof module!=='undefined')module.exports=SyncBox;
