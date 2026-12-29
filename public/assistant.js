// The model has no authority over eligibility. It can point only to a
// pre-screened option and one of the questions below.
const MenuAssistant=(()=>{
 const topics={
   sauces:'Which ingredients are in each sauce, glaze and dressing? Can they be left off before cooking?',
   broth:'What goes into the stock, soup base and seasonings, including packaged ingredients?',
   marinade:'Is anything brined, marinated or seasoned ahead of time? Can you start with a plain portion?',
   dairy:'Could you check for milk, butter, cream, cheese, whey and other dairy in the full recipe?',
   oil:'Which cooking fats and oils do you use? Is the fryer shared with other foods?',
   preparation:'Can the chef use a separate, clean surface, pan, knife and utensils for this order?',
   cooking:'Can you confirm the cooking method and whether all components can be cooked through?',
   sides:'What comes with this dish, including toppings, garnishes, condiments and sides?'
 };
 // Prioritize explicit preparation cues across the whole result set before
 // truncating to six. This is a preference, never a dietary check.
 const soups=/\b(broth|soup|pho|ramen|stew|consomme)\b/;
 function preference(q,search){
   const words=q.text.join(' ');
   if(/\b(not|avoid|without|no)\b/.test(words))return null;
   const hot=/\b(warm|steaming|warming)\b/.test(words);
   const cold=/\b(cold|chilled)\b/.test(words);
   if(hot&&cold)return null;
   const liquid=/\b(broth|soup|soupy)\b/.test(words);
   if(!hot&&!cold&&!liquid)return null;
   return item=>{
     const text=search.norm(item.dish+' '+item.evidence);
     const chilled=/\b(chilled|cold|sashimi|raw|iced)\b/.test(text);
     if(cold)return Number(chilled);
     if(chilled)return 0;
     if(soups.test(text))return 2;
     return Number(!liquid&&/\b(steamed|grilled|roasted|warm|hot|steaming|fried|baked)\b/.test(text));
   };
 }
 function choices(places,q,one,party,search,limit=6) {
   const rows=[],score=preference(q,search);
   for(const p of places){
     if(p.reviewIndex||p.unread||p.retired||p.group.conflicts||p.group.unknown)continue;
     if(!search.matches(p,{...q,text:[]}))continue;
     // Preserve the original search, full profile, notes and scope. Additional
     // requests can only narrow the already eligible choices for each diner.
     const guest=party.profile({name:'Menu search',avoid:q.avoid,cooked:q.cooked},'temporary');
     const members=p.group.diners.length?p.group.diners:[{person:null,
       choices:p.group.items.map(item=>({item,level:0}))}];
     const valid=members.map(({person,choices})=>({
       name:person?.name,
       items:choices.filter(x=>x.level===0&&party.check(x.item,guest).level===0&&
         search.hasFoods(x.item,q.foods)).map(x=>x.item)
     }));
     if(score)for(const d of valid)d.items=d.items.filter(score).sort((a,b)=>score(b)-score(a));
     if(valid.some(d=>!d.items.length))continue;
     const variants=one?Math.min(6,Math.max(...valid.map(d=>d.items.length))):1;
     for(let j=0;j<variants;j++){
       const orders=valid.map(d=>({name:d.name,item:d.items[j]||d.items[0]}));
       rows.push({p,orders,minimum:Math.min(...valid.map(d=>d.items.length)),total:valid.reduce((n,d)=>n+d.items.length,0)});
     }
     if(!score&&rows.length>=limit)break;
   }
   if(score){
     const fit=row=>Math.min(...row.orders.map(o=>score(o.item)));
     rows.sort((a,b)=>fit(b)-fit(a));
   }
   return rows.slice(0,limit);
 }
 function shortlist(places,q,party,search,cache){
   // Prefer the widest choice for the diner with the fewest options.
   const rows=[];
   for(const p of places){
     const key=p.group.items;
     if(!cache?.has(key)){
       const [match]=choices([p],q,false,party,search);
       if(cache)cache.set(key,match||null);
       if(match)rows.push(match);
     }else if(cache.get(key))rows.push({...cache.get(key),p});
   }
   return rows.sort((a,b)=>
     b.minimum-a.minimum||b.total-a.total||(a.p.km??Infinity)-(b.p.km??Infinity));
 }
 function packet(rows,request,job){
   const clean=s=>String(s).replace(/[<>{}|\u0000-\u001f]/g,' ').slice(0,175);
   return {kind:'rank',job,request:clean(request),topics:Object.keys(topics),
     candidates:rows.map(({orders})=>clean([...new Set(orders.map(({item})=>
       item.dish+' '+item.evidence.slice(0,58)))].join(' / ')))};
 }
 function accept(data,rows,job){
   return data.kind==='answer'&&data.job===job&&Number.isInteger(data.index)&&
     data.index>=0&&data.index<rows.length&&typeof data.topic==='string'&&Object.hasOwn(topics,data.topic);
 }
 function fallback(row){
   const s=row.orders.map(o=>o.item.dish+' '+o.item.evidence).join(' ');
   if(soups.test(s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()))return 'broth';
   if(/fried|tempura|crispy/i.test(s))return 'oil';
   if(/sauce|teriyaki|dressing|glaze/i.test(s))return 'sauces';
   if(/grill|steak|chicken/i.test(s))return 'marinade';
   return 'preparation';
 }
 return {choices,shortlist,packet,accept,topics,fallback};
})();
if(typeof module!=='undefined')module.exports=MenuAssistant;

