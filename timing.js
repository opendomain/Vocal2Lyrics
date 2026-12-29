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
// Share a time span between words, longer words getting more of it.
function spread(texts,from,to) {
  const total=texts.reduce((n,t)=>n+t.trim().length,0);let used=0;
  return texts.map(text=>{const start=from+(to-from)*used/total;used+=text.trim().length;return {text,start,end:from+(to-from)*used/total}});
}
// Keep word timing when lyrics are corrected. Unchanged words keep their exact times and a
// replaced word takes over its old slot. Only split, joined or added words are estimated.
export function retime(words,text,start,end) {
  const clean=text.trim();
  if(!words.length||!clean)return [];
  if(words.map(w=>w.text).join('').trim()===clean)return words;
  // Languages written without spaces are compared character by character.
  const spaced=words.length===1||words.slice(1).some(w=>/^\s/.test(w.text));
  const old=[];
  for(const w of words){
    if(!spaced)old.push(...spread(w.text.match(/\s*\S/gu)||[],w.start,w.end));
    else if(old.length&&!/^\s/.test(w.text)){old.at(-1).text+=w.text;old.at(-1).end=w.end}
    else old.push({text:w.text,start:w.start,end:w.end});
  }
  const fresh=clean.match(spaced?/\s*\S+/g:/\s*\S/gu);
  const same=(i,j)=>old[i].text.trim()===fresh[j].trim();
  // Longest common subsequence finds the words that were not touched.
  const best=Array.from({length:old.length+1},()=>new Array(fresh.length+1).fill(0));
  for(let i=old.length-1;i>=0;i--)for(let j=fresh.length-1;j>=0;j--)best[i][j]=same(i,j)?best[i+1][j+1]+1:Math.max(best[i+1][j],best[i][j+1]);
  const out=[];let i=0,j=0;
  while(i<old.length||j<fresh.length){
    if(i<old.length&&j<fresh.length&&same(i,j)){out.push({...old[i],text:fresh[j]});i++;j++;continue}
    const gone=[];let added=[];
    while((i<old.length||j<fresh.length)&&!(i<old.length&&j<fresh.length&&same(i,j))){
      if(j>=fresh.length||(i<old.length&&best[i+1][j]>=best[i][j+1]))gone.push(old[i++]);else added.push(fresh[j++]);
    }
    if(!added.length)continue;
    if(gone.length===added.length){added.forEach((t,k)=>out.push({text:t,start:gone[k].start,end:gone[k].end}));continue}
    const next=old[i];
    let from=gone.length?gone[0].start:out.at(-1)?.end??start, to=gone.length?gone.at(-1).end:next?.start??end;
    if(to-from<.05*added.length){
      // No room between the neighbours: share the time of the word before, or else after.
      if(out.length){const previous=out.pop();added=[previous.text,...added];from=previous.start;to=Math.max(to,previous.end)}
      else if(next){const shared=spread([...added,next.text],Math.min(from,next.start),next.end);next.start=shared.at(-1).start;out.push(...shared.slice(0,-1));continue}
    }
    out.push(...spread(added,from,to));
  }
  return out;
}
// Move a line's start or end. Words stay put unless the new edge cuts into them.
export function moveEdge(line,field,value) {
  const moved={start:line.start,end:line.end,[field]:value}, words=line.words.map(w=>({...w}));
  if(!words.length)return {...moved,words};
  const first=words[0], last=words.at(-1);
  if(field==='start'&&(first.start<value||first.start-line.start<.02))first.start=value;
  if(field==='end'&&(last.end>value||line.end-last.end<.02))last.end=value;
  if(words.every(w=>w.start>=moved.start&&w.end<=moved.end&&w.end>w.start))return {...moved,words};
  const scale=(moved.end-moved.start)/(line.end-line.start), at=t=>Math.min(moved.end,Math.max(moved.start,moved.start+(t-line.start)*scale));
  return {...moved,words:line.words.map(w=>({...w,start:at(w.start),end:at(w.end)}))};
}
