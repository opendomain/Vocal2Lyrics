// Split a song into stems with Open-Unmix (UMX-HQ): spectrogram, one network per stem, a
// multichannel Wiener filter (as in Open-Unmix and norbert), then back to audio. The song is
// processed in blocks and written as it goes, so memory use does not grow with stem count.
export const RATE=44100, BINS=2049;
const N=4096, HOP=1024, CORE=512, CONTEXT=128; // Frames kept per block, and extra on each side.
const WINDOW=Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/N));
const COS=Float64Array.from({length:N/2},(_,i)=>Math.cos(2*Math.PI*i/N));
const SIN=Float64Array.from({length:N/2},(_,i)=>Math.sin(2*Math.PI*i/N));
const REVERSED=Uint16Array.from({length:N},(_,i)=>{let r=0;for(let b=1;b<N;b*=2)r=r*2+(i&b?1:0);return r});
// In-place forward transform. Swapping the arguments gives the inverse, times N.
function fft(re,im) {
  for(let i=0;i<N;i++){const j=REVERSED[i];if(j>i){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
  for(let size=2;size<=N;size*=2){
    const half=size/2, step=N/size;
    for(let start=0;start<N;start+=size)for(let a=start,t=0;a<start+half;a++,t+=step){
      const b=a+half, c=COS[t], s=SIN[t], xr=re[b]*c+im[b]*s, xi=im[b]*c-re[b]*s;
      re[b]=re[a]-xr;im[b]=im[a]-xi;re[a]+=xr;im[a]+=xi;
    }
  }
}
function reflect(i,length) {
  if(length===1)return 0;
  const period=2*(length-1);i=((i%period)+period)%period;
  return i<length?i:period-i;
}
const re=new Float64Array(N), im=new Float64Array(N);
// Spectra of frames [from, from+T), laid out [channel][bin][frame] like the networks' input.
function analyse(left,right,from,T) {
  const size=BINS*T, Xr=new Float32Array(2*size), Xi=new Float32Array(2*size), magnitude=new Float32Array(2*size);
  for(let t=0;t<T;t++){
    const origin=(from+t)*HOP-N/2, inside=origin>=0&&origin+N<=left.length;
    // Both real channels share one complex transform and are separated by symmetry.
    for(let i=0;i<N;i++){const j=inside?origin+i:reflect(origin+i,left.length);re[i]=left[j]*WINDOW[i];im[i]=right[j]*WINDOW[i]}
    fft(re,im);
    for(let f=0,p=t;f<BINS;f++,p+=T){
      const m=(N-f)%N, q=p+size;
      Xr[p]=(re[f]+re[m])/2;Xi[p]=(im[f]-im[m])/2;Xr[q]=(im[f]+im[m])/2;Xi[q]=(re[m]-re[f])/2;
      magnitude[p]=Math.hypot(Xr[p],Xi[p]);magnitude[q]=Math.hypot(Xr[q],Xi[q]);
    }
  }
  return {Xr,Xi,magnitude};
}
// One expectation-maximisation pass on stereo spectra. Each source starts as its estimated
// magnitude with the song's phase; its spatial covariance then shares every bin between the
// sources so that together they add up to the song. Keeps frames [skip, skip+count).
function wiener({Xr,Xi,magnitude},T,estimates,residual,skip,count) {
  const size=BINS*T, S=estimates.length+(residual?1:0), EPS=1e-10, LOAD=1e-5;
  let peak=0;for(let i=0;i<magnitude.length;i++)if(magnitude[i]>peak)peak=magnitude[i];
  const scale=1/Math.max(1,peak/10);
  const y=new Float64Array(S*4*T), v=new Float64Array(S*T), R=new Float64Array(S*4);
  const out=Array.from({length:S},()=>new Float32Array(4*BINS*count));
  for(let f=0;f<BINS;f++){
    const base=f*T;
    for(let c=0;c<2;c++)for(let t=0,p=base+c*size;t<T;t++,p++){
      const m=magnitude[p], pr=m>0?Xr[p]/m:1, pi=m>0?Xi[p]/m:0;
      let rest=m*scale;
      for(let j=0;j<estimates.length;j++){const a=estimates[j][p]*scale, q=(j*4+c*2)*T+t;y[q]=a*pr;y[q+T]=a*pi;rest-=a}
      if(residual){const q=((S-1)*4+c*2)*T+t;y[q]=rest*pr;y[q+T]=rest*pi}
    }
    for(let j=0;j<S;j++){
      const b=j*4*T;let total=EPS, r00=0, r11=0, rr=0, ri=0;
      for(let t=0;t<T;t++){
        const ar=y[b+t], ai=y[b+T+t], br=y[b+2*T+t], bi=y[b+3*T+t], aa=ar*ar+ai*ai, bb=br*br+bi*bi;
        total+=v[j*T+t]=(aa+bb)/2;r00+=aa;r11+=bb;rr+=ar*br+ai*bi;ri+=ai*br-ar*bi;
      }
      R[j*4]=r00/total;R[j*4+1]=rr/total;R[j*4+2]=ri/total;R[j*4+3]=r11/total;
    }
    for(let k=0;k<count;k++){
      const t=skip+k, p=base+t, q=p+size;
      let a=LOAD, d=LOAD, br=0, bi=0;
      for(let j=0;j<S;j++){const w=v[j*T+t];a+=w*R[j*4];br+=w*R[j*4+1];bi+=w*R[j*4+2];d+=w*R[j*4+3]}
      const g=1/(a*d-br*br-bi*bi), lr=Xr[p], li=Xi[p], rr=Xr[q], ri=Xi[q];
      const w0r=(d*lr-br*rr+bi*ri)*g, w0i=(d*li-br*ri-bi*rr)*g, w1r=(a*rr-br*lr-bi*li)*g, w1i=(a*ri-br*li+bi*lr)*g;
      let e0=lr, e1=li, e2=rr, e3=ri;const z=f*count+k, plane=BINS*count;
      for(let j=0;j<S;j++){
        const w=v[j*T+t], r00=w*R[j*4], xr=w*R[j*4+1], xi=w*R[j*4+2], r11=w*R[j*4+3], o=out[j];
        e0-=o[z]=r00*w0r+xr*w1r-xi*w1i;e1-=o[z+plane]=r00*w0i+xr*w1i+xi*w1r;
        e2-=o[z+2*plane]=xr*w0r+xi*w0i+r11*w1r;e3-=o[z+3*plane]=xr*w0i-xi*w0r+r11*w1i;
      }
      // The filter fades out very quiet bins; the last stem takes what is left so nothing is lost.
      const o=out[S-1];o[z]+=e0;o[z+plane]+=e1;o[z+2*plane]+=e2;o[z+3*plane]+=e3;
    }
  }
  return out;
}
// Add frames of one stem to its overlap buffers.
function synthesise(spectrum,count,left,right) {
  const plane=BINS*count;
  for(let t=0;t<count;t++){
    for(let f=0,p=t;f<BINS;f++,p+=count){
      const edge=f===0||f===N/2, lr=spectrum[p], li=edge?0:spectrum[p+plane], rr=spectrum[p+2*plane], ri=edge?0:spectrum[p+3*plane];
      re[f]=lr-ri;im[f]=li+rr;
      if(!edge){re[N-f]=lr+ri;im[N-f]=rr-li}
    }
    fft(im,re);
    for(let i=0,o=t*HOP;i<N;i++,o++){left[o]+=re[i]*WINDOW[i]/N;right[o]+=im[i]*WINDOW[i]/N}
  }
}
const pcm=x=>Math.max(-32768,Math.min(32767,Math.round(x*32767)));
// left, right: 44.1 kHz samples. names: stems that have a network; a single one is paired with
// everything else as 'instrumental'. estimate(name,magnitude,frames) resolves to magnitudes in
// the same layout. write(name,samples) receives consecutive interleaved 16-bit stereo.
export async function separate({left,right,names,estimate,write,progress=()=>{}}) {
  const length=left.length;if(!length||right.length!==length)throw Error('The song is empty.');
  const residual=names.length===1, outputs=residual?[...names,'instrumental']:names;
  const total=1+Math.floor(length/HOP), span=CORE*HOP+N;
  const buffers=outputs.map(()=>[new Float64Array(span),new Float64Array(span)]), envelope=new Float64Array(span);
  for(let start=0;start<total;start+=CORE){
    const count=Math.min(CORE,total-start), from=Math.max(0,start-CONTEXT), T=Math.min(total,start+count+CONTEXT)-from;
    const mix=analyse(left,right,from,T), estimates=[];
    for(const [i,name] of names.entries()){
      estimates.push(await estimate(name,mix.magnitude,T));
      progress((start+count*(i+1)/(names.length+1))/total);
    }
    const spectra=wiener(mix,T,estimates,residual,start-from,count);
    for(let t=0;t<count;t++)for(let i=0;i<N;i++)envelope[t*HOP+i]+=WINDOW[i]*WINDOW[i];
    // Samples before the next block's first frame are final.
    const origin=start*HOP-N/2, last=start+count>=total, end=last?length:origin+count*HOP, first=Math.max(0,origin);
    outputs.forEach((name,s)=>{
      const [l,r]=buffers[s], samples=new Int16Array(2*Math.max(0,end-first));
      synthesise(spectra[s],count,l,r);
      for(let i=first-origin,o=0;o<samples.length;i++){const e=envelope[i]>1e-8?envelope[i]:1;samples[o++]=pcm(l[i]/e);samples[o++]=pcm(r[i]/e)}
      if(samples.length)write(name,samples);
    });
    for(const b of [...buffers.flat(),envelope]){b.copyWithin(0,count*HOP);b.fill(0,span-count*HOP)}
    progress((start+count)/total);
  }
  return outputs;
}
export function wavHeader(bytes,rate=RATE,channels=2) {
  const h=new DataView(new ArrayBuffer(44)), text=(o,s)=>[...s].forEach((c,i)=>h.setUint8(o+i,c.charCodeAt(0)));
  text(0,'RIFF');h.setUint32(4,36+bytes,true);text(8,'WAVEfmt ');h.setUint32(16,16,true);h.setUint16(20,1,true);h.setUint16(22,channels,true);
  h.setUint32(24,rate,true);h.setUint32(28,rate*channels*2,true);h.setUint16(32,channels*2,true);h.setUint16(34,16,true);text(36,'data');h.setUint32(40,bytes,true);
  return h.buffer;
}
const CRC=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^(n>>>1):n>>>1;return n});
export function crc32(bytes,crc=0) {
  crc=~crc;for(let i=0;i<bytes.length;i++)crc=CRC[(crc^bytes[i])&255]^(crc>>>8);
  return ~crc>>>0;
}
// Uncompressed ZIP (audio barely compresses) built from blobs without loading them whole.
export async function zip(files,date=new Date()) {
  const time=date.getHours()<<11|date.getMinutes()<<5|date.getSeconds()>>1, day=(date.getFullYear()-1980)<<9|(date.getMonth()+1)<<5|date.getDate();
  const parts=[], directory=[];let offset=0, listed=0;
  for(const file of files){
    let crc=0;const slice=4<<20;
    for(let o=0;o<file.size;o+=slice)crc=crc32(new Uint8Array(await file.slice(o,o+slice).arrayBuffer()),crc);
    const name=new TextEncoder().encode(file.name);
    // Fields shared by the local and central headers; flag 0x800 marks UTF-8 names.
    const fields=h=>o=>{h.setUint16(o,20,true);h.setUint16(o+2,0x800,true);h.setUint16(o+4,0,true);h.setUint16(o+6,time,true);h.setUint16(o+8,day,true);h.setUint32(o+10,crc,true);h.setUint32(o+14,file.size,true);h.setUint32(o+18,file.size,true);h.setUint16(o+22,name.length,true)};
    const local=new DataView(new ArrayBuffer(30));local.setUint32(0,0x04034b50,true);fields(local)(4);
    const central=new DataView(new ArrayBuffer(46));central.setUint32(0,0x02014b50,true);central.setUint16(4,20,true);fields(central)(6);central.setUint32(42,offset,true);
    parts.push(local.buffer,name,file);directory.push(central.buffer,name);
    offset+=30+name.length+file.size;listed+=46+name.length;
  }
  if(offset+listed>0xFFFFFFFF)throw Error('These stems are too large for one ZIP. Save them individually.');
  const end=new DataView(new ArrayBuffer(22));end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,listed,true);end.setUint32(16,offset,true);
  return new Blob([...parts,...directory,end.buffer],{type:'application/zip'});
}
