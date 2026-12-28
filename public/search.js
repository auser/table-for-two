// A deterministic, local query parser. Never change someone's saved profile.
const DinnerSearch=(()=>{
 const south=['Mountain View','San Jose','Santa Clara','Sunnyvale','Milpitas','Campbell','Cupertino'];
 const peninsula=['Daly City','Colma','South San Francisco','San Bruno','Millbrae','Burlingame','Hillsborough','San Mateo','Foster City','Belmont','San Carlos','Redwood City','Redwood Shores','Atherton','Menlo Park','East Palo Alto','Palo Alto','Los Altos','Brisbane','Pacifica'];
 const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const join=(s,x)=>(' '+s+' ').includes(' '+x+' ');
 const regions={'South Bay':south,Peninsula:peninsula};
 const bayCities=[...south,...peninsula,'San Francisco','Oakland','Berkeley','Richmond','Alameda','Emeryville','Fremont','Hayward','Union City','Newark','Dublin','Pleasanton','Livermore','Walnut Creek','Concord','San Ramon','San Leandro','San Rafael','Sausalito','Mill Valley','Novato','Napa','Santa Rosa','Vallejo','Fairfield','Los Gatos','Saratoga','Morgan Hill','Gilroy','Half Moon Bay','Pacifica'];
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
   const names=[...new Set([...Object.keys(regions),...bayCities,...cities])];
   const aliases=new Map([...Object.entries(cityAliases),...names.map(n=>[norm(n),n])]);
   for(const [k,v] of [...aliases].sort((a,b)=>b[0].length-a[0].length)){
     if(k&&take(k)){areas.push(...(regions[v]||[v]));labels.push(v)}
   }
   if(areas.length){take('ca');take('california')}
   const group=['for everyone','for everybody','for the group','for our group','for the whole group','for all of us','for both of us','for our table','for us all','everyone can eat','everyone can have','we can all eat','we can both eat','our profiles','our restrictions'].some(take);
   if(group)s=s.replace(/\b(?:that|which|will|would|can|works?|suits?|fits?|matches?|accommodates?|meets?)\b/g,' ').replace(/ +/g,' ');
   // Relative pronouns do not identify a saved diner. Exclusions apply to all.
   s=s.replace(/\b(?:my partner|my friend|my spouse|one of us|the other|one person|someone|we|i|she|he|they|im) (?:is |am |are |has |have )?(?=allergic to |cant |cannot |avoids? |lactose |[a-z]+ allerg(?:y|ies) |vegan |vegetarian )/g,' ');
   s=' '+s.trim().replace(/ +/g,' ')+' ';
   const cooked=take('cooked only')||take('fully cooked')||take('no raw fish')||take('no raw');
   if(cooked)labels.push('Cooked only');
   const terms=['tree nuts','fish sauce','shellfish','seafood','peanuts','peanut','nuts','gluten','dairy','milk','eggs','egg','wheat','soy','sesame','garlic','onion','onions','fish','shrimp','salmon','chicken','pork','beef','tofu','butter','cheese','cilantro','mushrooms','avocado','mango','ginger','lactose','cashews','almonds','spicy','coconut','rice','meat'];
   for(const term of terms){
     if(take(term+' free')||take(term+' allergy')||take(term+' intolerance')||take(term+' intolerant')||take(term+' allergies'))avoid.push(term);
   }
   // Match a list only when explicitly introduced by an avoidance phrase.
   s=s.replace(/\b(?:without|no|avoids?|avoiding|exclude|allergic to|allergy to|sensitive to|dont eat|doesnt eat|must avoid|cant eat|cannot eat|cant have|cannot have|hold the|free of) (.*?)(?= (?:in|near|around|for|with|serving|that|but|sushi|japanese|thai|vietnamese|pho) |$)/g,(_,tail)=>{
     let rem=' '+tail.trim()+' ';
     for(const t of terms)if(rem.includes(' '+t+' ')){
       rem=rem.replace(' '+t+' ',' ');avoid.push(t);
     }
     rem=rem.replace(/\b(or|and|any|the|please|no|without)\b/g,' ').trim();
     if(rem)avoid.push(rem);
     return ' ';
   });
   for(const term of ['vegan','vegetarian'])if(take(term))avoid.push(term);
   if(take('pho ga')||take('chicken pho')){foods.push('chicken pho');labels.push('Chicken phở')}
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
   const rest=s.trim().split(/ +/).filter(t=>t&&!join('a am any are around at an and best can could dinner dining dish dishes eat eating find food for friendly get give has have i id im if in is like looking lunch me my near of on options or our place places please recommend restaurant restaurants serve serves serving show some somewhere spots spot suggest table take that the to us want we where which with would you',t));
   const unsupported=rest.filter(t=>join('open now tonight today tomorrow late nearby within miles minutes km walk walking rated romantic cheap price budget date delivery cozy outdoor reservations',t)||/^\d+$/.test(t));
   const text=rest.filter(t=>!unsupported.includes(t));
   return {areas,cuisines,avoid:unique,cooked,foods,group,labels,text,unsupported};
 }
 function hasFoods(i,foods){
   const text=norm(i.dish+' '+(i.evidence||''));
   return foods.every(t=>t==='chicken pho'
     ? i.type==='pho'||/\b(chicken pho|pho ga|pho chicken)\b/.test(text)
     : text.includes(t));
 }
 function matches(p,q){
   if(q.areas.length&&!q.areas.includes(p.city))return false;
   if(q.cuisines.length&&!q.cuisines.includes(p.cuisine)&&!(p.cuisine===2&&q.cuisines.includes(0))){
     if(!p.live||!q.cuisines.includes(2)||!(/\bsushi\b/i.test(p.name)||p.group.items.some(i=>/\b(sushi|nigiri|maki|sashimi)\b/i.test(i.dish+' '+i.evidence))))return false;
   }
   const text=norm([p.name,p.kind,p.area,p.city,...p.group.items.flatMap(x=>[x.dish,x.evidence])].join(' '));
   return q.text.every(t=>text.includes(t))&&(!q.foods.length||p.group.items.some(i=>hasFoods(i,q.foods)));
 }
 return {regions,bayCities,parse,matches,norm,hasFoods};
})();
if(typeof module!=='undefined')module.exports=DinnerSearch;
