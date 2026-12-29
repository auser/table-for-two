// Capability-based relay. No account, diner fields, decryption keys or
// coordinates here. Only the latest profile and each side’s latest pick list are kept.
import {createHash,timingSafeEqual} from 'node:crypto';

const origin='https://auser.github.io';
const hash=value=>createHash('sha256').update(value).digest('hex');
const same=(a,b)=>typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const secret=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const fail=status=>{throw Object.assign(new Error('Sync request failed'),{status})};
const validRevision=n=>Number.isSafeInteger(n)&&n>0;
const payload=s=>typeof s==='string'&&s.length>=60&&s.length<=72000&&/^[A-Za-z0-9_-]+$/.test(s);
const day=86400000;
export async function relay(body,store,now=Date.now()){
 const {op,id,token,invite,rev,box}=body||{};
 const fields={create:['invite','box'],claim:['invite'],read:['rev'],write:['rev','box'],status:[],picks:['rev','seen','box'],stop:[]};
 if(!secret(token)||!secret(id)||!Object.hasOwn(fields,op)||typeof op!=='string'||
    Object.keys(body).some(k=>!['op','id','token',...fields[op]].includes(k)))fail(400);
 const digest=hash(token);
 const writer=same(digest,id);
 const path='pair-v1/'+id+'.json';
 if(op==='create'){
   if(!writer||!secret(invite)||!payload(box))fail(400);
   await store.save(path,{invite:hash(invite),until:now+day,rev:1,box});
   return {rev:1};
 }
 if((op==='write'||op==='status')&&!writer)fail(403);
 const current=await store.load(path);
 if(!current)fail(404);
 const {record,etag}=current;
 if(record.until<=now){
   await store.remove(path,etag);
   fail(410);
 }
 const reader=same(digest,record.reader);
 if(op==='claim'){
   if(writer||!secret(invite))fail(400);
   // A lost response can be retried by the same recipient only.
   if(!reader){
     if(!same(hash(invite),record.invite))fail(403);
     await store.save(path,{reader:digest,rev:record.rev,box:record.box,until:now+60*day},etag);
   }
   return {rev:record.rev,box:record.box};
 }
 if(op==='picks'){
   // Authenticate the side from the credential. Neither side can overwrite
   // the other's picks. Pick activity never extends profile retention.
   if(!record.reader||(!writer&&!reader))fail(403);
   const {seen}=body;
   if(![rev,seen].every(v=>Number.isSafeInteger(v)&&v>=0))fail(400);
   const own=writer?'fromSender':'fromRecipient';
   const other=record[writer?'fromRecipient':'fromSender']||{rev:0};
   let version=record[own]?.rev||0;
   if(box!==undefined){
     if(!payload(box))fail(400);
     if(rev===version+1){
       await store.save(path,{...record,[own]:{rev,box}},etag);
       version=rev;
     }else return {rev:version,conflict:true};
   }
   return {rev:version,other:other.rev===seen?{rev:seen}:other};
 }
 if(op==='read'){
   if(!reader)fail(403);
   if(!validRevision(rev))fail(400);
   return rev===record.rev?{rev}:{rev:record.rev,box:record.box};
 }
 if(op==='status')return {paired:!!record.reader,rev:record.rev};
 if(op==='write'){
   if(!validRevision(rev)||!payload(box))fail(400);
   if(rev!==record.rev+1)fail(409);
   await store.save(path,{...record,rev,box,until:record.reader?now+60*day:record.until},etag);
   return {rev,paired:!!record.reader};
 }
 if(!writer&&!reader)fail(403);
 await store.remove(path,etag);
 return {stopped:true};
}

async function storage(){
 const {get,put,del}=await import('@vercel/blob');
 return {
   async load(path){
     // Conditional updates need the stored representation's ETag.
     const hit=await get(path,{access:'private',useCache:false,headers:{'Accept-Encoding':'identity'}});
     if(!hit)return null;
     if(hit.statusCode!==200||!hit.blob.etag)fail(503);
     return {record:await new Response(hit.stream).json(),etag:hit.blob.etag};
   },
   async save(path,record,ifMatch){
     await put(path,JSON.stringify(record),{access:'private',addRandomSuffix:false,
       contentType:'application/octet-stream',ttlDays:record.reader?60:1,
       ...(ifMatch?{ifMatch,allowOverwrite:true}:{allowOverwrite:false})});
   },
   async remove(path,ifMatch){await del(path,{ifMatch})}
 };
}
// Best-effort per-instance burst limits, in addition to provider limits.
const rates=new Map();
function limit(req,create){
 const now=Date.now(),key=hash(String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'local'))+create;
 if(rates.size>=1024)for(const [k,v] of rates)if(v.until<=now)rates.delete(k);
 if(!rates.has(key)&&rates.size>=1024)fail(429);
 const count=rates.get(key);
 if(!count||count.until<=now)rates.set(key,{used:1,until:now+60000});
 else if(++count.used>(create?5:90))fail(429);
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Access-Control-Allow-Origin',origin);
 res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
 res.setHeader('Access-Control-Allow-Headers','Content-Type');
 res.setHeader('Access-Control-Max-Age','600');
 res.setHeader('X-Content-Type-Options','nosniff');
 try{
   if(req.headers.origin!==origin)fail(403);
   if(req.method==='OPTIONS')return res.status(204).end();
   if(req.method!=='POST')fail(405);
   if(!/^application\/json\b/i.test(req.headers['content-type']||''))fail(415);
   if(+req.headers['content-length']>73000)fail(413);
   const body=req.body;
   if(!body||typeof body!=='object'||JSON.stringify(body).length>73000)fail(400);
   limit(req,body.op==='create');
   return res.status(200).json(await relay(body,await storage()));
 }catch(e){
   const code=[400,403,404,405,409,410,413,415,429].includes(e.status)?e.status:
     /Precondition|AlreadyExists/.test(e.name)?409:503;
   if(code===503){
     // Diagnostics must never include request values, blob paths or messages.
     const kind=e.constructor?.name||'';
     const type=/^(Blob[A-Za-z]{0,50}|TypeError|SyntaxError|Error)$/.test(kind)?kind:'Unavailable';
     console.warn('sync storage error',type);
   }
   return res.status(code).json({error:code});
 }
}
