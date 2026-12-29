// Stem separation worker. Networks: Open-Unmix UMX-HQ (MIT, Inria) as ONNX files.
import {separate,wavHeader,BINS} from './stems.js';
const ORT='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.wasm.min.mjs';
const MODELS={
  vocals:{revision:'e06097d3193a4c3168b5ddd2a479a680b1176c16',bytes:35623512,sha256:'f27742bb52b24cb039614dc76d0764e279df3eb2a9d6daa82c6daee3369ec747'},
  drums:{revision:'47785d6b58acbda9a4db7f37f63703ac512e45aa',bytes:35623507,sha256:'471628e1e48138a634f962a89f622929980cf5485ed0a4e6e648e9dfcd1145d9'},
  bass:{revision:'1e980d2915fe2c822925b2608d6d8e815d8d90e2',bytes:35623502,sha256:'8931033f04666fdcf300d610579351d74275a6c55dd4346009290c844033726f'},
  other:{revision:'5b743f7c74e1949ab43ba12077b357850bc75754',bytes:35623507,sha256:'fe62c1d8fb8326c7e68540a675dfa186a2b131f763fb41050ea5e9a9859eb76e'},
};
const progress=(message,percent=null)=>self.postMessage({type:'progress',message,percent});
const hex=buffer=>[...new Uint8Array(buffer)].map(b=>b.toString(16).padStart(2,'0')).join('');
// Fetch one network, checking it before it is cached for offline use.
async function weights(name,label) {
  const {revision,bytes,sha256}=MODELS[name], url='https://huggingface.co/MixDirective/open-unmix-umxhq-'+name+'-onnx/resolve/'+revision+'/model.onnx';
  const cache=await caches.open('vocal2lyrics-stem-models-v1').catch(()=>null), saved=await cache?.match(url);
  if(saved)return new Uint8Array(await saved.arrayBuffer());
  const response=await fetch(url);if(!response.ok)throw Error('Could not download the '+name+' model ('+response.status+')');
  const data=new Uint8Array(bytes), reader=response.body.getReader();let loaded=0;
  for(;;){
    const {done,value}=await reader.read();if(done)break;
    if(loaded+value.length>bytes)throw Error('The '+name+' model download was not the expected file');
    data.set(value,loaded);loaded+=value.length;progress('Downloading '+label+' · '+Math.round(loaded/bytes*100)+'%',loaded/bytes*100);
  }
  if(loaded!==bytes||hex(await crypto.subtle.digest('SHA-256',data))!==sha256)throw Error('The '+name+' model download was incomplete');
  // A full disk or private window only means downloading again next time.
  try{await cache?.put(url,new Response(data))}catch{}
  return data;
}
self.onmessage=async ({data:{left,right,names}})=>{
  try{
    progress('Loading separation engine…');
    const ort=await import(ORT);
    ort.env.wasm.numThreads=1; // GitHub Pages does not provide cross-origin isolation.
    const sessions={};
    for(const [i,name] of names.entries()){
      const data=await weights(name,name+' model'+(names.length>1?' ('+(i+1)+' of '+names.length+')':''));
      progress('Loading '+name+' model…');
      sessions[name]=await ort.InferenceSession.create(data,{executionProviders:['wasm'],enableCpuMemArena:false,enableMemPattern:false});
    }
    progress('Separating stems · 0%',0);
    const parts={}, began=performance.now();
    const outputs=await separate({left,right,names,
      estimate:async(name,magnitude,frames)=>{
        const session=sessions[name], input=new ort.Tensor('float32',magnitude,[1,2,BINS,frames]);
        const output=(await session.run({[session.inputNames[0]]:input}))[session.outputNames[0]], data=output.data;
        output.dispose();return data;
      },
      // Blobs can live on disk, so finished audio does not fill memory.
      write:(name,samples)=>{(parts[name]??=[]).push(new Blob([samples]))},
      progress:done=>{
        const left=(performance.now()-began)/1000*(1-done)/done;
        progress('Separating stems · '+Math.round(done*100)+'%'+(done>.05&&left>=5?' · about '+(left<90?Math.ceil(left/5)*5+' seconds':Math.round(left/60)+' minutes')+' left':''),done*100);
      }});
    self.postMessage({type:'stems',stems:outputs.map(name=>({name,blob:new Blob([wavHeader(parts[name].reduce((n,p)=>n+p.size,0)),...parts[name]],{type:'audio/wav'})}))});
  }catch(error){self.postMessage({type:'error',message:error?.message||String(error)})}
};
