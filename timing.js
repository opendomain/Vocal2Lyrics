// Translate Whisper's timestamp chunks to editable lines without inventing word times.
export function makeLines(output,duration,wordMode) {
  if(!Number.isFinite(duration)||duration<=0)throw Error('Invalid audio duration.');
  const chunks=Array.isArray(output?.chunks)?output.chunks:[];
  const units=chunks.map(c=>{
    const times=Array.isArray(c.timestamp)?c.timestamp:[];
    if(typeof times[0]!=='number'||!Number.isFinite(times[0])||typeof c.text!=='string'||!c.text.trim())return null;
    let start=Math.max(0,Math.min(duration,times[0]));
    const validEnd=typeof times[1]==='number'&&Number.isFinite(times[1])&&times[1]>start;
    let end=validEnd?Math.min(duration,times[1]):null;
    return {start,end,text:c.text,complete:end!==null&&end>start};
  }).filter(Boolean).sort((a,b)=>a.start-b.start);
  if(!units.length)return {lines:output?.text?.trim()?[{start:0,end:duration,text:output.text.trim(),words:[]}]:[],warning:output?.text?.trim()?'No usable timestamps returned; text spans the whole track for manual timing.':'No lyrics detected.'};
  for(let i=0;i<units.length;i++){
    if(!units[i].complete){
      const next=units.slice(i+1).find(x=>x.start>units[i].start);
      units[i].end=next?.start??duration;
    }
  }
  const clean=units.filter(x=>x.end>x.start);
  if(!wordMode)return {lines:clean.map(x=>({start:x.start,end:x.end,text:x.text.trim(),words:[]})),warning:units.some(x=>!x.complete)?'Some missing end times were estimated from the next line or audio end.':''};
  let lines=[],group=[];
  function flush(){
    if(!group.length)return;
    const text=group.map(w=>w.text).join('').trim();
    const words=group.every(w=>w.complete)?group.map(w=>({start:w.start,end:w.end,text:w.text})):[]; 
    lines.push({start:group[0].start,end:Math.max(...group.map(w=>w.end)),text,words});group=[];
  }
  for(const w of clean){
    const last=group.at(-1);
    if(last&&(w.start-last.end>.8||group.length>=9||w.end-group[0].start>6||/[.!?。！？]$/.test(last.text.trim())))flush();
    group.push(w);
  }
  flush();
  return {lines,warning:units.some(x=>!x.complete)?'Some chunks lack exact timestamps; affected lines have no word highlighting.':''};
}
