// This module only reads the original choices. A review is never a menu item,
// a new group score, a substitute ingredient, or a kitchen confirmation.
const KitchenReview=(()=>{
 const party=typeof module==='undefined'?Party:require('./party');
 const search=typeof module==='undefined'?DinnerSearch:require('./search');
 const normal=party.normalize;
 const prompts={
   raw:'Can you serve only the fish as sashimi, uncured and unseasoned, with no rice, sauce or garnish?',
   grill:'Can you start with an unmarinated portion and cook it through without butter, oil, glaze, lemon or sides?',
   skewer:'Can you verify the cut of chicken and make a fully cooked skewer from scratch, without marinade, sauce or shared brushes?',
   other:'Can you prepare just this item, without any oils, seasonings, toppings or sides?'
 };
 function inspect(choice,person,q){
   const {item,level,hits}=choice;
   if(level!==1||!hits.length||!item.evidence||!/^https:\/\//.test(item.source)||
     !search.hasFoods(item,q.foods)||item.agreement&&item.agreement!=='match')return;
   if(/scan|pdf/i.test(item.sourceLabel)||/\.pdf(?:$|[?#])/i.test(item.source)||item.evidence.length>=200)return;
   const title=normal(item.dish),line=normal(item.evidence);
   if(/\b(no|without|except|substitute|not|imitation|alternative|unavailable|assorted|mixed|bento|platter)\b/.test(line))return;
   // Match the whole excerpt. A hit on salt, a garnish or the word
   // "salmon" inside a mixed platter is insufficient.
   let kind,base;
   const context=title+' '+line;
   if(/\bsalmon\b/.test(line)&&/\bsashimi\b/.test(context)){
     kind='raw';base='salmon';
   }else if(/\bsalmon\b/.test(line)&&/\b(shioyaki|grilled|broiled|steamed)\b/.test(line)){
     kind='grill';base='salmon';
   }else if(/\bchicken thighs?\b/.test(context)&&/\bthighs?\b/.test(line)){
     kind='skewer';base='chicken thigh';
   }else{
     // A literal single-food entry can also be checked on an incomplete menu.
     const food=hits.find(h=>h===title&&h===line);
     if(!food||/\b(salt|pepper|sauce|oil|stock|broth|soup|pho|pesto|marsala|tacos|dumplings|curry)\b/.test(food))return;
     kind='other';base=food;
   }
   const listed=hits.some(h=>h===base||base==='salmon'&&h==='raw and cooked salmon'||
     base==='chicken thigh'&&h==='chicken thighs');
   if(!listed||person.exclude?.includes(kind)||person.cooked&&(kind==='raw'||kind==='other'))return;
   // Recheck implied categories (raw, chicken, salt) against explicit exclusions.
   const salted=/\b(salt|salted|shioyaki)\b/.test(context);
   const implied=base+(salted?' salt':'')+(kind==='raw'?' raw':'');
   if(party.check({...item,dish:item.dish+' '+implied,type:kind},person).level===2)return;
   if(kind!=='other'){
     const rest=context.replace(/\bteriyaki or shioyaki lightly salted and served with lemon\b/g,' ')
       .replace(/\bthigh salt sauce\b/g,' ')
       .replace(/\b\d+ *(?:pcs?|pieces?)?\b/g,' ')
       .replace(/\b(fresh|plain|sliced|pieces?|appetizer|served|salted|lightly|salt|with|and|only)\b/g,' ');
     const allowed={raw:/\b(sake|wild|king|salmon|sashimi|raw)\b/g,
       grill:/\b(salmon|fillet|filet|broiled|steamed|cooked|grilled|shioyaki|pepper)\b/g,
       skewer:/\b(chicken|thighs?|skewers?|grilled|yakitori)\b/g};
     if(rest.replace(allowed[kind],' ').trim())return;
     if(/\b(sauce|teriyaki)\b/.test(context)&&!/(salt\s*\/\s*sauce|teriyaki or shioyaki)/i.test(item.evidence))return;
   }
   return {item,kind,question:prompts[kind],issues:choice.questions};
 }
 function find(p,q,blocked){
   if(blocked||p.retired||p.unread||!p.group.unknown||p.group.conflicts)return;
   const checks=[];
   for(const d of p.group.diners){
     if(!d.best.level)continue;
     // No dietary restrictions on this diner. A thin listing still needs
     // confirmation but cannot be the basis for another diner's request.
     if(!d.person.avoid&&!d.person.allergies&&!d.person.cooked&&!d.person.exclude?.length&&
       !Object.values(d.person.foods).some(Boolean))continue;
     let check;
     for(const choice of d.choices){
       check=inspect(choice,d.person,q);
       if(check)break;
     }
     if(!check)return;
     checks.push({...check,name:d.person.name,id:d.person.id});
   }
   if(checks.length)return {p,checks};
 }
 function listing(r){
   return {...r,source:r.url,type:'other',i:r.cuisine,uncertain:true,reviewOnly:true,reviewIndex:true,
     sourceLabel:(r.thirdParty?'Delivery listing':'Restaurant menu')+(r.fresh?'':' · Saved excerpt'),
     note:'Check availability at this branch. This listing cannot be used to rank a restaurant.'};
 }
 return {find,listing};
})();
if(typeof module!=='undefined')module.exports=KitchenReview;
