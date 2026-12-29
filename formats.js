export function clock(seconds, mode='srt') {
  const scale=mode==='lrc'?100:1000;
  let ticks=Math.round(Math.max(0,Number(seconds)||0)*scale);
  const fraction=ticks%scale; ticks=Math.floor(ticks/scale);
  const s=ticks%60, minutes=Math.floor(ticks/60), h=Math.floor(minutes/60), m=minutes%60;
  const pad=(v,n=2)=>String(v).padStart(n,'0');
  if(mode==='lrc') return pad(minutes)+':'+pad(s)+'.'+pad(fraction,2);
  return pad(h)+':'+pad(m)+':'+pad(s)+(mode==='srt'?',':'.')+pad(fraction,3);
}
// Read a typed time: 1:02.5, 01:02.50, 00:01:02,500 or plain seconds. NaN when invalid.
export function parseClock(text) {
  const m=/^(?:(?:(\d+):)?(\d+):)?(\d+(?:[.,]\d+)?)$/.exec(String(text).trim());
  if(!m) return NaN;
  const h=Number(m[1]||0), minutes=Number(m[2]||0), s=Number(m[3].replace(',','.'));
  if((m[2]!==undefined&&s>=60)||(m[1]!==undefined&&minutes>=60)) return NaN;
  return h*3600+minutes*60+s;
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
const oneLine=text=>text.trim().replace(/\s+/g,' ');
// ID tags, then one [mm:ss.xx] line per lyric. Enhanced LRC adds a <mm:ss.xx> tag before each
// word and one at the end of the line; lines without word timing keep only the line tag.
function lrc(p,lines,enhanced) {
  const title=oneLine(p.title.replace(/[\[\]]/g,' '));
  const tags=[title&&title!=='Untitled'?'[ti:'+title+']':'',p.duration?'[length:'+clock(p.duration,'lrc').slice(0,-3)+']':''].filter(Boolean);
  return [...tags,...lines.map(l=>{
    const text=oneLine(l.text), timed=enhanced&&l.words.length&&oneLine(l.words.map(w=>w.text).join(''))===text;
    if(!timed) return '['+clock(l.start,'lrc')+']'+text;
    const words=l.words.map((w,i)=>(i&&/^\s/.test(w.text)?' ':'')+'<'+clock(w.start,'lrc')+'>'+w.text.trim()+(i<l.words.length-1&&/\s$/.test(w.text)?' ':''));
    return '['+clock(l.start,'lrc')+']'+words.join('')+'<'+clock(l.words.at(-1).end,'lrc')+'>';
  })].join('\n')+'\n';
}
export function exportText(project,format) {
  const p=normalize(project), lines=p.lines.filter(l=>l.text.trim());
  if(format==='json') return JSON.stringify(p,null,2)+'\n';
  if(format==='txt') return lines.map(l=>l.text.trim()).join('\n')+'\n';
  if(format==='lrc'||format==='elrc') return lrc(p,lines,format==='elrc');
  if(format==='srt'||format==='vtt') {
    // WebVTT cue text must escape these; SubRip has no escaping.
    const cue=text=>format==='vtt'?text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'):text;
    const body=lines.map((l,i)=>(format==='srt'?(i+1)+'\n':'')+clock(l.start,format)+' --> '+clock(l.end,format)+'\n'+cue(oneLine(l.text))).join('\n\n');
    return (format==='vtt'?'WEBVTT\n\n':'')+body+'\n';
  }
  throw Error('Unsupported export format');
}
export function shifted(lines,offset) {
  if(!Number.isFinite(offset)) throw Error('Enter a valid shift.');
  if(lines.some(l=>l.start+offset<0)) throw Error('Shift would put lyrics before the beginning of the track.');
  return lines.map(l=>({...l,start:l.start+offset,end:l.end+offset,words:l.words.map(w=>({...w,start:w.start+offset,end:w.end+offset}))}));
}
