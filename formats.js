export function clock(seconds, mode='srt') {
  const scale=mode==='lrc'?100:1000;
  let ticks=Math.round(Math.max(0,Number(seconds)||0)*scale);
  const fraction=ticks%scale; ticks=Math.floor(ticks/scale);
  const s=ticks%60, minutes=Math.floor(ticks/60), h=Math.floor(minutes/60), m=minutes%60;
  const pad=(v,n=2)=>String(v).padStart(n,'0');
  if(mode==='lrc') return pad(minutes)+':'+pad(s)+'.'+pad(fraction,2);
  return pad(h)+':'+pad(m)+':'+pad(s)+(mode==='srt'?',':'.')+pad(fraction,3);
}
export function normalize(project) {
  if(!project || !Array.isArray(project.lines)) throw Error('Invalid project: expected a lines array.');
  const lines=project.lines.map((l,i)=>{
    if(!l||typeof l.text!=='string'||typeof l.start!=='number'||typeof l.end!=='number'||!Number.isFinite(l.start)||!Number.isFinite(l.end)||l.start<0||l.end<=l.start) throw Error('Invalid timestamps or text on line '+(i+1));
    const words=(Array.isArray(l.words)?l.words:[]).filter(w=>w&&typeof w.text==='string'&&Number.isFinite(w.start)&&Number.isFinite(w.end)&&w.start>=l.start&&w.end<=l.end+0.05&&w.end>w.start).map(w=>({text:w.text,start:w.start,end:w.end,...(Number.isFinite(w.probability)?{probability:w.probability}:{})}));
    return {start:l.start,end:l.end,text:l.text,words};
  }).sort((a,b)=>a.start-b.start);
  return {version:1,title:typeof project.title==='string'?project.title:'Untitled',language:typeof project.language==='string'?project.language:'',model:typeof project.model==='string'?project.model:'',duration:Number.isFinite(project.duration)?Math.max(0,project.duration):0,lines};
}
export function exportText(project,format) {
  const p=normalize(project), lines=p.lines.filter(l=>l.text.trim());
  if(format==='json') return JSON.stringify(p,null,2)+'\n';
  if(format==='txt') return lines.map(l=>l.text.trim()).join('\n')+'\n';
  if(format==='lrc') return lines.map(l=>'['+clock(l.start,'lrc')+']'+l.text.trim().replace(/\r?\n/g,' ')).join('\n')+'\n';
  if(format==='srt'||format==='vtt') {
    const body=lines.map((l,i)=>(format==='srt'?(i+1)+'\n':'')+clock(l.start,format)+' --> '+clock(l.end,format)+'\n'+l.text.trim().replace(/\r?\n/g,' ') ).join('\n\n');
    return (format==='vtt'?'WEBVTT\n\n':'')+body+'\n';
  }
  throw Error('Unsupported export format');
}
export function shifted(lines,offset) {
  if(!Number.isFinite(offset)) throw Error('Enter a valid shift.');
  if(lines.some(l=>l.start+offset<0)) throw Error('Shift would put lyrics before the beginning of the track.');
  return lines.map(l=>({...l,start:l.start+offset,end:l.end+offset,words:l.words.map(w=>({...w,start:w.start+offset,end:w.end+offset}))}));
}
