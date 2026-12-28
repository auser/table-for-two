// A deterministic, local query parser. Never change someone's saved profile.
const DinnerSearch=(()=>{
 const south=['Mountain View','San Jose','Santa Clara','Sunnyvale','Milpitas','Campbell','Cupertino'];
 const peninsula=['Daly City','Colma','South San Francisco','San Bruno','Millbrae','Burlingame','Hillsborough','San Mateo','Foster City','Belmont','San Carlos','Redwood City','Redwood Shores','Atherton','Menlo Park','East Palo Alto','Palo Alto','Los Altos','Brisbane','Pacifica'];
 const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const join=(s,x)=>(' '+s+' ').includes(' '+x+' ');
 const regions={'South Bay':south,Peninsula:peninsula};
 const cityAliases={sf:'San Francisco',sj:'San Jose','mt view':'Mountain View'};
 const kinds={thai:1,sushi:2,japanese:0,pho:3,vietnamese:3};
 function parse(q,cities=[]){
   let s=' '+norm(q)+' ';
   const take=word=>{
     const k=' '+word+' ';
     if(!s.includes(k))return false;
     while(s.includes(k))s=s.replace(k,' ');
     return true;
   };
   const labels=[],areas=[],cuisines=[],avoid=[],foods=[];
   const names=[...new Set([...Object.keys(regions),...south,...peninsula,'San Francisco',...cities])];
   const aliases=new Map([...Object.entries(cityAliases),...names.map(n=>[norm(n),n])]);
   for(const [k,v] of [...aliases].sort((a,b)=>b[0].length-a[0].length)){
     if(k&&take(k)){areas.push(...(regions[v]||[v]));labels.push(v)}
   }
   const group=take('for everyone')||take('for the group')||take('for our group')||take('for all of us');
   const cooked=take('cooked only')||take('fully cooked')||take('no raw fish')||take('no raw');
   if(cooked)labels.push('Cooked only');
   const terms=['tree nuts','fish sauce','shellfish','seafood','peanuts','peanut','nuts','gluten','dairy','milk','eggs','egg','wheat','soy','sesame','garlic','onion','onions','fish','shrimp','salmon','chicken','pork','beef','tofu','butter','cheese','cilantro','mushrooms','avocado','mango','ginger','lactose','cashews','almonds','spicy','coconut','rice','meat'];
   for(const term of terms){
     if(take(term+' free')||take(term+' allergy')||take(term+' intolerance')||take(term+' allergies'))avoid.push(term);
   }
   // Match a list only when explicitly introduced by an avoidance phrase.
   s=s.replace(/\b(?:without|no|avoid|avoiding|exclude|allergic to|cant eat|cannot eat|cant have|cannot have|hold the|free of) (.*?)(?= (?:in|near|around|for|with|serving|that|but) |$)/g,(_,tail)=>{
     let rem=' '+tail.trim()+' ';
     for(const t of terms)if(rem.includes(' '+t+' ')){
       rem=rem.replace(' '+t+' ',' ');avoid.push(t);
     }
     rem=rem.replace(/\b(or|and|any|the|please|no|without)\b/g,' ').trim();
     if(rem)avoid.push(rem);
     return ' ';
   });
   for(const term of ['vegan','vegetarian'])if(take(term))avoid.push(term);
   if(take('pad thai')){foods.push('pad thai');labels.push('Pad Thai')}
   for(const [k,v] of Object.entries(kinds))if(take(k)){
     cuisines.push(v);labels.push(k==='pho'?'Phở':k[0].toUpperCase()+k.slice(1));
   }
   if(group)labels.push('Everyone');
   const unique=[...new Set(avoid)];
   labels.push(...unique.map(x=>['vegan','vegetarian'].includes(x)?x:'Avoid '+x));
   for(const t of ['salmon','tofu','chicken','rice','noodles','beef','shrimp','tuna','avocado','cucumber','sashimi','ramen','wings','dumplings','curry','mushrooms','pork']){
     if(take(t)){foods.push(t);labels.push(t)}
   }
   const rest=s.trim().split(/ +/).filter(t=>t&&!join('a any are around at an and best can could dinner dining dish dishes eat eating find food for friendly get give has have i id if in is like looking lunch me my near of on options or our place places please recommend restaurant restaurants serve serves serving show some somewhere spots spot suggest table take that the to us want we where which with would you',t));
   const unsupported=rest.filter(t=>join('open now tonight today tomorrow late nearby within miles minutes km walk walking rated romantic cheap price budget date delivery cozy outdoor reservations',t)||/^\d+$/.test(t));
   const text=rest.filter(t=>!unsupported.includes(t));
   return {areas,cuisines,avoid:unique,cooked,foods,group,labels,text,unsupported};
 }
 function matches(p,q){
   if(q.areas.length&&!q.areas.includes(p.city))return false;
   if(q.cuisines.length&&!q.cuisines.includes(p.cuisine)&&!(p.cuisine===2&&q.cuisines.includes(0)))return false;
   const text=norm([p.name,p.area,p.city,...p.group.items.flatMap(x=>[x.dish,x.evidence])].join(' '));
   return q.text.every(t=>text.includes(t))&&(!q.foods.length||p.group.items.some(i=>q.foods.every(t=>norm(i.dish+' '+i.evidence).includes(t))));
 }
 return {regions,parse,matches,norm};
})();
if(typeof module!=='undefined')module.exports=DinnerSearch;
