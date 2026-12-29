import {makeLines} from './timing.js';
const LIB='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
// The 8-bit (q8) weights can produce gibberish on WebGPU without raising an error, so the CPU
// fallback never runs. Use full-precision encoder and 4-bit decoder weights on the GPU instead.
const DTYPE={wasm:'q8',webgpu:{encoder_model:'fp32',decoder_model_merged:'q4'}};
let engine=null, engineKey='', api=null, busy=false;
const send=(type,payload={})=>self.postMessage({type,...payload});
const progress=(message,percent=null)=>send('progress',{message,percent});
async function load(model,device){
  const key=model+':'+device;
  if(engine&&engineKey===key)return engine;
  if(engine){const old=engine;engine=null;engineKey='';try{await old.dispose()}catch{}}
  if(!api){
    progress('Loading AI runtime…');
    api=await import(LIB);
    api.env.allowLocalModels=false;
    api.env.useBrowserCache=true;
    // GitHub Pages does not normally provide cross-origin isolation.
    api.env.backends.onnx.wasm.numThreads=1;
  }
  progress('Loading '+model+' on '+(device==='webgpu'?'GPU':'CPU')+'…');
  const files=new Map();
  engine=await api.pipeline('automatic-speech-recognition','Xenova/whisper-'+model,{
    device,dtype:DTYPE[device],
    progress_callback:p=>{
      if(p.status==='progress'&&Number.isFinite(p.progress)){
        files.set(p.file,p.progress);
        const values=[...files.values()];
        progress('Downloading '+(p.file||'model files')+' · '+Math.round(p.progress)+'%',values.reduce((a,b)=>a+b,0)/values.length);
      }else if(p.status==='ready')progress('AI model loaded',100);
    }
  });
  engineKey=key;return engine;
}
async function preferredDevice(choice){
  if(choice==='wasm'||!self.navigator?.gpu)return 'wasm';
  try{return await self.navigator.gpu.requestAdapter()?'webgpu':'wasm'}catch{return 'wasm'}
}
self.onmessage=async ({data:d})=>{
  if(busy)return;
  busy=true;
  try{
    if(!['tiny','base','small'].includes(d.model))throw Error('Unknown model');
    let device=await preferredDevice(d.device);
    let result;
    let wordMode=d.timing==='word';
    const duration=d.samples?.length/16000;
    async function perform(){
      const pipe=await load(d.model,device);
      if(d.type==='prepare')return;
      const options={chunk_length_s:30,stride_length_s:5,return_timestamps:wordMode?'word':true,task:'transcribe'};
      if(d.language!=='auto')options.language=d.language;
      progress('Transcribing in your browser on '+(device==='webgpu'?'GPU':'CPU')+'…');
      result=await pipe(d.samples,options);
    }
    try{await perform()}
    catch(err){
      if(device==='webgpu'){
        progress('GPU failed; retrying with CPU…');device='wasm';
        try{await perform()}catch(cpuError){
          if(d.type!=='transcribe'||!wordMode)throw cpuError;
          wordMode=false;progress('Word timing failed; retrying with line timing…');await perform();
        }
      }else if(d.type==='transcribe'&&wordMode&&engine){
        wordMode=false;progress('Word timing failed; retrying with line timing…');await perform();
      }else throw err;
    }
    if(d.type==='prepare'){send('prepared',{device,model:d.model});return}
    const {lines,warning}=makeLines(result,duration,wordMode);
    send('done',{device,model:d.model,language:d.language==='auto'?'':d.language,duration,lines,warning:[d.timing==='word'&&!wordMode?'Word timing unavailable; line timing was used.':'',warning].filter(Boolean).join(' ')});
  }catch(error){send('error',{message:error?.message||String(error)})}
  finally{busy=false}
};
