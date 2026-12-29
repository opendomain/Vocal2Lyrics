import assert from 'node:assert/strict';
import {separate,wavHeader,crc32,zip,BINS,RATE} from '../stems.js';
const tone=(length,hz,gain)=>Float32Array.from({length},(_,i)=>gain*Math.sin(2*Math.PI*hz*i/RATE));
const run=async(left,right,names,estimate)=>{
  const parts={}, seen=[];
  const outputs=await separate({left,right,names,estimate,write:(n,s)=>(parts[n]??=[]).push(s),progress:p=>seen.push(p)});
  assert.equal(seen.at(-1),1);assert.ok(seen.every((p,i)=>!i||p>=seen[i-1]));
  return {outputs,audio:Object.fromEntries(Object.entries(parts).map(([n,p])=>{const all=new Int16Array(p.reduce((a,b)=>a+b.length,0));let o=0;for(const x of p){all.set(x,o);o+=x.length}return [n,all]}))};
};
const error=(got,want)=>{let e=0,s=0;for(let i=0;i<got.length;i++){e+=(got[i]/32767-want(i))**2;s+=want(i)**2}return 10*Math.log10(s/Math.max(e,1e-20))};
// Whatever the networks say, the stems must add back up to the song: any length, edges included.
let seed=1;const noise=()=>{seed=seed*16807%2147483647;return seed/2147483647-.5};
for(const [length,quiet] of [[1],[700],[3000],[44100],[44100*13+77],[44100*3,true]]){
  // The quiet case is faint noise and clicks after a loud tone, which the filter alone would drop.
  const level=i=>quiet&&i>44100?.004:.5, left=Float32Array.from({length},(_,i)=>i%9000===0&&quiet?.05:noise()*level(i)+(quiet&&i<44100?.8*Math.sin(i/9):0)), right=left.map((x,i)=>x*.8+noise()*level(i)*.2);
  const {outputs,audio}=await run(left,right,['vocals'],async(_,m)=>m.map((x,i)=>x*(i%3?.3:.8)));
  assert.deepEqual(outputs,['vocals','instrumental']);
  for(const n of outputs)assert.equal(audio[n].length,2*length);
  let worst=0;for(let i=0;i<2*length;i++)worst=Math.max(worst,Math.abs((audio.vocals[i]+audio.instrumental[i])/32767-(i%2?right:left)[i>>1]));
  assert.ok(worst<.0002,'length '+length+' differs by '+worst);
}
// Given ideal estimates, a low and a high instrument at different pan positions come apart.
const length=RATE*15, low=tone(length,220,.3), high=tone(length,3000,.2), split=Math.round(1000*4096/RATE);
const band=(m,frames,keep)=>m.map((x,i)=>keep(Math.floor(i/frames)%BINS)?x:0);
const {audio}=await run(low.map((x,i)=>x+high[i]*.3),low.map((x,i)=>x*.5+high[i]),['bass','other'],async(n,m,frames)=>band(m,frames,f=>n==='bass'?f<split:f>=split));
assert.ok(error(audio.bass,i=>low[i>>1]*(i%2?.5:1))>40);
assert.ok(error(audio.other,i=>high[i>>1]*(i%2?1:.3))>40);
await assert.rejects(separate({left:new Float32Array(0),right:new Float32Array(0),names:['vocals']}));
// Files.
const wav=new DataView(wavHeader(400));
assert.equal(wav.getUint32(4,true),436);assert.equal(wav.getUint32(24,true),44100);assert.equal(wav.getUint32(28,true),176400);assert.equal(wav.getUint32(40,true),400);
const text=s=>new TextEncoder().encode(s);
assert.equal(crc32(text('123456789')),0xCBF43926);assert.equal(crc32(text('6789'),crc32(text('12345'))),0xCBF43926);
const files=[new File(['hello'],'Song – vocals.wav'),new File(['123456789'],'b.wav')];
const bytes=new Uint8Array(await (await zip(files,new Date(2026,11,28,10,20,30))).arrayBuffer()), view=new DataView(bytes.buffer), end=bytes.length-22;
assert.equal(view.getUint32(end,true),0x06054b50);assert.equal(view.getUint16(end+10,true),2);
let entry=view.getUint32(end+16,true);
for(const file of files){
  assert.equal(view.getUint32(entry,true),0x02014b50);
  const size=view.getUint32(entry+24,true), nameLength=view.getUint16(entry+28,true), local=view.getUint32(entry+42,true);
  assert.equal(new TextDecoder().decode(bytes.subarray(entry+46,entry+46+nameLength)),file.name);
  assert.equal(view.getUint32(local,true),0x04034b50);assert.equal(view.getUint32(local+14,true),view.getUint32(entry+16,true));
  assert.equal(new TextDecoder().decode(bytes.subarray(local+30+nameLength,local+30+nameLength+size)),await file.text());
  entry+=46+nameLength;
}
console.log('Stem separation, WAV and ZIP checks passed.');
