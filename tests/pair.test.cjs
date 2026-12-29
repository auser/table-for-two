const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Live=require('../public/live');
const Party=require('../public/party');
const MenuAssistant=require('../public/assistant');
const Search=require('../public/search');
const root=path.resolve(__dirname,'../public/ai-runtime/pairs-v1');
const weights=path.join(root,'onnx/model_quint8_avx2.onnx');

function entries(second){
  return Live.decode({pages:[
    {source:'https://example.org/menu.pdf',family:'example.org',kind:'ocr',anchor:true,
      text:'Edamame 5.5\nBoiled soy beans'},
    {source:'https://orders.org/menu',family:'orders.org',kind:'linked',branch:true,
      text:'Edamame\n'+second+'\n$5.50'}
  ]})[0];
}
test('prices are separated from comparison inputs while contradictory ingredients block comparison',()=>{
  const item=entries('boiled soy beans');
  assert.equal(item.agreement,'pending');
  assert.match(item.references[0].text,/5\.5/);
  assert.deepEqual(item.pair,['Edamame · Boiled soy beans','Edamame · boiled soy beans']);
  for(const detail of ['Boiled soy beans with butter','Boiled soy beans without salt','Boiled soy beans and cream']){
    const conflict=entries(detail);
    assert.equal(conflict.agreement,'conflict');
    assert.equal(conflict.pair,undefined);
    assert(conflict.uncertain);
  }
});

test('real TinyBERT inference and two-diner ranking with staged assets',async t=>{
  if(!fs.existsSync(weights)&&!process.env.GITHUB_ACTIONS)return t.skip('Run npm run prepare-ai to stage the model');
  const ort=await import('onnxruntime-web/wasm');
  const {comparator,tokenizer}=await import('../public/pair-model.mjs');
  const vocab=fs.readFileSync(path.join(root,'vocab.txt'),'utf8');
  const encode=tokenizer(vocab);
  assert.deepEqual(encode('Rice.'),[5785,1012]);
  assert.equal(encode('fish '.repeat(97)),null);
  ort.env.wasm.numThreads=1;
  const session=await ort.InferenceSession.create(fs.readFileSync(weights),{executionProviders:['wasm']});
  t.after(()=>session.release());
  const compare=comparator(ort,session,vocab);
  const item=entries('boiled soy beans');
  const guests=[Party.profile({avoid:'dairy'},'one'),Party.profile({avoid:'peanuts'},'two')];
  function ranked(diners){
    const place={...item,city:'Mountain View',name:'Example',cuisine:2,group:Party.compare(item,diners)};
    return MenuAssistant.shortlist([place],Search.parse('sushi in Mountain View'),Party,Search);
  }
  assert.equal(ranked(guests).length,0);
  const response=await compare(item.pair);
  assert.equal(response.verdict,'match');
  assert(response.similarity>=0.90);
  item.agreement=response.verdict;item.uncertain=false;
  assert.equal(ranked(guests).length,1);
  for(const profile of [{avoid:'soy'},{allergies:'milk'},{contact:'avoid'},{foods:{menu:'rice'}}]){
    assert.equal(ranked([...guests,Party.profile(profile,'three')]).length,0);
  }
  for(const pair of [['Salmon with rice','Deep fried tofu'],['Rice',''],['Rice','Rice 🍚']])
    assert.equal((await compare(pair)).verdict,'review');
});
