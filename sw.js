// PWA shell and runtime caching. Model weights are cached separately by Transformers.js.
// The shell is network-first, so a new deployment appears on the next page load without
// changing this file. The cached copy is used when offline, on errors or on slow networks.
const ROOT=new URL('./',self.location.href);
const CACHE='vocal2lyrics-web-shell-v1-'+ROOT.pathname;
const RUNTIME='vocal2lyrics-web-runtime-v1-'+ROOT.pathname;
const SHELL=['./','./index.html','./style.css','./app.js','./formats.js','./worker.js','./timing.js','./stems.js','./separator.js','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./icons/maskable-512.png'];
const SLOW_NETWORK_MS=4000;
let slowUntil=0; // After one timeout, skip the wait for the rest of that page load.
// GitHub Pages lets browsers reuse files for 10 minutes. Without this header the browser can
// reuse old scripts from memory, without asking this worker, beside a newly deployed page.
function alwaysRecheck(response){
  const headers=new Headers(response.headers);headers.set('Cache-Control','no-cache');
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
async function freshShell(event,href){return alwaysRecheck(await newestShell(event,href))}
async function newestShell(event,href){
  const cache=await caches.open(CACHE);
  const saved=await cache.match(href);
  const network=fetch(href,{cache:'no-cache'}).then(async response=>{
    if(response.ok){try{await cache.put(href,response.clone())}catch{}}
    return response;
  });
  if(!saved)return network;
  // Let a slow download finish updating the cache after the saved copy has been served.
  event.waitUntil(network.catch(()=>{}));
  let timer;
  const slow=new Promise(resolve=>{timer=setTimeout(()=>{slowUntil=Date.now()+30000;resolve()},Date.now()<slowUntil?0:SLOW_NETWORK_MS)});
  try{const response=await Promise.race([network,slow]);return response?.ok?response:saved}
  catch{return saved}
  finally{clearTimeout(timer)}
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);await cache.addAll(SHELL.map(p=>new Request(new URL(p,ROOT).href,{cache:'reload'})));await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||!['http:','https:'].includes(url.protocol)||req.headers.has('range'))return;
  const sameScope=url.origin===ROOT.origin&&url.pathname.startsWith(ROOT.pathname);
  if(sameScope){
    if(req.mode==='navigate'){event.respondWith(freshShell(event,ROOT.href));return;}
    const shellURL=new URL(url.pathname,ROOT).href;
    if(SHELL.some(path=>new URL(path,ROOT).href===shellURL)){
      event.respondWith(freshShell(event,shellURL));return;
    }
  }
  // Cache the pinned CDN library, ONNX runtime and WASM assets only.
  // Do not cache arbitrary sites, audio, or a duplicate of model weights.
  if(url.hostname==='cdn.jsdelivr.net'&&url.pathname.startsWith('/npm/')){
    event.respondWith((async()=>{
      const cache=await caches.open(RUNTIME);
      const saved=await cache.match(req);if(saved)return saved;
      const response=await fetch(req);
      if(response.ok||response.type==='opaque'){try{await cache.put(req,response.clone())}catch{}}
      return response;
    })());
  }
});
