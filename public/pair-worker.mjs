import * as ort from './ai-runtime/pairs-v1/ort.wasm.min.mjs';
import {comparator} from './pair-model.mjs?v=1';

const root=new URL('./ai-runtime/pairs-v1/',import.meta.url);
ort.env.wasm.numThreads=1;
ort.env.wasm.wasmPaths=root.href;
let compare;
async function asset(path){
  const response=await fetch(new URL(path,root),{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error('Missing model asset');
  return response;
}
async function initialize(){
  const [weights,vocab]=await Promise.all([
    asset('onnx/model_quint8_avx2.onnx').then(r=>r.arrayBuffer()),
    asset('vocab.txt').then(r=>r.text())
  ]);
  const session=await ort.InferenceSession.create(new Uint8Array(weights),{executionProviders:['wasm']});
  return comparator(ort,session,vocab);
}
self.onmessage=async({data})=>{
  const {pair,job}=data;
  try{
    if(!compare){compare=await initialize();postMessage({kind:'ready',job})}
    const result=await compare(pair);
    postMessage({kind:'comparison',job,...result});
  }catch{
    postMessage({kind:'failed',job});
  }
};
