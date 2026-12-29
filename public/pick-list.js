// Only public restaurant references. Never accept menu claims, links, notes,
// diner fields or a search origin as part of a shared selection.
const PickList=(()=>{
 const sharing=typeof module!=='undefined'?require('./sharing'):Sharing;
 const limit=100;
 function entry(p){
   if(!sharing.validId(p.id))throw Error();
   const item={id:p.id};
   if(p.id.startsWith('osm')){
     item.name=String(p.name||'').replace(/[\u0000-\u001f]/g,' ').slice(0,80);
     if(Array.isArray(p.coordinates))item.point=p.coordinates.map(n=>Number(n.toFixed(4)));
     if(Number.isInteger(p.cuisine)&&p.cuisine>=0&&p.cuisine<=4)item.cuisine=p.cuisine;
   }
   return validate([item])[0];
 }
 function validate(list){
   if(!Array.isArray(list)||list.length>limit)throw Error();
   const seen=new Set();
   for(const item of list){
     if(!item||!sharing.validId(item.id)||seen.has(item.id))throw Error();
     seen.add(item.id);
     if(!item.id.startsWith('osm')){
       if(Object.keys(item).length!==1)throw Error();
       continue;
     }
     const {name,point,cuisine}=item;
     if(Object.keys(item).some(k=>!['id','name','point','cuisine'].includes(k))||
       typeof name!=='string'||!name.trim()||name.length>80||
       (cuisine!==undefined&&(!Number.isInteger(cuisine)||cuisine<0||cuisine>4)))throw Error();
     if(point!==undefined&&(!Array.isArray(point)||point.length!==2||
       point.some((v,i)=>!Number.isFinite(v)||Math.abs(v)>(i?180:90)||Number(v.toFixed(4))!==v)))throw Error();
   }
   return list;
 }
 function overlap(mine,theirs){
   const ids=new Set(theirs.map(p=>p.id));
   return mine.filter(p=>ids.has(p.id));
 }
 return {entry,validate,limit,overlap};
})();
if(typeof module!=='undefined')module.exports=PickList;
