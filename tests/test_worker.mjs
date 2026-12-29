// Exercise orchestration with a fake inference engine; no network or model required.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {makeLines} from '../timing.js';
let messages=[],calls=[],mode='gpu-fails';
const fakeAPI={env:{backends:{onnx:{wasm:{}}}},pipeline:async(task,model,settings)=>{
  calls.push({task,model,device:settings.device,dtype:settings.dtype});
  if(mode==='gpu-fails'&&settings.device==='webgpu')throw Error('GPU unavailable');
  const pipe=async(samples,opts)=>{
    calls.push(opts);
    if(mode==='word-fails'&&opts.return_timestamps==='word')throw Error('unsupported alignment');
    return {chunks:[{text:' A',timestamp:[0,1]}]};
  };
  pipe.dispose=async()=>{};return pipe;
}};
const self={navigator:{gpu:{requestAdapter:async()=>({})}},postMessage:x=>messages.push(x)};
const src=fs.readFileSync(new URL('../worker.js',import.meta.url),'utf8').replace("import {makeLines} from './timing.js';",'').replace('await import(LIB)','fakeAPI');
vm.runInNewContext(src,{self,makeLines,fakeAPI,Number,Map,Error});
await self.onmessage({data:{type:'transcribe',model:'base',device:'auto',language:'en',timing:'word',samples:new Float32Array(32000)}});
assert.equal(calls[0].device,'webgpu');assert.equal(calls[1].device,'wasm');
assert.equal(calls[0].dtype.encoder_model,'fp32');assert.equal(calls[0].dtype.decoder_model_merged,'q4');assert.equal(calls[1].dtype,'q8');
assert.equal(messages.at(-1).type,'done');assert.equal(messages.at(-1).lines[0].words.length,1);
assert.equal(calls[2].language,'en');assert.equal(calls[2].return_timestamps,'word');
mode='word-fails';messages=[];
await self.onmessage({data:{type:'transcribe',model:'base',device:'wasm',language:'auto',timing:'word',samples:new Float32Array(32000)}});
assert.equal(messages.at(-1).type,'done');assert.equal(messages.at(-1).lines[0].words.length,0);assert.match(messages.at(-1).warning,/Word timing unavailable/);
messages=[];
await self.onmessage({data:{type:'prepare',model:'tiny',device:'wasm'}});
assert.equal(messages.at(-1).type,'prepared');
console.log('13 worker orchestration checks passed (mock engine).');
