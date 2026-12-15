// AS Calendrier: local app shell first, refresh static files without blocking.
const CACHE='planning-grillos-v25';
const FILES=['./','./index.html','./manifest.webmanifest','./icon-64.png','./icon-192.png','./icon-512.png'];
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
 e.respondWith(cached.then(hit=>hit||update));
});
