import {normalize,exportText,shifted,clock,parseClock} from './formats.js';
import {retime,moveEdge} from './timing.js';
const $=id=>document.getElementById(id);
const audio=$('audio');
let file=null,url=null,project={title:'Untitled',language:'',model:'',duration:0,lines:[]},busy=false,active=-1;
const supported=/\.(mp3|wav|flac|m4a|aac|ogg|opus|wma|aiff|mp4|webm)$/i;
const fmt=s=>{s=Math.max(0,Math.floor(Number(s)||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
function status(message,progress=null){$('job').hidden=false;$('status').textContent=message;if(progress===null)$('progress').removeAttribute('value');else $('progress').value=progress}
function setBusy(value){busy=value;$('transcribe').disabled=busy||!file;for(const id of ['audioFile','openProject','addLine','prepare','model','device','language','timing','shift'])$(id).disabled=busy;$('cancel').hidden=!busy;$('lines').inert=busy;}
function setFile(f){
  if(busy||!f)return;
  if(!supported.test(f.name)||f.size===0||f.size>200*1024*1024){status('Choose a supported non-empty audio file, up to 200 MB.');return;}
  if(project.lines.length&&file&&!confirm('Keep the lyrics but change the audio track?'))return;
  if(url)URL.revokeObjectURL(url); audio.pause(); file=f; url=URL.createObjectURL(f);audio.src=url;
  $('fileInfo').hidden=false;$('fileInfo').textContent=f.name+' · '+(f.size/1048576).toFixed(1)+' MB';
  $('trackName').textContent=f.name;if(!project.lines.length)project.title=f.name.replace(/\.[^.]+$/,'');
  $('transcribe').disabled=false;$('job').hidden=true;
}
$('audioFile').addEventListener('change',e=>{setFile(e.target.files[0]);e.target.value=''});
$('drop').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&!busy){e.preventDefault();$('audioFile').click()}});
for(const event of ['dragenter','dragover'])$('drop').addEventListener(event,e=>{e.preventDefault();if(!busy)$('drop').classList.add('drag')});
for(const event of ['dragleave','drop'])$('drop').addEventListener(event,e=>{e.preventDefault();$('drop').classList.remove('drag');if(event==='drop')setFile(e.dataTransfer.files[0])});
audio.addEventListener('loadedmetadata',()=>{$('seek').max=audio.duration;$('seek').disabled=false;$('play').disabled=false;$('duration').textContent=fmt(audio.duration);project.duration=audio.duration});
audio.addEventListener('error',()=>{if(file){$('play').disabled=true;$('seek').disabled=true;status('Browser cannot decode this audio format. Convert it to MP3 or WAV and try again.')}});
$('play').onclick=()=>{if(audio.paused)audio.play().catch(e=>status(e.message));else audio.pause()};
for(const e of ['play','pause','ended'])audio.addEventListener(e,()=>$('play').textContent=audio.paused?'▶':'❚❚');
$('speed').onchange=()=>audio.playbackRate=Number($('speed').value);
$('seek').oninput=()=>{audio.currentTime=Number($('seek').value);sync()};
audio.addEventListener('timeupdate',sync);
let loop=()=>{if(!audio.paused)sync();requestAnimationFrame(loop)};requestAnimationFrame(loop);
function sync(){
  let t=audio.currentTime||0;$('current').textContent=fmt(t);$('seek').value=t;
  let idx=-1;for(let i=0;i<project.lines.length;i++){let l=project.lines[i];if(t>=l.start&&t<l.end)idx=i}
  if(idx!==active){const old=$('lines').querySelector('.active');if(old)old.classList.remove('active');active=idx;const row=$('lines').querySelector('[data-index="'+idx+'"]');if(row){row.classList.add('active');if($('follow').checked&&!audio.paused)row.scrollIntoView({block:'nearest',behavior:'smooth'})}}
  const karaoke=$('karaoke');
  if(idx<0){if(karaoke.dataset.key!=='none'){karaoke.textContent=project.lines.length?'♪':'Your synchronized lyrics will appear here.';karaoke.dataset.key='none'}return;}
  const line=project.lines[idx], wordIndex=line.words.findIndex(w=>t>=w.start&&t<w.end);
  const key=idx+':'+wordIndex+':'+line.text+':'+line.words.filter(w=>w.end<=t).length;
  if(karaoke.dataset.key===key)return;karaoke.dataset.key=key;karaoke.replaceChildren();
  if(!line.words.length){karaoke.textContent=line.text;return;}
  line.words.forEach((w,i)=>{const span=document.createElement('span');span.textContent=w.text;span.className=i===wordIndex?'active-word':w.end<=t?'past-word':'';karaoke.append(span)});
}
const create=(tag,attrs={},value='')=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);n.textContent=value;return n};
function render(){
  $('exportFile').disabled=!project.lines.length;$('editHint').hidden=!project.lines.length;
  const list=$('lines');list.replaceChildren();active=-1;$('karaoke').dataset.key='';
  $('summary').textContent=project.lines.length?project.lines.length+' lines'+(project.language?' · '+project.language.toUpperCase():'')+(project.model?' · '+project.model:''):'No transcription yet';
  if(!project.lines.length){const empty=create('div',{class:'empty'});empty.append(create('div',{class:'empty-icon'},'♪'),create('h3',{},'No lyric lines'),create('p',{},'Transcribe a vocal track or add a line manually.'));list.append(empty)}
  project.lines.forEach((line,i)=>{
    const row=create('div',{class:'line','data-index':i});
    const seek=create('button',{'aria-label':'Seek to line '+(i+1),title:'Seek to start'},'▶');seek.onclick=()=>{if(Number.isFinite(audio.duration)){audio.currentTime=Math.min(audio.duration,line.start);sync()}};
    row.append(seek);
    let before=line.words; // Word timing before the current edit, so typing never erodes it.
    for(const field of ['start','end']){
      const label=create('label');label.append(create('span',{class:'line-label'},field==='start'?'Start':'End'));
      const input=create('input',{type:'text',autocomplete:'off',spellcheck:'false','aria-label':field+' time of line '+(i+1)+', minutes:seconds'});const show=()=>{input.value=clock(line[field],'lrc')};show();
      input.onchange=()=>{const v=parseClock(input.value);if(!Number.isFinite(v)||(field==='start'?v>=line.end:v<=line.start)){show();status('Enter times as minutes:seconds, such as 01:23.45. Each line must end after it starts.',0);return}if(clock(v,'lrc')!==clock(line[field],'lrc')){Object.assign(line,moveEdge(line,field,v));before=line.words;$('karaoke').dataset.key='';sync()}show()};label.append(input);row.append(label);
    }
    const edit=create('textarea',{'aria-label':'Lyrics line '+(i+1),rows:'1'});edit.value=line.text;edit.onfocus=()=>{if(line.words.length)before=line.words};edit.oninput=()=>{line.text=edit.value;line.words=retime(before,edit.value,line.start,line.end);$('karaoke').dataset.key='';sync()};row.append(edit);
    const del=create('button',{class:'delete','aria-label':'Delete line '+(i+1)},'×');del.onclick=()=>{project.lines.splice(i,1);render()};row.append(del);list.append(row);
  });sync();
}
$('addLine').onclick=()=>{const start=Number.isFinite(audio.duration)?audio.currentTime:(project.lines.at(-1)?.end||0);project.lines.push({start,end:start+3,text:'',words:[]});render();$('lines').lastElementChild.querySelector('textarea').focus()};
$('shift').onclick=()=>{try{project.lines=shifted(project.lines,$('offset').valueAsNumber);render();status('Shifted all lyric timestamps.',100)}catch(e){status(e.message)}};
function download(format){
  try{if(!project.lines.length)throw Error('Add or transcribe lyrics before exporting.');const data=exportText(project,format);const mime={json:'application/json',vtt:'text/vtt;charset=utf-8',srt:'application/x-subrip;charset=utf-8'}[format]||'text/plain;charset=utf-8';const name=(project.title||'lyrics').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_')+(format==='elrc'?'-words.lrc':'.'+format);const temp=URL.createObjectURL(new Blob([data],{type:mime}));const a=create('a',{href:temp,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(temp),1000);status('Exported '+name,100);}catch(e){status(e.message)}
}
$('exportFile').onclick=()=>download($('exportFormat').value);
$('saveProject').onclick=()=>download('json');
$('openProject').onclick=()=>$('projectFile').click();
$('projectFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>25*1024*1024)throw Error('Project too large.');const p=normalize(JSON.parse(await f.text()));if(project.lines.length&&!confirm('Replace the current lyric project?'))return;project=p;render();status('Project loaded. Choose its original audio track for synchronized playback.',100)}catch(e){status(e.message)}};
// Decode user-selected audio in the browser, mix to mono and resample to Whisper's 16 kHz.
async function decodeAudio(source){
  const Context=window.AudioContext||window.webkitAudioContext;
  if(!Context||!window.OfflineAudioContext)throw Error('This browser does not support local audio decoding.');
  const context=new Context();
  let decoded;
  try{decoded=await context.decodeAudioData(await source.arrayBuffer());}
  finally{await context.close();}
  if(!Number.isFinite(decoded.duration)||decoded.duration<=0)throw Error('Audio is empty or corrupted.');
  if(decoded.duration>30*60)throw Error('Tracks over 30 minutes are not supported. Split into smaller files.');
  const offline=new OfflineAudioContext(1,Math.ceil(decoded.duration*16000),16000);
  const mono=offline.createBuffer(1,decoded.length,decoded.sampleRate);
  const output=mono.getChannelData(0);
  for(let ch=0;ch<decoded.numberOfChannels;ch++){
    const input=decoded.getChannelData(ch);
    for(let i=0;i<input.length;i++)output[i]+=input[i]/decoded.numberOfChannels;
  }
  const node=offline.createBufferSource();node.buffer=mono;node.connect(offline.destination);node.start();
  const rendered=await offline.startRendering();
  return rendered.getChannelData(0).slice();
}
let worker=null,operation=0;
function stopWorker(){if(worker)worker.terminate();worker=null;}
function ensureWorker(){
  if(worker)return worker;
  const w=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
  worker=w;
  w.onmessage=({data:d})=>{
    if(worker!==w||!busy)return;
    if(d.type==='progress'){status(d.message,d.percent);return}
    if(d.type==='prepared'){status('Model ready on '+(d.device==='webgpu'?'GPU':'CPU')+'. You can now transcribe a track.',100);setBusy(false);return}
    if(d.type==='done'){
      try{project=normalize({...d,title:file.name.replace(/\.[^.]+$/,'')});render();
      status(d.warning||'Transcription complete on '+(d.device==='webgpu'?'GPU':'CPU')+'. Review the lyrics before exporting.',100)}
      catch(e){status(e.message,0)}
      setBusy(false);return
    }
    if(d.type==='error'){status(d.message+' — check connectivity, browser memory or select a smaller model.',0);setBusy(false);stopWorker()}
  };
  w.onerror=e=>{if(worker!==w)return;status('AI worker failed: '+(e.message||'Unable to load runtime')+'. Try a smaller model or reload.',0);setBusy(false);stopWorker()};
  return w;
}
function choices(){return {model:$('model').value,language:$('language').value,device:$('device').value,timing:$('timing').value}}
$('prepare').onclick=async()=>{
  if(busy)return;
  const id=++operation;setBusy(true);status('Preparing AI model…');
  try{await swReady;if(id!==operation)return;ensureWorker().postMessage({type:'prepare',...choices()})}
  catch(e){status(e.message,0);setBusy(false)}
};
$('transcribe').onclick=async()=>{
  if(!file||busy)return;if(project.lines.length&&!confirm('Replace current lyrics with a new transcription?'))return;
  const id=++operation;setBusy(true);status('Decoding audio locally…');
  try{
    const samples=await decodeAudio(file);if(id!==operation)return;
    await swReady;if(id!==operation)return;
    status('Preparing AI engine…');ensureWorker().postMessage({type:'transcribe',...choices(),samples},[samples.buffer]);
  }catch(e){if(id!==operation)return;status(e.message,0);setBusy(false)}
};
$('cancel').onclick=()=>{operation++;stopWorker();setBusy(false);status('Operation cancelled. Existing lyrics kept.',0)};
window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue=''}});
let promptInstall=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptInstall=e;$('install').hidden=false});
$('install').onclick=async()=>{if(!promptInstall)return;await promptInstall.prompt();promptInstall=null;$('install').hidden=true};
window.addEventListener('appinstalled',()=>{$('install').hidden=true});
function network(){ $('network').textContent=navigator.onLine?'Local processing':'Offline'; }
window.addEventListener('online',network);window.addEventListener('offline',network);network();
const swReady=(async()=>{
  if(!('serviceWorker' in navigator)||!window.isSecureContext){
    $('offlineStatus').textContent='Offline installation needs HTTPS or localhost.';return;
  }
  try{
    await navigator.serviceWorker.register('./sw.js',{scope:'./'});
    await navigator.serviceWorker.ready;
    if(!navigator.serviceWorker.controller){
      await new Promise(resolve=>{let timeout=setTimeout(resolve,2500);navigator.serviceWorker.addEventListener('controllerchange',()=>{clearTimeout(timeout);resolve()},{once:true})});
    }
    $('offlineStatus').textContent='App shell cached. Run the selected model online once before using it offline.';
  }catch(e){$('offlineStatus').textContent='Offline cache unavailable: '+e.message;}
})();
