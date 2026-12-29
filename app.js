import {normalize,exportText,shifted,clock,parseClock} from './formats.js';
import {retime,moveEdge} from './timing.js';
import {zip} from './stems.js';
const $=id=>document.getElementById(id);
const audio=$('audio');
// file: the track being played and transcribed. song: the last track opened, which can be separated.
let file=null,song=null,trackTitle='Untitled',stems=null,url=null,project={title:'Untitled',language:'',model:'',duration:0,lines:[]},busy=false,active=-1;
const supported=/\.(mp3|wav|flac|m4a|aac|ogg|opus|wma|aiff|mp4|webm)$/i;
const baseName=name=>name.replace(/\.[^.]+$/,''), safeName=name=>name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_');
const fmt=s=>{s=Math.max(0,Math.floor(Number(s)||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
function status(message,progress=null){$('job').hidden=false;$('status').textContent=message;if(progress===null)$('progress').removeAttribute('value');else $('progress').value=progress}
function setBusy(value){busy=value;$('transcribe').disabled=busy||!file;$('separate').disabled=busy||!song;$('stems').inert=busy;for(const id of ['audioFile','stemMode','openProject','addLine','prepare','model','device','language','timing','shift'])$(id).disabled=busy;$('cancel').hidden=!busy;$('dismiss').hidden=busy;$('lines').inert=busy;}
// title is given when f is a separated stem: lyrics are named after the song, not the stem.
function setFile(f,title=''){
  if(busy||!f)return;
  if(!supported.test(f.name)||f.size===0||f.size>200*1024*1024){status('Choose a supported non-empty audio file, up to 200 MB.');return;}
  if(!title&&project.lines.length&&file&&!confirm('Keep the lyrics but change the audio track?'))return;
  if(url)URL.revokeObjectURL(url); audio.pause(); file=f;if(!title)song=f;trackTitle=title||baseName(f.name);url=URL.createObjectURL(f);audio.src=url;
  $('fileInfo').hidden=false;$('fileInfo').textContent=f.name+' · '+(f.size/1048576).toFixed(1)+' MB';
  $('trackName').textContent=f.name;if(!project.lines.length)project.title=trackTitle;
  $('transcribe').disabled=false;$('separate').disabled=false;$('job').hidden=true;
  for(const row of $('stemList').children)row.classList.toggle('active',row.dataset.file===f.name&&Boolean(title));
}
$('audioFile').addEventListener('change',e=>{setFile(e.target.files[0]);e.target.value=''});
$('drop').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&!busy){e.preventDefault();$('audioFile').click()}});
for(const event of ['dragenter','dragover'])$('drop').addEventListener(event,e=>{e.preventDefault();if(!busy)$('drop').classList.add('drag')});
for(const event of ['dragleave','drop'])$('drop').addEventListener(event,e=>{e.preventDefault();$('drop').classList.remove('drag');if(event==='drop')setFile(e.dataTransfer.files[0])});
audio.addEventListener('loadedmetadata',()=>{$('seek').max=audio.duration;$('seek').disabled=false;$('play').disabled=false;$('duration').textContent=fmt(audio.duration);project.duration=audio.duration});
audio.addEventListener('error',()=>{if(file){$('play').disabled=true;$('seek').disabled=true;status('Browser cannot decode this audio format. Convert it to MP3 or WAV and try again.')}});
$('play').onclick=()=>{if(audio.paused)audio.play().catch(e=>status(e.message));else audio.pause()};
audio.addEventListener('play',()=>{for(const player of $('stemList').querySelectorAll('audio'))player.pause()});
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
function saveFile(blob,name){
  const temp=URL.createObjectURL(blob),a=create('a',{href:temp,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(temp),60000);
}
function download(format){
  try{if(!project.lines.length)throw Error('Add or transcribe lyrics before exporting.');const data=exportText(project,format);const mime={json:'application/json',vtt:'text/vtt;charset=utf-8',srt:'application/x-subrip;charset=utf-8'}[format]||'text/plain;charset=utf-8';const name=safeName(project.title||'lyrics')+(format==='elrc'?'-words.lrc':'.'+format);saveFile(new Blob([data],{type:mime}),name);status('Exported '+name,100);}catch(e){status(e.message)}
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
// Decode a whole song in stereo at the 44.1 kHz the separation networks expect.
async function decodeSong(source){
  if(!window.OfflineAudioContext)throw Error('This browser does not support local audio decoding.');
  let decoded=await new OfflineAudioContext(2,1,44100).decodeAudioData(await source.arrayBuffer());
  if(!decoded.length)throw Error('Audio is empty or corrupted.');
  if(decoded.duration>15*60)throw Error('Songs over 15 minutes are too long to separate. Split into smaller files.');
  if(decoded.numberOfChannels>2){
    const mix=new OfflineAudioContext(2,decoded.length,44100),node=mix.createBufferSource();
    node.buffer=decoded;node.connect(mix.destination);node.start();decoded=await mix.startRendering();
  }
  const left=decoded.getChannelData(0).slice();
  return {left,right:decoded.numberOfChannels>1?decoded.getChannelData(1).slice():left.slice()};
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
      try{project=normalize({...d,title:trackTitle});render();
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
const mayReplace=()=>!project.lines.length||confirm('Replace current lyrics with a new transcription?');
$('transcribe').onclick=()=>{if(file&&!busy&&mayReplace())transcribe()};
async function transcribe(){
  const id=++operation;setBusy(true);status('Decoding audio locally…');
  try{
    const samples=await decodeAudio(file);if(id!==operation)return;
    if(stems&&file===stems.vocals){
      // Separation leaves faint artefacts that Whisper mishears. Some of the original song masks
      // them: in tests this gave fewer wrong words than the stem alone and better timing than the song.
      const full=await decodeAudio(stems.song);if(id!==operation)return;
      for(let i=Math.min(samples.length,full.length)-1;i>=0;i--)samples[i]+=.35*full[i];
    }
    await swReady;if(id!==operation)return;
    status('Preparing AI engine…');ensureWorker().postMessage({type:'transcribe',...choices(),samples},[samples.buffer]);
  }catch(e){if(id!==operation)return;status(e.message,0);setBusy(false)}
}
const stemLabels={vocals:'Vocals',drums:'Drums',bass:'Bass',other:'Other',instrumental:'Instrumental'};
$('separate').onclick=async()=>{
  if(!song||busy||(stems&&!confirm('Replace the current stems? Save them first if you still need them.')))return;
  const id=++operation,source=song,title=baseName(source.name);setBusy(true);status('Decoding the song…');
  try{
    stopWorker(); // Frees the speech model's memory for the separation.
    const samples=await decodeSong(source);if(id!==operation)return;
    await swReady;if(id!==operation)return;
    const w=worker=new Worker(new URL('./separator.js',import.meta.url),{type:'module'});
    const fail=message=>{if(worker!==w)return;status('Could not separate the song: '+message+'. Check your connection, or close other tabs to free memory.',0);stopWorker();setBusy(false)};
    w.onerror=e=>fail(e.message||'the separation engine did not load');
    w.onmessage=({data:d})=>{
      if(worker!==w)return;
      if(d.type==='progress')status(d.message,d.percent);
      else if(d.type==='error')fail(d.message);
      else{stopWorker();showStems(source,title,d.stems);setBusy(false);status('Stems ready. Listen, save them, or press Transcribe next to Vocals.',100)}
    };
    w.postMessage({...samples,names:$('stemMode').value==='2'?['vocals']:['vocals','drums','bass','other']},[samples.left.buffer,samples.right.buffer]);
  }catch(e){if(id!==operation)return;status(e.message,0);setBusy(false)}
};
function showStems(source,title,items){
  for(const player of $('stemList').querySelectorAll('audio')){player.pause();URL.revokeObjectURL(player.src)}
  stems={title,song:source,files:items.map(({name,blob})=>new File([blob],safeName(title)+' - '+name+'.wav',{type:'audio/wav'}))};
  stems.vocals=stems.files[items.findIndex(x=>x.name==='vocals')];
  $('stemsTitle').textContent=title;$('stems').hidden=false;
  $('stemList').replaceChildren(...items.map(({name},i)=>{
    const f=stems.files[i],label=stemLabels[name],row=create('div',{class:'stem','data-file':f.name}),player=create('audio',{controls:'',preload:'metadata','aria-label':label+' stem'});
    player.src=URL.createObjectURL(f);
    player.onplay=()=>{for(const other of document.querySelectorAll('audio'))if(other!==player)other.pause()};
    const save=create('button',{'aria-label':'Save '+label+' as WAV'},'Save WAV');save.onclick=()=>{saveFile(f,f.name);status('Saved '+f.name,100)};
    const use=create('button',{'aria-label':'Transcribe '+label},'Transcribe');use.onclick=()=>{if(!busy&&mayReplace()){setFile(f,title);transcribe()}};
    row.append(create('strong',{},label),player,save,use);return row;
  }));
}
$('saveZip').onclick=async()=>{
  const name=safeName(stems.title)+' - stems.zip';$('saveZip').disabled=true;status('Preparing '+name+'…');
  try{saveFile(await zip(stems.files),name);status('Saved '+name,100)}catch(e){status(e.message,0)}
  $('saveZip').disabled=false;
};
$('dismiss').onclick=()=>{$('job').hidden=true};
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
