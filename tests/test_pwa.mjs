import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const base='https://example.github.io/vocal2lyrics/';
const root=new URL('../',import.meta.url);
const handlers={};
let shell=[],claimed=false,skipped=false;
const stored=new Map();
const cache={addAll:async requests=>{assert.ok(requests.every(r=>r.cache==='reload'));shell=requests.map(r=>r.url)},match:async key=>stored.get(key)?.clone(),put:async(key,value)=>{stored.set(key,value)}};
let network,timers=[];
const self={location:{href:base+'sw.js'},addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting:async()=>{skipped=true},clients:{claim:async()=>{claimed=true}}};
vm.runInNewContext(fs.readFileSync(new URL('sw.js',root),'utf8'),{self,URL,Request,Response,Headers,caches:{open:async()=>cache},fetch:(...args)=>network(...args),setTimeout:fn=>timers.push(fn),clearTimeout:()=>{}});
let work;
handlers.install({waitUntil:p=>work=p});await work;
assert.ok(skipped);
assert.equal(shell.length,11);
for(const url of shell){assert.ok(url.startsWith(base));const path=url.slice(base.length)||'index.html';assert.ok(fs.existsSync(new URL(path,root)),path);}
handlers.activate({waitUntil:p=>work=p});await work;assert.ok(claimed);
// Shell requests: newest deployed copy first, saved copy only as a fallback.
async function request(path,mode='no-cors'){
  let response;const pending=[];
  handlers.fetch({request:{method:'GET',mode,url:base+path,headers:new Headers()},respondWith:p=>response=p,waitUntil:p=>pending.push(p)});
  assert.equal((await response).headers.get('cache-control'),'no-cache','the browser must ask again next time');
  const text=await (await response).text();
  return {text,settled:()=>Promise.all(pending)};
}
const reply=(text,status=200)=>async(href,options)=>{assert.equal(options.cache,'no-cache');return new Response(text,{status,headers:{'cache-control':'max-age=600'}})};
for(const [path,mode] of [['app.js','cors'],['','navigate']]){
  network=reply('v1');assert.equal((await request(path,mode)).text,'v1','first load');
  network=reply('v2');assert.equal((await request(path,mode)).text,'v2','a new deployment is served immediately');
  network=async()=>{throw TypeError('offline')};assert.equal((await request(path,mode)).text,'v2','offline uses the latest saved copy');
  network=reply('error page',503);assert.equal((await request(path,mode)).text,'v2','server errors use the saved copy');
  assert.equal(await stored.get(base+path).clone().text(),'v2','server errors are not cached');
  let arrive;timers=[];network=()=>new Promise(resolve=>{arrive=resolve});
  const slow=request(path,mode);
  while(!timers.length)await new Promise(resolve=>setImmediate(resolve));
  timers[0]();const result=await slow;assert.equal(result.text,'v2','a slow network uses the saved copy');
  arrive(new Response('v3'));await result.settled();
  assert.equal(await stored.get(base+path).clone().text(),'v3','a slow download still updates the cache');
}
const manifest=JSON.parse(fs.readFileSync(new URL('manifest.webmanifest',root)));
assert.equal(new URL(manifest.start_url,base).href,base);
for(const icon of manifest.icons)assert.ok(fs.existsSync(new URL(icon.src,root)));
const html=fs.readFileSync(new URL('index.html',root),'utf8');
assert.doesNotMatch(html,/(?:src|href)="\//);
const app=fs.readFileSync(new URL('app.js',root),'utf8');
for(const id of [...app.matchAll(/\$\('([^']+)'\)/g)].map(x=>x[1]))assert.ok(html.includes('id="'+id+'"'),id);
assert.doesNotMatch(app,/\/api\/(?:job|transcribe)/);
console.log('PWA shell, automatic updates, manifest, UI references and GitHub Pages subpath checks passed.');
