// The model is a similarity veto, not an ingredient classifier. The caller
// must independently verify site identity, dish, ingredient text and profiles.
export const minimumSimilarity=0.90;
export function tokenizer(vocabulary){
  const vocab=new Map(vocabulary.split(/\r?\n/).map((word,id)=>[word,id]));
  if(vocab.get('[CLS]')!==101||vocab.get('[SEP]')!==102)throw Error('Invalid vocabulary');
  // BasicTokenizer + longest-match WordPiece for the limited English menu
  // alphabet accepted by Live. Do not truncate, or mask missing text with UNK.
  return text=>{
    if(typeof text!=='string'||!text.trim()||text.length>320||/[^\x20-\x7e·]/.test(text))return null;
    const ids=[];
    for(let word of text.toLowerCase().match(/[a-z0-9]+|[^a-z0-9 ]/g)){
      let prefix='';
      while(word){
        let n=word.length;
        while(n&&!vocab.has(prefix+word.slice(0,n)))n--;
        if(!n)return null;
        ids.push(vocab.get(prefix+word.slice(0,n)));
        prefix='##';word=word.slice(n);
      }
    }
    return ids.length>0&&ids.length<=96?ids:null;
  };
}

export function comparator(ort,session,vocabulary){
  const encode=tokenizer(vocabulary);
  async function score(a,b){
    const tokens=[101,...a,102,...b,102];
    const tensor=values=>new ort.Tensor('int64',BigInt64Array.from(values,BigInt),[1,tokens.length]);
    const {logits}=await session.run({
      input_ids:tensor(tokens),
      token_type_ids:tensor(tokens.map((_,i)=>Number(i>=a.length+2))),
      attention_mask:tensor(tokens.map(()=>1))
    });
    if(logits?.data?.length!==1||!Number.isFinite(logits.data[0]))throw Error('Invalid model output');
    return 1/(1+Math.exp(-logits.data[0]));
  }
  return async pair=>{
    if(!Array.isArray(pair)||pair.length!==2)throw Error('Invalid pair');
    const [a,b]=pair.map(encode);
    if(!a||!b)return {verdict:'review',similarity:null};
    // Cross-encoders can be sensitive to which excerpt comes first.
    let similarity=await score(a,b);
    if(pair[0]!==pair[1])similarity=Math.min(similarity,await score(b,a));
    return {similarity,verdict:similarity>=minimumSimilarity?'match':'review'};
  };
}
