// PWA shell and runtime caching. Model weights are cached separately by Transformers.js.
const ROOT=new URL('./',self.location.href);
const CACHE='vocal2lyrics-web-shell-v1-'+ROOT.pathname;
const RUNTIME='vocal2lyrics-web-runtime-v1-'+ROOT.pathname;
const SHELL=['./','./index.html','./style.css','./app.js','./formats.js','./worker.js','./timing.js','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./icons/maskable-512.png'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);await cache.addAll(SHELL.map(p=>new URL(p,ROOT).href));await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||!['http:','https:'].includes(url.protocol)||req.headers.has('range'))return;
  const sameScope=url.origin===ROOT.origin&&url.pathname.startsWith(ROOT.pathname);
  if(sameScope){
    if(req.mode==='navigate'){
      event.respondWith((async()=>{
        const cache=await caches.open(CACHE);
        return await cache.match(new URL('./index.html',ROOT).href)||fetch(req);
      })());return;
    }
    const shellURL=new URL(url.pathname,ROOT).href;
    if(SHELL.some(path=>new URL(path,ROOT).href===shellURL)){
      event.respondWith((async()=>{
        const cache=await caches.open(CACHE);return await cache.match(shellURL)||fetch(req);
      })());return;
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
