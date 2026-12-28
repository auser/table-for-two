// Local analysis of short public menu excerpts. Unknowns never imply clearance.
function analyze(place, profile) {
  const clean = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const text = ' '+clean(place.evidence || '')+' ';
  const options = Object.values(profile?.foods||{}).flatMap(s=>s.split('·')).map(s=>clean(s)).filter(Boolean);
  const has = x => (x==='pepper'?text.replace(/\bbell pepper\b/g,' '):text).includes(' '+x+' ');
  const list = new Set(options);
  const aliases = {
    'raw and cooked salmon':['salmon'], 'jasmine white rice':['jasmine rice','white jasmine rice'],
    'chicken thighs':['chicken thigh'], 'chicken pho':['pho ga','chicken pho'],
    'chopped bell peppers':['chopped bell pepper']
  };
  const hits=options.filter(k=>[k,...(aliases[k]||[])].some(has));
  const terms = ['mango','mint','almonds','cashew','edamame','coconut','fish sauce','chili','dressing','peanut','spices','koji','cabbage','garlic','lemongrass','butter','ghee','cream','creamy','milk','buttermilk','yogurt','cheese','whey','casein','dairy','onion','onions','scallions','scallion','ginger','sugar','vinegar','oil','curry','soy','sauce','tare','glaze','miso','mayo','wasabi','sesame','spicy','smoked','stock','broth','noodles','noodle','rice','basil','zucchini','krachai','bell pepper','bell peppers','tuna','yellowtail','shrimp','tofu','cilantro','fried','marinated','scallops','lemon','lime','peanuts','cashews','teriyaki','ponzu','honey','bacon','beef','egg','chicken','pork','salmon','carrots','cucumber','avocado','salt','pepper'];
  const flags=terms.filter(t=>has(t)&&!hits.some(h=>[h,...(aliases[h]||[])].some(a=>has(a)&&(' '+a+' ').includes(' '+t+' '))));
  const dairy=/\b(milk|dairy|butter|buttermilk|cream|creamy|ghee|yogurt|cheese|whey|casein|parmesan|lactose|milkfat)\b/.test(text.replace(/\b(?:coconut|soy|oat|almond|rice) (?:milk|cream)\b/g,' '));
  const needed={grill:['raw and cooked salmon','salt'],thai:['raw and cooked salmon','jasmine white rice'],skewer:['chicken thighs','salt'],raw:['raw and cooked salmon'],pho:['chicken pho','chicken thighs']}[place.type]||[];
  const missing=profile?needed.filter(t=>!list.has(t)&&!(aliases[t]||[]).some(a=>list.has(a))):[];
  return {hits,flags,dairy,missing};
}
if(typeof module!=='undefined')module.exports=analyze;
