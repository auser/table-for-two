const dishSearch = typeof module!=="undefined" ? require("./search.js") : DinnerSearch;
const analyzeDish = typeof module!=="undefined" ? require("./analyze.js") : analyze;
// Everything here runs on the user's device. Menu terms are leads, never clearance.
const Party = (() => {
  const groups = {
    dairy: 'milk|buttery|butter|buttermilk|cream|ghee|cheesy|cheese|yogurt|yoghurt|whey|casein|caseinate|lactose|parmesan|mozzarella|paneer|dairy|curd|milkfat|creamy',
    eggs: 'eggs?|mayo|mayonnaise|aioli|meringue|custard|albumen|omelette|omelet|tamago',
    peanuts: 'peanuts?|groundnuts?|arachis',
    'tree nuts': 'tree nuts?|almonds?|walnuts?|cashews?|pecans?|pistachios?|hazelnuts?|macadamias?|brazil nuts?|pine nuts?|praline|marzipan',
    soy: 'soy|soya|soybeans?|tofu|miso|tempeh|edamame|shoyu|tamari|bean curd',
    sesame: 'sesame|tahini|benne|goma',
    fish: 'fish|salmon|tuna|anchov(y|ies)|albacore|amberjack|monkfish|bonito|dashi|cod|halibut|trout|eel|yellowtail|tilapia|mackerel|sardines?|snapper|hamachi|unagi|saba|maguro',
    shellfish: 'shellfish|shrimps?|prawns?|crabs?|lobsters?|clams?|mussels?|oysters?|scallops?|squid|calamari|octopus|crawfish|crayfish|krill',
    wheat: 'wheat|flour|spelt|semolina|bulgur|durum|farro|seitan|couscous|udon|panko|bread(ed)?|tempura|wonton|ramen',
    gluten: 'gluten|barley|rye|malt|beer',
    meat: 'meat|pork|beef|chicken|veal|bacon|duck|lamb|steak|ham|chashu|tonkotsu|turkey|brisket|chorizo|sausage|lard|gelatin|prosciutto|poultry|pepperoni|salami',
    raw: 'raw|sashimi|nigiri|tartare|poke|ceviche|carpaccio'
  };
  groups.onion='onions?|shallots?|scallions?';
  groups.seafood = groups.fish+'|'+groups.shellfish;
  groups.gluten += '|'+groups.wheat;
  groups.vegetarian = [groups.meat,groups.fish,groups.shellfish].join('|');
  groups.vegan = [groups.vegetarian,groups.dairy,groups.eggs,'honey'].join('|');
  const aliases={milk:'dairy',lactose:'dairy',egg:'eggs',peanut:'peanuts','tree nut':'tree nuts', 'milk products':'dairy', 'onions':'onion','shrimps':'shrimp','cashews':'cashew',soya:'soy',nuts:'tree nuts'};
  const caution={
    dairy:'sauce|mash(ed)?|pastry|pesto|naan|curry|gratin|dressing|brioche',
    eggs:'noodles?|batter|pasta|fried|dressing|tempura',
    peanuts:'satay|pad thai|nuts?|praline|curry',
    'tree nuts':'pesto|nuts?|curry|baklava',
    gluten:'sauce|soy|noodles?|fried|pasta|dumplings?|wrap|bread|pizza|tortilla|burger',
    soy:'sauce|marinated|teriyaki|tare|ponzu|glaze',
    fish:'seafood|broth|pho|stock|curry|soup|sushi|sashimi|caesar|kimchi',
    shellfish:'broth|seafood|curry|tempura|sushi|sashimi',
    sesame:'hummus|falafel|bun|dressing|za atar|sushi|bagel',
    vegetarian:'seafood|stock|broth|soup|sauce|curry|pho|kimchi'
  };
  caution.wheat=caution.gluten;
  caution.vegan=caution.vegetarian+'|'+caution.dairy+'|'+caution.eggs;
  const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const split=s=>[...new Set(String(s||'').split(/[,;\n·]+/).map(t=>t.trim()).filter(Boolean))];
  const words=text=>' '+normalize(text)+' ';
  const match=(s,pattern)=>pattern&&new RegExp(' (?:'+pattern+') ').test(s);
  const labelList=Object.keys(groups).filter(k=>!['raw','meat'].includes(k));
  function profile(data,id) {
    if(!data || typeof data!=='object') throw Error('Invalid profile');
    const foods=data.foods??{};
    if(Array.isArray(foods)||typeof foods!=='object'||Object.values(foods).some(x=>typeof x!=='string'))
      throw Error('Invalid food list');
    const avoid=split(data.avoid);
    if(data.noDairy&&!avoid.some(s=>normalize(s)==='dairy'))avoid.unshift('Dairy');
    return {id, name:String(data.name||'My food list').slice(0,40),foods,
      allergies:split(data.allergies).join(', '),avoid:avoid.join(', '),cooked:!!data.cooked,
      contact:['avoid','shared'].includes(data.contact)?data.contact:'unsure',
      exclude:Array.isArray(data.exclude)?data.exclude.filter(t=>typeof t==='string'):[],
      active:data.active!==false,version:1};
  }
  function migrate(s){
    if(!Array.isArray(s.people)){
      s.people=[];
      if(s.profile||s.cooked||s.exclude?.length||s.contact==='avoid'||s.contact==='shared'){
        s.people.push(profile({...s.profile,cooked:s.cooked,exclude:s.exclude,contact:s.contact},'original'));
      }
      delete s.profile;
    }
    return s;
  }
  // Symbols and short codes vary between menus. Never infer that a code
  // means "free from" (or the opposite) without a verified menu legend.
  function codes(item){
    const source=[item.dish,item.evidence].filter(Boolean).join('·');
    return [...new Set(Array.from(source.matchAll(/(?:\(|\[)\s*([a-zA-Z]{1,5}(?:\s*[,/+& -]\s*[a-zA-Z]{1,5})*)\s*(?:\)|\])|(?:^|\s)([A-Z]{1,3}(?:[,/+][A-Z]{1,3})*)(?=\s*$|[·|])/g),
      m=>m[1]||m[2]).filter(k=>!['USD','CAD','EUR','GBP'].includes(k)))];
  }
  function check(item,person) {
    const s=words([item.dish,item.evidence,item.type==='raw'?'raw':''].join(' '));
    const conflict=[],questions=[];
    const markers=codes(item);
    if(markers.length)questions.push('Verify menu code with the kitchen · '+markers.join(', '));
    const avoid=split([person.allergies,person.avoid,person.cooked?'raw':''].join(','));
    for (const term of avoid){
      const name=normalize(term), group=aliases[name]||name;
      if(!name)continue;
      const exact=s.includes(' '+name+' ')||s.includes(' '+name+'s ')||s.includes(' '+group+' ')||s.includes(' '+group+'s ');
      if(exact || (Object.hasOwn(groups,group)&&match(s,groups[group])) || (name==='nuts'&&match(s,groups.peanuts)))conflict.push(term);
      else if(Object.hasOwn(caution,group)&&match(s,caution[group]))questions.push(term);
    }
    if(person.exclude?.includes(item.type))conflict.push('Excluded request');
    // An allowlist is stricter than an avoid list. Check the proposed order as
    // well as the excerpt. An unrecognized component still needs kitchen review.
    const limited=Object.values(person.foods||{}).some(x=>x.trim());
    const evaluation=analyzeDish({...item,evidence:[item.dish,item.evidence].join(' ')},person);
    const missing=limited?evaluation.missing:[];
    if(limited&&(!evaluation.hits.length||missing.length||evaluation.flags.length)){
      questions.push(...missing.map(x=>'Not listed · '+x),...evaluation.flags);
      if(!evaluation.hits.length||missing.length)conflict.push('Outside food list');
    }
    if(limited && item.type!=='other'){
      const approved=Object.values(person.foods).flatMap(split).map(normalize);
      const rest=approved.sort((a,b)=>b.length-a.length).reduce((text,x)=>x?text.replaceAll(' '+x+' ',' '):text,s)
        .replace(/\b(raw|broiled|steamed|grilled|plain|lightly|cooked|or|and|with|sashimi|shioyaki|skewers?|confirm|service|organic|momo|pieces?|two|of|served|as|[0-9]+)\b/g,' ');
      const unknown=rest.split(/ +/).filter(x=>x&&!(x==='salted'&&approved.includes('salt'))&&
        !((x==='salmon'||x==='sake')&&approved.includes('raw and cooked salmon'))&&
        !(x==='sake'&&approved.includes('salmon'))&&!approved.includes(x));
      if(unknown.length)questions.push('Confirm all components');
    }
    if(item.agreement==='match'&&(limited||person.allergies||person.contact==='avoid'))
      questions.push('Cross-checked listing only. Confirm with the kitchen');
    if(item.uncertain)questions.push(item.agreement==='conflict'?'Menu descriptions differ':'Check incomplete or unfamiliar menu text');
    if(!item.evidence?.trim())questions.push('No menu description');
    if(limited&&item.type==='other'&&!Object.values(person.foods).flatMap(split).map(normalize).includes(normalize(item.dish)))
      questions.push('Confirm all components');
    const level=conflict.length?2:questions.length?1:0;
    return {item,level,conflict,questions:[...new Set(questions)],hits:evaluation.hits};
  }
  function compare(place,people,wanted=[]){
    const items=[{dish:place.dish,uncertain:place.uncertain,sourceLabel:place.sourceLabel,references:place.references,agreement:place.agreement,type:place.type,evidence:place.evidence,source:place.source||place.url,checked:place.checked},...(place.options||[])];
    const diners=people.filter(p=>p.active).map(person=>{
      const choices=items.map(item=>{
        const result=check(item,person);
        if(wanted.length&&!dishSearch.hasFoods(item,wanted)){
          result.questions.push('Different dish from search');
          result.level=Math.max(result.level,1);
        }
        return result;
      }).sort((a,b)=>a.level-b.level||
        a.questions.length-b.questions.length||b.hits.length-a.hits.length);
      return {person,choices,best:choices[0]};
    });
    const count=level=>diners.filter(x=>x.best.level===level).length;
    return {diners,items,leads:count(0),unknown:count(1),conflicts:count(2)};
  }
  function scope(p){
    return JSON.stringify([p.group.diners.map(d=>[d.person.id,d.person.version,d.person.cooked,d.best.item.dish,d.person.filterKey]).sort(),
      p.group.items.map(i=>[i.dish,i.evidence])]);
  }
  function call(p,checks=[]){
    const lines=p.group.diners.map(({person,best},i)=>{
      const line=['Guest '+(i+1)+'.'];
      if(person.cooked)line.push('Fully cooked food only.');
      if(person.allergies)line.push('Food allergies — '+person.allergies+'.');
      if(person.avoid)line.push('Dietary requests and exclusions — '+person.avoid+'.');
      if(Object.keys(person.foods).length)line.push('We have a limited food list and need to check every ingredient.');
      const review=checks.find(x=>x.id===person.id);
      if(review)line.push('Could we ask about '+review.item.dish+'? '+review.question);
      else line.push(best.level!==0?'Can the chef suggest a different dish?':'Could you review '+best.item.dish+' with us?');
      if(person.contact==='avoid'||person.allergies)line.push('Can you prevent cross-contact, including shared oil, surfaces and utensils?');
      return line.join(' ');
    });
    return ['Hi! We’re considering '+p.name+' for '+lines.length+(lines.length===1?' person.':' people.')+' Can we speak with the chef about these requests?',...lines,
      'Please confirm the full recipe for each dish, including sauces, marinades, stock and cooking fats. How is the equipment shared? Please tell us if anything is uncertain.'].join('\n\n');
  }
  return {profile,migrate,check,compare,scope,call,split,normalize,labelList,codes};
})();
if(typeof module!=='undefined')module.exports=Party;
