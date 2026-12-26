// AS Calendrier: fresh HTML when online, offline fallback; cached static assets.
const CACHE='planning-grillos-v96-compact-current-location';
const FILES=['./','./index.html','./manifest.webmanifest','./icon-64.png','./icon-192.png','./icon-512.png','./tl-lines-v71.js','./tl-relay-v67.js','./tl-relay-schedule-v1.json','./tl-deplacements-v63.js','./tl-tranche-route-v1.js'];
const SCOPE=self.registration.scope;
const urls=FILES.map(p=>new URL(p,SCOPE));
const indexUrl=new URL('./index.html',SCOPE).href;
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 await c.addAll(urls.map(u=>new Request(u.href,{cache:'reload'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 await Promise.all((await caches.keys()).filter(k=>k.startsWith('planning-grillos-')&&k!==CACHE).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const r=e.request;
 if(r.method!=='GET'||!r.url.startsWith(SCOPE))return;
 const u=new URL(r.url);
 const known=urls.find(p=>p.pathname===u.pathname);
 if(!known)return; // Never cache API, private documents, or unrelated URLs.
 const isPage=known.pathname===urls[0].pathname||known.pathname===urls[1].pathname;
 const key=isPage?indexUrl:known.href;
 const cache=caches.open(CACHE);
 const cached=cache.then(c=>c.match(key));
 const update=cache.then(async c=>{
  const res=await fetch(r,{cache:'no-cache'});
  if(res.ok&&(!isPage||(res.headers.get('content-type')||'').includes('text/html'))){
   await c.put(key,res.clone());
  }
  return res;
 });
 e.waitUntil(update.then(()=>{},()=>{}));
 if(isPage){
  // Prefer the current published HTML. If offline or slow, use the saved shell.
  e.respondWith((async()=>{
   const hit=await cached;
   if(!hit)return update;
   let timer;
   try{
    const result=await Promise.race([update,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),u.searchParams.has('android')?5000:2500)})]);
    return result&&result.ok&&(result.headers.get('content-type')||'').includes('text/html')?result:hit;
   }catch(err){return hit;}finally{clearTimeout(timer);}
  })());
 }else e.respondWith(cached.then(hit=>hit||update));
});
