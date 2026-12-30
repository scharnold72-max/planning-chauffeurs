// AS Calendrier V161 — one immutable application snapshot per service worker.
// A waiting worker activates when the old clients close. No private API caching.
const CACHE='planning-grillos-v161-snapshot';
const SCOPE=self.registration.scope;
const FILES=['./index.html','./manifest.webmanifest','./icon-64.png','./icon-192.png','./icon-512.png','./tl-lines-v71.js','./tl-relay-v67.js','./tl-relay-schedule-v1.json','./tl-deplacements-v63.js','./tl-tranche-route-v160.js'];
const urls=FILES.map(p=>new URL(p,SCOPE));
const indexUrl=urls[0].href;
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 try{
  await c.addAll(urls.map(u=>new Request(u.href,{cache:'reload'})));
  const html=await c.match(indexUrl);
  const htmlText=html?await html.text():'';
  if(!htmlText.includes('src="./tl-tranche-route-v160.js"')||!htmlText.includes('./sw.js?v=161'))throw Error('Version HTML incohérente');
 }catch(err){await caches.delete(CACHE);throw err}
 // Do not skipWaiting/claim an old page: its resources must remain coherent.
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 await Promise.all((await caches.keys()).filter(k=>k.startsWith('planning-grillos-')&&k!==CACHE).map(k=>caches.delete(k)));
})()));
self.addEventListener('fetch',e=>{
 const r=e.request;
 if(r.method!=='GET'||!r.url.startsWith(SCOPE))return;
 const u=new URL(r.url);
 const known=urls.find(p=>p.pathname===u.pathname);
 const root=u.pathname===new URL(SCOPE).pathname;
 if(!known&&!root)return;
 const key=root?indexUrl:known.href;
 e.respondWith((async()=>{
  const c=await caches.open(CACHE),hit=await c.match(key);
  return hit||new Response('Cache incomplet. Fermez puis rouvrez AS Calendrier ou utilisez actualiser.html.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
 })());
});
