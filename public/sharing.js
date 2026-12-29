// Only catalog IDs or public map IDs and the restaurant's approximate
// coordinates belong in a picks link. Never deserialize a restaurant or a
// kitchen decision supplied by somebody else.
const Sharing=(()=>{
 const validId=id=>typeof id==='string'&&/^(p\d{1,4}|osm[nwr]\d{1,16})$/.test(id);
 function encode(rows){
   return rows.map(p=>{
     if(!validId(p.id))throw Error('This place only exists on your device.');
     const point=p.live&&p.coordinates;
     return p.id+(point?','+point.map(v=>v.toFixed(4)).join(','):'');
   }).join('~');
 }
 function parse(value){
   if(!value||value.length>1100)throw Error();
   const parts=value.split('~'),seen=new Set();
   if(parts.length>12)throw Error();
   return parts.map(s=>{
     const [id,...point]=s.split(',');
     if(!validId(id)||seen.has(id))throw Error();
     seen.add(id);
     if(!point.length)return {id};
     if(!id.startsWith('osm')||point.length!==2||!point.every(v=>/^-?\d{1,3}\.\d{4}$/.test(v)))throw Error();
     const [lat,lng]=point.map(Number);
     if(Math.abs(lat)>90||Math.abs(lng)>180)throw Error();
     return {id,lat,lng};
   });
 }
 function profile(d,includeName){
   return {name:includeName?d.name:'Guest',foods:Object.keys(d.foods).length?{Foods:Object.values(d.foods).join(' · ')}:{},avoid:d.avoid,allergies:d.allergies,
     cooked:!!d.cooked,contact:d.contact,exclude:[...(d.exclude||[])]};
 }
 return {parse,encode,profile,validId};
})();
if(typeof module!=='undefined')module.exports=Sharing;
