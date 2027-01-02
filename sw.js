// AS Calendrier V185 — one immutable application snapshot per service worker.
// A waiting worker activates when the old clients close. No private API caching.
const CACHE='planning-grillos-v185-snapshot';
const SCOPE=self.registration.scope;
const FILES=['./index.html','./launcher-bridge.html','./manifest.webmanifest','./icon-64.png','./icon-192.png','./icon-512.png','./tl-lines-v71.js','./tl-relay-v67.js','./tl-relay-schedule-v1.json','./tl-deplacements-v63.js','./tl-tranche-route-v166.js'];
const urls=FILES.map(p=>new URL(p,SCOPE));
const indexUrl=urls[0].href;
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 try{
  await c.addAll(urls.map(u=>new Request(u.href,{cache:'reload'})));
  const html=await c.match(indexUrl);
  const source=html?await html.text():'';
  if(!source.includes('sw.js?v=185')||!source.includes('src="./tl-tranche-route-v166.js"'))throw Error('Version HTML incohérente');
 }catch(err){await caches.delete(CACHE);throw err}
 // Activation anticipée uniquement sur demande explicite depuis actualiser.html.
})()));
self.addEventListener('message',e=>{
 if(!e.data||e.data.type!=='AS_REFRESH'||!e.source||new URL(e.source.url).pathname!==new URL('actualiser.html',SCOPE).pathname)return;
 const port=e.ports[0];
 if(!port)return;
 e.waitUntil((async()=>{
  try{
   if(e.data.active){
    // addAll remplace le lot en une opération et préserve la copie en cas d’échec réseau.
    const page=await fetch(indexUrl,{cache:'no-store'});
    if(!page.ok||!(await page.text()).includes('sw.js?v=185'))throw Error('version');
    const c=await caches.open(CACHE);
    await c.addAll(urls.map(u=>new Request(u.href,{cache:'reload'})));
   }else await self.skipWaiting();
   port.postMessage(true);
  }catch(err){port.postMessage(false)}
 })());
});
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
