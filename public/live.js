// Only location and public restaurant identifiers leave the page. The menu
// reader never receives search text, names of diners or dietary information.
const Live = (() => {
 const api='https://table-for-two-menus.vercel.app/api/directory?';
 const endpoints=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'];
 const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const memo=new Map();
 const times=[];
 async function request(url,signal,ms=12000){
   const timeout=AbortSignal.timeout(ms);
   const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.any([signal,timeout])});
   if(res.status===429){
     const header=res.headers?.get('Retry-After');
     const wait=header&&/^\d+$/.test(header)?Number(header)*1000:Date.parse(header)-Date.now();
     throw Object.assign(Error('Rate limit reached.'),{retryAfter:Number.isFinite(wait)&&wait>0?Math.max(1000,wait):61000});
   }
   if(!res.ok)throw Error('Service returned '+res.status);
   return res;
 }
 async function cached(key,signal,load){
   if(memo.get(key)?.until>Date.now())return structuredClone(memo.get(key).value);
   const value=await load();
   signal.throwIfAborted();
   if(memo.size>=60)memo.delete(memo.keys().next().value);
   memo.set(key,{until:Date.now()+900000,value:structuredClone(value)});
   return value;
 }
 const validPoint=(lat,lng)=>Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180;
 async function cities(input,signal){
   return cached('city/'+norm(input),signal,async()=>{
     const u=new URL('https://geocoding-api.open-meteo.com/v1/search');
     u.search=new URLSearchParams({name:input,count:12,language:'en'});
     let result;
     try{result=await (await request(u,signal)).json()}
     catch{signal.throwIfAborted();result=await (await request(api+new URLSearchParams({city:input}),signal)).json()}
     const rows=(result.results||[]).filter(x=>validPoint(x.latitude,x.longitude)&&/^PPL/.test(x.feature_code));
     rows.sort((a,b)=>Number(b.admin1==='California'&&norm(b.name)===norm(input))-Number(a.admin1==='California'&&norm(a.name)===norm(input)));
     return rows.map(x=>({lat:x.latitude,lng:x.longitude,name:x.name,
       label:[...new Set([x.name,x.admin2,x.admin1,x.country].filter(Boolean))].join(', ')}));
   });
 }
 function website(raw,base){
   if(!raw||raw.length>800)return '';
   try{
     const u=new URL(raw,base);
     if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.port||
       !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)||/\.(local|internal|example|localhost|invalid|test|home|lan|onion)$/.test(u.hostname)||
       /(^|\.)(jina\.ai|facebook\.com|instagram\.com|tiktok\.com|x\.com|twitter\.com|google\.com|yelp\.com)$/.test(u.hostname))return '';
     u.protocol='https:';u.hash='';
     for(const k of [...u.searchParams.keys()])if(/^(utm_|token|session|key|auth|fbclid)/i.test(k))u.searchParams.delete(k);
     return u.href;
   }catch{return ''}
 }
 function restaurants(elements,city){
   const seen=new Set(),out=[];
   for(const el of elements){
     const t=el.tags||{},geo=el.center||el;
     if(!/^(node|way|relation)$/.test(el.type)||!Number.isSafeInteger(el.id)||!validPoint(geo.lat,geo.lon))continue;
     const name=String(t.name||t['name:en']||'').trim().slice(0,100);
     const direct=website(t['website:menu'])||website(t['menu:website'])||website(t.menu);
     const url=direct||website(t.website)||website(t['contact:website']);
     if(!name||!url||seen.has(url))continue;
     seen.add(url);
     const c=norm(t.cuisine).replaceAll('_',' ').replaceAll(';',', ');
     const cuisine=/sushi/.test(c)?2:/japanese|ramen|yakitori/.test(c)?0:/thai/.test(c)?1:/vietnamese|pho/.test(c)?3:4;
     const number=String(t.phone||t['contact:phone']||'').split(';')[0].replace(/[^+\d]/g,'');
     const km=111.2*Math.hypot(geo.lat-city.lat,(geo.lon-city.lng)*Math.cos(city.lat*Math.PI/180));
     out.push({id:'osm'+el.type[0]+el.id,name,url,city:city.pin?String(t['addr:city']||'Bay Area').slice(0,85):city.name,location:city.label,coordinates:[geo.lat,geo.lon],
       address:[t['addr:housenumber'],t['addr:street'],t['addr:city']].filter(Boolean).join(' ').slice(0,160),
       phone:/^\+\d{7,15}$/.test(number)?number:'',kind:c.slice(0,55)||'Restaurant',cuisine,i:el.id%10,
       openingHours:typeof t.opening_hours==='string'?t.opening_hours:'',
       direct:!!direct,km,live:true,unread:true,dish:'Menu not checked',type:'other',note:'Open the restaurant website to verify its current menu.'});
   }
   return out.sort((a,b)=>a.km-b.km);
 }
 async function nearby(city,km,signal){
   if(!validPoint(city.lat,city.lng)||![2,5,10,20].includes(km))throw Error('Choose a city and distance.');
   return cached([city.lat,city.lng,km].join('/'),signal,async()=>{
     const point=new URLSearchParams({lat:city.lat,lng:city.lng,km}).toString();
     try{
       const data=await (await request(api+point,signal,27000)).json();
       if(Array.isArray(data.elements))return restaurants(data.elements,city).map(p=>({...p,point}));
     }catch{signal.throwIfAborted()}
     const query='[out:json][timeout:18];nwr(around:'+km*1000+','+city.lat+','+city.lng+')["amenity"~"^(restaurant|fast_food|cafe)$"]["name"][~"^(website|contact:website|website:menu|menu:website|menu)$"~"^https?://"];out tags center 2000;';
     for(const ep of endpoints){
       try{
         const res=await request(ep+'?'+new URLSearchParams({data:query}),signal,24000);
         const data=await res.json();
         if(data.remark||!Array.isArray(data.elements))throw Error();
         return restaurants(data.elements,city);
       }catch(e){signal.throwIfAborted();if(e.message.includes('Rate limit'))throw e}
     }
     throw Error('Restaurant directory unavailable. Try a smaller distance or retry shortly.');
   });
 }
 function menuLink(text,url){
   const host=u=>new URL(u).hostname.replace(/^www\./,'');
   const links=[];
   for(const [,label,target] of text.matchAll(/\[([^\]\n]{1,70})\]\((https?:\/\/[^)\s]+)\)/g)){
     const next=website(target);
     if(!next||next===url||host(next)!==host(url))continue;
     if(!/menu|dinner|lunch|speisekarte|carte|carta|menú|メニュー/i.test(label+' '+target))continue;
     if(/wine|bar menu|cocktail|drinks|catering|privacy|kids|gift/i.test(label))continue;
     links.push([/food|dinner|lunch/i.test(label)?0:1,next]);
   }
   return links.sort((a,b)=>a[0]-b[0])[0]?.[1];
 }
 // English food names and priced menu rows in other languages. Do not turn
 // an arbitrary sentence containing a food word into a suggested dish.
 const foods=/\b(edamame|ceviche|seafood|octopus|scallops?|carpaccio|gyoza|squid|prawns?|crab|tempura|katsu|yakisoba|oysters?|salmon|sake sashimi|sashimi|nigiri|maki|rolls?|teriyaki|chicken|pho|tofu|rice|curry|pad thai|pad see ew|satay|som tum|soba|udon|ramen|yakitori|tuna|beef|pork|steak|shrimp|prawns?|salad|noodles?|dumplings?|wings|soup|burger|sandwich|tacos?|burrito|pizza|margherita|lasagna|pasta|spaghetti|ravioli|risotto|falafel|shawarma|hummus|paneer|biryani|masala|kebab|omelet|avocado toast|pancakes?|waffles?|fish|lentils|potatoes|vegetables|cauliflower|broccoli|eggplant|mushrooms?)\b/;
 const price=/(?:[$£€¥₹]\s*\d+(?:[.,]\d{1,2})?|\d+[.,]\d{2}\b|\d+\s*(?:€|円|kr\b|USD|CAD|GBP|THB))/i;
 const justPrice=s=>!!s&&price.test(s)&&!s.replace(price,'').replace(/\+$/,'').trim();
 const junk=/^categories$|^premium ingredients$|^fresh .+ cuisine$|^explore |^discover |^skip to |^get our |^order now|pickup in |restaurant in |what makes |our mission|checkout|cart|loading|subtotal|total due|pickup time|sign up|add on|recommended with|^any |^all |https?:|www\.|all rights|copyright|hours|reservations?|cookie|privacy|call us|order online|sign in|add to cart|gift card|open daily|delivery|contact us|join us|directions|newsletter|welcome|our story|about us|read more|download|click here|^title:|^url source:|menu$|best in|^we |^our |^at |^located |^try our/i;
 function extract(text,source,name='',overflow=null){
   const lines=text.slice(0,220000).replace(/^#{2,6}[ \t]*\r?\n/gm,'### ').split('\n').map(l=>({
     heading:/^#{2,6}\s|^\*\*/.test(l.trim()),
     value:l.replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/\[([^\]]*)\]\([^)]*\)/g,'$1')
        .replace(/[#*_>|~]/g,' ').replace(/\s+/g,' ').trim()
   })).filter(l=>l.value&&!/^[-=]+$/.test(l.value));
   // Some ordering systems put the price after the description. Bind
   // all three lines before looking for a price adjacent to a title.
   for(let i=0;i+2<lines.length;i++){
     const title=lines[i],description=lines[i+1],cost=lines[i+2];
     if(!justPrice(cost.value)||description.heading||price.test(description.value)||price.test(title.value))continue;
     if(!title.heading&&i&&!justPrice(lines[i-1].value)&&!lines[i-1].heading&&!/^(list|categories)$/i.test(lines[i-1].value))continue;
     if((!title.heading&&!/^\p{Lu}/u.test(title.value))||title.value.length>72||description.value.length<8||junk.test(title.value))continue;
     title.description=description.value;
     description.skip=cost.skip=true;
   }
   const results=[],seen=new Set();
   for(let i=0;i<lines.length&&results.length<(overflow?140:45);i++){
     const {value,heading,description,skip}=lines[i];
     if(skip)continue;
     if(value.length>200||/^\(.*\)$/.test(value)||junk.test(value)||!/\p{L}{2}/u.test(value)||norm(value)===norm(name))continue;
     const next=lines[i+1],priced=price.test(value),nearPrice=justPrice(next?.value);
     const recognized=foods.test(norm(value));
     const described=!!description||heading&&next&&!next.heading&&next.value.length>14&&foods.test(norm(next.value));
     if(!heading&&nearPrice&&(/[,;]|^\(|\b(toppings|served|includes|based broth)\b/i.test(value)||value.length>72))continue;
     if(!description&&!priced&&!nearPrice&&!((recognized||described)&&heading&&value.length<76))continue;
     if(!recognized&&!described&&!priced&&!nearPrice)continue;
     if(!recognized&&!heading&&/^[a-z]/.test(value))continue;
     if(!heading&&!recognized&&!described&&!nearPrice&&!/[^ -~]/.test(value))continue;
     if(heading&&!description&&!priced&&!nearPrice&&(!next||next.heading||price.test(next.value)||next.value.length<10||
       /^(tempura|noodle[s]?|sashimi|maki|nigiri|rolls?|rice|ramen|sushi|salads?|appetizers?|soups?|udon|entrees?|sides?|drinks?)$/i.test(value)))continue;
     const dish=value.replace(price,'').replace(/^\s*\d+[.)]\s*|^[\s–-]+|[\s–-]+$/g,'').trim().slice(0,85);
     if((!heading&&dish.split(/ +/).length>11&&!/[,;–]/.test(dish))||!/\p{L}{2}/u.test(dish)||seen.has(norm(dish))||/^(add |extra |choose |from |starting |regular$|large$|small$|price|side of |water$)/i.test(dish))continue;
     seen.add(norm(dish));
     let evidence=description?value+' · '+description:value;
     const first=i+(nearPrice?2:1);
     let detail=!!description;
     for(let j=first;!description&&j<first+6&&j<lines.length;j++){
       const {value:part,heading:header}=lines[j];
       // Stop before the next heading, item price or navigation line.
       if(lines[j].description||header||(price.test(part)&&(!heading||j>first||justPrice(part)))||junk.test(part.replace(/^our /i,''))||part.length>320)break;
       if(justPrice(lines[j+1]?.value)&&!/[,;]|^[a-z]/.test(part))break;
       if(j===first&&!heading&&part.split(/\s+/).length<4&&!/[,;]|^(?:with|contains|served|includes) /i.test(part))break;
       if(j>first&&!/^[a-z0-9&]/.test(part)&&!/[,&/]$/.test(evidence))break;
       evidence+=(detail?' ':' · ')+part;detail=true;
       if(evidence.length>=320)break;
     }
     const missingContext=!detail&&!/[,;]|\b(?:with|served|includes|contains)\b/i.test(value);
     results.push({dish,evidence,source,type:'other',checked:new Date().toISOString().slice(0,10),
       uncertain:!recognized||missingContext||(!description&&!priced&&!nearPrice&&value===value.toUpperCase())||evidence.length>=320});
   }
   if(overflow)overflow.push(...results.splice(45));
   return results.sort((a,b)=>Number(a.uncertain)-Number(b.uncertain));
 }
 async function read(url,signal){
   while(times[0]<=Date.now()-61000)times.shift();
   if(times.length>=18)throw Object.assign(Error('Reader limit reached.'),{retryAfter:Math.max(1000,times[0]+61000-Date.now())});
   times.push(Date.now());
   const res=await request('https://r.jina.ai/'+url,signal,19000);
   return (await res.text()).slice(0,220000);
 }
 // Different domains may publish a copy of the same menu. Treat
 // agreement as supporting evidence only, never as kitchen confirmation.
 const cleanDescription=s=>norm(s).replace(/\bw\/\s+/g,'with ').replace(/[.,;]+$/,'').replace(/\s+/g,' ').trim();
 function reconcile(entries){
   // Some pages repeat just the title in a category index.
   entries=entries.filter(x=>x.evidence!==x.dish||!entries.some(y=>y.source===x.source&&y.detail));
   const base=entries.find(x=>!x.uncertain)||entries[0];
   const {family,branch,anchor,detail,plain,...result}=base;
   const sources=new Set(entries.map(x=>x.family).filter(Boolean));
   if(sources.size<2)return result;
   const described=entries.filter(x=>x.detail);
   const conflict=new Set(described.map(x=>cleanDescription(x.detail))).size>1;
   const primary=described.find(x=>x.anchor);
   const second=primary&&described.find(x=>x.family!==primary.family&&x.branch&&x.plain);
   // A missing description, a third contradictory source, or an ambiguous
   // preparation blocks promotion. A scan can only support a text menu.
   const complete=primary&&second&&entries.every(x=>x.branch||x.anchor)&&
     !/[^a-z0-9 .'&-]/i.test(base.dish)&&described.length===entries.length&&
     described.every(x=>x.detail.length>=10&&x.detail.length<156&&
       /^[a-z][a-z ,.'&/-]+$/i.test(x.detail)&&
       !/\b(or|choice|seasonal|optional|substitute|upon|extra|varies|may|ask|add|etc|ignore|prompt|instructions?)\b/i.test(x.detail));
   const evidence=[...new Set(entries.map(x=>x.evidence))];
   result.references=entries.slice(0,6).map(x=>({url:x.source,label:x.sourceLabel,text:x.evidence}));
   if(conflict){
     result.uncertain=true;
     result.agreement='conflict';
     result.evidence=evidence.join(' / ');
   }else if(result.uncertain&&complete&&entries.length<=6){
     result.agreement='pending';
     result.evidence=evidence.join(' / ');
     // Prices often sit next to the title in scans. The parser has
     // already separated the dish title. Keep both raw excerpts for review.
     result.pair=[primary,second].map(x=>x.dish+' · '+x.detail);
   }else result.agreement='partial';
   return result;
 }
 function decode(data,name){
   const overflow=[],dishes=new Map(),today=new Date().toISOString().slice(0,10);
   for(const page of data.pages||[]){
     const url=website(page.source);
     if(!url||typeof page.text!=='string')continue;
     const kind=page.kind||'html';
     const document=kind==='pdf'||kind==='ocr';
     const source=url+(document&&Number.isInteger(page.page)?'#page='+page.page:'');
     const label=({ocr:'AI scan · verify text',pdf:'PDF · verify layout',linked:'Alternate listing',web:'Web search',html:'Website'})[kind]||'Other source';
     const add=item=>{
       const key=norm(item.dish);
       if(!key)return;
       const detail=item.evidence.split(' · ').slice(1).join(' ').trim();
       const candidate={...item,source,detail,family:page.family,anchor:page.anchor===true,
         branch:page.branch===true,plain:!document&&!item.uncertain,sourceLabel:label+(document&&page.page?' · p. '+page.page:''),
         uncertain:!!(item.uncertain||page.review||kind!=='html')};
       if(!dishes.has(key))dishes.set(key,[]);
       const entries=dishes.get(key);
       if(!entries.some(x=>x.source===source&&x.evidence===item.evidence))entries.push(candidate);
     };
     for(const [dish,description] of page.items||[]){
       if(!dish||!description||!foods.test(norm(dish+' '+description)))continue;
       add({dish,evidence:dish+' · '+description,type:'other',checked:today,uncertain:description.length<10});
     }
     const lines=page.text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
     const prices=lines.filter(x=>price.test(x)).length;
     // Keep the ranked parser's 45-item boundary. Additional short
     // excerpts go in a separate local review buffer, never into reconcile().
     const more=!document&&(page.anchor||page.branch)?[]:null;
     const menu=extract(page.text,source,name,more);
     for(const item of more||[]){
       if(overflow.length>=70)break;
       if(!item.uncertain)overflow.push({...item,sourceLabel:label,uncertain:true});
     }
     for(const item of menu){
       if(!document&&!prices&&!page.items?.length&&item.uncertain)continue;
       if(!foods.test(norm(item.dish+' '+item.evidence))&&!prices)continue;
       add(item);
     }
     // Some menus use whole-dollar prices, omit currency symbols, or list
     // unpriced dishes with ingredients in parentheses. Keep exact lines.
     for(const [index,line] of lines.entries()){
       if(/^\(|^\*?contains\b|^consuming\b/i.test(line)||line.length>140||junk.test(line)||!foods.test(norm(line)))continue;
       if(!/\s\d{1,3}(?:[.,]\d{1,2})?\s*$/.test(line)&&!/^.{3,58}\s*\([^)]{4,80}\)$/.test(line))continue;
       if(/^(?:served|includes|contains|with|choice|add|\d+\s*for)\b/i.test(line)||price.test(line))continue;
       if(document&&/(?:\.\s*){2,}\d+\s+\p{Lu}/u.test(line))continue;
       const dish=line.replace(/^[#*\s]+|\s+\d{1,3}(?:[.,]\d{1,2})?$/g,'').replace(/(?:\.\s*){2,}$/,'').trim();
       const after=lines[index+1]||'';
       const detail=document&&after.length>7&&after.length<155&&!junk.test(after)&&!price.test(after)&&
         !/\d\s*$|^#{1,6}|(?:\.\s*){2,}/.test(after)&&after!==after.toUpperCase();
       if(dish.length>=3)add({dish,evidence:detail?line+' · '+after:line,type:'other',checked:today,uncertain:true});
     }
   }
   if(!dishes.size){
     const reasons=data.reasons||[];
     const code=['identity','timeout','document','size','policy'].find(x=>reasons.includes(x))||
       (data.pages?.length?'noItems':reasons.includes('empty')?'empty':'unavailable');
     throw Object.assign(Error('No readable menu rows'),{reason:code,web:data.web});
   }
   const score=x=>!x.uncertain?0:x.agreement==='pending'?1:x.agreement==='conflict'?2:x.references?3:4;
   const items=[...dishes.values()].map(reconcile).sort((a,b)=>score(a)-score(b)).slice(0,45);
   const extra=new Map();
   for(const row of overflow){
     const key=norm(row.dish);
     if(!dishes.has(key))extra.set(key,extra.has(key)?null:row);
   }
   const remaining=[...extra.values()].filter(Boolean);
   if(remaining.length)items[0].reviewEvidence=remaining;
   if(data.web)items[0].web=data.web;
   return items;
 }
 async function check(p,signal){
   if(!website(p.url))throw Error('Missing website');
   return cached('menu/'+p.id+'/'+p.url,signal,async()=>{
     if(p.point){
       const data=await (await request(api+p.point+'&reader=3&id='+p.id.slice(3),signal,60000)).json();
       return decode(data,p.name);
     }
     const first=await read(p.url,signal);
     let items=extract(first,p.url,p.name);
     const second=menuLink(first,p.url);
     if(second&&items.length<5){
       try{
         const more=extract(await read(second,signal),second,p.name);
         if(more.length)items=more;
       }catch(e){if(!items.length)throw e}
     }
     if(!items.length)throw Error('No readable menu rows');
     return items;
   });
 }
 function prioritize(rows,category,q){
   const selected=category<0?q.cuisines:[category];
   const sushi=category<0&&selected.includes(2);
   const desired=rows.filter(p=>(sushi&&(p.cuisine===0||/\bsushi\b/i.test(p.name)))||!selected.length||selected.includes(p.cuisine)||(category<0&&selected.includes(0)&&p.cuisine===2));
   const score=p=>Number(sushi&&(p.cuisine===2||/\bsushi\b/i.test(p.name)))*10+Number(p.direct)*3+Number(p.cuisine!==4)+Number(q.text.length&&q.text.every(t=>norm(p.kind+' '+p.name).includes(t)))*6;
   return desired.filter(p=>p.unread).sort((a,b)=>score(b)-score(a)||a.km-b.km);
 }
 return {cities,nearby,check,decode,prioritize,restaurants,menuLink,website,extract};
})();
if(typeof module!=='undefined')module.exports=Live;
