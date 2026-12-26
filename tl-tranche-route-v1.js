/* AS Calendrier — fiche de route OJP 2.0, sans PDF. */
(function () {
'use strict';
const MIN=60000, MAX_RUNS=16, MAX_PAGES=4, MAX_REQUESTS=12;
const fmt=new Intl.DateTimeFormat('fr-CH',{timeZone:'Europe/Zurich',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Zurich',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const local=t=>Object.fromEntries(parts.formatToParts(t).map(p=>[p.type,p.value]));
const day=t=>{const p=local(t);return p.year+'-'+p.month+'-'+p.day};
const hh=t=>Number.isFinite(t)?fmt.format(t):'—';
const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\bsaint\b/g,'st').replace(/[^a-z0-9]+/g,' ').trim();
const lineCode=v=>String(v||'').trim().toUpperCase().replace(/^(?:BUS|TRAM|METRO|MÉTRO|B|T)\s+(?=\d)/,'').replace(/^0+(?=\d)/,'');
const root=v=>String(v||'').trim().replace(/^ch:1:sloid:(\d+).*$/,'$1').replace(/^85(\d{5})$/,'$1').replace(/^0+/,'');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const node=(p,k)=>p?Array.from(p.children||[]).find(e=>e.localName===k):null;
const children=(p,k)=>p?Array.from(p.children||[]).filter(e=>e.localName===k):[];
const nodes=(p,k)=>p?Array.from(p.getElementsByTagNameNS('*',k)):[];
const val=(p,k)=>node(p,k)?.textContent.trim()||'';
const named=(p,k)=>val(node(p,k),'Text')||val(p,k);
const stamp=(p,k)=>Date.parse(val(p,k));
const yes=(p,k)=>/^(true|1)$/i.test(val(p,k));
const sameMinute=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.floor(a/MIN)===Math.floor(b/MIN);
const timeAt=(date,minutes)=>{
 if(!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isInteger(minutes)||minutes<0||minutes>4320)return NaN;
 const wanted=Date.parse(date+'T00:00:00Z')+minutes*MIN;
 if(!Number.isFinite(wanted))return NaN;
 // Convert the civil date/time in Zurich, including after midnight and DST.
 let t=wanted;
 for(let i=0;i<4;i++){
  const p=local(t), rendered=Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':00Z');
  if(rendered===wanted)return t;
  t+=wanted-rendered;
 }
 return NaN; // Nonexistent civil time (DST spring transition).
};
function serviceTime(n,k) {
 const t=node(n,k);
 return {planned:stamp(t,'TimetabledTime'),estimated:stamp(t,'EstimatedTime'),actual:stamp(t,'ActualTime')};
}
function readCall(n,role) {
 if(!n)return null;
 const ref=val(n,'StopPointRef'),name=named(n,'StopPointName');
 if(!ref||!name)return null;
 return {role,ref,name,order:Number(val(n,'Order'))||null,arrival:serviceTime(n,'ServiceArrival'),departure:serviceTime(n,'ServiceDeparture'),
  quai:named(n,'PlannedQuay'),estimatedQuai:named(n,'EstimatedQuay'),skipped:yes(n,'NotServicedStop')};
}
const at=c=>Number.isFinite(c?.departure.planned)?c.departure.planned:c?.arrival.planned;
const arr=c=>Number.isFinite(c?.arrival.planned)?c.arrival.planned:c?.departure.planned;
const matches=(c,t)=>sameMinute(c?.arrival.planned,t)||sameMinute(c?.departure.planned,t);
function stopMatches(c,stop) {
 if(!c||!stop||!stop.root||root(c.ref)!==stop.root)return false;
 if(!stop.quai)return true;
 // A known boarding area must not be confused with the opposite platform.
 if(c.ref===stop.ref&&/^ch:1:sloid:\d+:/.test(c.ref))return true;
 return !!c.quai&&norm(c.quai.replace(/^quai\s+/i,''))===norm(stop.quai);
}
function parse(payload,line){
 if(payload?.routeVersion!==1)throw Error('La passerelle OJP doit être mise à jour pour les fiches de route.');
 if(typeof payload.xml!=='string')throw Error('Réponse OJP illisible.');
 const doc=new DOMParser().parseFromString(payload.xml,'application/xml');
 if(doc.querySelector('parsererror'))throw Error('Réponse OJP illisible.');
 const delivery=nodes(doc,'OJPStopEventDelivery')[0];
 if(!delivery||val(delivery,'Status')==='false'||val(delivery,'DeliveryStatus')==='false')throw Error('Horaires indisponibles pour cette date.');
 const results=nodes(delivery,'StopEventResult'),runs=[];
 let latest=-Infinity;
 for(const result of results){
  const event=node(result,'StopEvent'),service=node(event,'Service');
  const anchor=readCall(node(node(event,'ThisCall'),'CallAtStop'),'anchor');
  if(!anchor||!service)continue;
  const anchorTime=at(anchor);
  if(Number.isFinite(anchorTime))latest=Math.max(latest,anchorTime);
  if(!['PublishedLineName','PublishedServiceName','PublicCode'].some(k=>lineCode(named(service,k))===lineCode(line)))continue;
  const calls=[...children(event,'PreviousCall').map(n=>readCall(node(n,'CallAtStop'),'before')),anchor,
   ...children(event,'OnwardCall').map(n=>readCall(node(n,'CallAtStop'),'after'))].filter(Boolean);
  const journey=val(service,'JourneyRef'),operatingDay=val(service,'OperatingDayRef'),operator=val(service,'OperatorRef'),vehicle=val(service,'VehicleRef');
  const originRef=val(service,'OriginStopPointRef'),destRef=val(service,'DestinationStopPointRef');
  const complete=!!originRef&&!!destRef&&root(calls[0].ref)===root(originRef)&&root(calls[calls.length-1].ref)===root(destRef)
   &&calls.every((c,i)=>Number.isFinite(at(c))&&(!i||at(c)>=at(calls[i-1])))
   &&calls.every((c,i)=>!i||c.order===null||calls[i-1].order===null||c.order===calls[i-1].order+1);
  const id=journey&&operatingDay?operatingDay+'|'+journey:[anchor.ref,anchorTime,journey,originRef,destRef].join('|');
  runs.push({id,journey,operatingDay,operator,vehicle,lineRef:val(service,'LineRef'),origin:named(service,'OriginText')||calls[0].name,
   destination:named(service,'DestinationText')||calls[calls.length-1].name,originRef,destRef,calls,anchor,complete,
   cancelled:['Cancelled','Cancellation'].some(k=>yes(service,k)||yes(event,k))});
 }
 return {runs,count:results.length,latest};
}
const sameVehicle=(a,b)=>!!a.vehicle&&!!a.operator&&a.vehicle===b.vehicle&&a.operator===b.operator;
function findEnd(run,c){
 return run.calls.findIndex(p=>stopMatches(p,c.endStop)&&matches(p,c.end));
}
function resolve(c){
 const m=window.asRelayResolveStop?.(c.label,c.line);
 if(!m)return null;
 // Full official place names must agree; don't substitute a station in another commune.
 if(c.official&&norm(m.name)!==norm(c.official)&&![m.name,c.official].every(v=>/^prilly malley gare( arena)?$/.test(norm(v))))return null;
 if(c.quai&&norm(m.quai)!==norm(c.quai))return null;
 return m;
}
let active=null;
function close(){
 const a=active;if(!a)return;
 active=null;
 clearInterval(a.timer);
 a.dialog.close();a.dialog.remove();
 if(a.trigger?.isConnected)a.trigger.focus({preventScroll:true});
}
function alive(a){return active===a&&a.dialog.isConnected&&a.ctx?.isCurrent();}
function ensure(a){if(!alive(a))throw Error('Session modifiée.')}
async function pageRuns(a,stop,begin,end) {
 const map=new Map();let cursor=begin,covered=false;
 for(let n=0;n<MAX_PAGES&&a.remaining>0;n++){
  ensure(a);a.remaining--;
  const payload=await a.ctx.request('ojpDepartures',{route:true,ref:stop.ref,name:stop.name,time:new Date(cursor).toISOString()});
  ensure(a);
  const p=parse(payload,a.c.line);
  for(const r of p.runs)if(at(r.anchor)>=begin-2*MIN&&at(r.anchor)<=end+2*MIN) {
   const prev=map.get(r.id);if(!prev||r.calls.length>prev.calls.length)map.set(r.id,r);
  }
  if(p.latest>=end||p.count<25){covered=true;break}
  if(!Number.isFinite(p.latest)||p.latest<cursor)break;
  cursor=p.latest+1000;
 }
 return {runs:[...map.values()].sort((x,y)=>at(x.anchor)-at(y.anchor)),covered};
}
function timeCell(t,today){
 const planned=Number.isFinite(t.planned)?hh(t.planned):'—';
 if(!today||!Number.isFinite(t.planned))return '<span>'+planned+'</span>';
 const real=Number.isFinite(t.actual)&&t.actual<=Date.now()?t.actual:t.estimated;
 if(!Number.isFinite(real))return '<span>'+planned+'</span><small>Non confirmé</small>';
 const diff=Math.round((real-t.planned)/MIN),actual=Number.isFinite(t.actual)&&t.actual<=Date.now();
 return '<span>'+planned+'</span><small class="'+(diff>0?'ar-late':diff<0?'ar-early':'ar-ok')+'">'+hh(real)+' · '+
  (diff>0?'Retard +'+diff+' min':diff<0?'Avance −'+Math.abs(diff)+' min':'À l’heure')+(actual?' · relevé':' · estimé')+'</small>';
}
function renderRun(run,a,index,label){
 const c=a.c,today=!a.stale&&day(Date.now())===c.date;
 const rows=run.calls.map(p=>{
  const pickup=stopMatches(p,c.startStop)&&matches(p,c.start);
  const end=stopMatches(p,c.endStop)&&matches(p,c.end);
  const before=at(p)<c.start&&!pickup,after=arr(p)>c.end&&!end;
  return '<tr class="'+(pickup||end?'ar-relay':before||after?'ar-outside':'')+'"><td><strong>'+esc(p.name)+'</strong>'+
   (Number.isFinite(at(p))&&day(at(p))!==c.date?'<small>'+esc(day(at(p)).split('-').reverse().join('.'))+'</small>':'')+
   (p.quai?'<small>Quai '+esc(p.quai)+'</small>':'')+
   (p.estimatedQuai&&today&&p.estimatedQuai!==p.quai?'<small>Quai annoncé : '+esc(p.estimatedQuai)+'</small>':'')+
   (pickup?'<small class="ar-label">Prise de service</small>':'')+(end?'<small class="ar-label">Fin de tranche</small>':'')+
   (before?'<small>Avant la relève</small>':'')+(after?'<small>Après la relève</small>':'')+
   (p.skipped?'<small class="ar-late">Arrêt non desservi</small>':'')+'</td><td>'+timeCell(p.arrival,today)+'</td><td>'+timeCell(p.departure,today)+'</td></tr>';
 }).join('');
 return '<section class="ar-run"><div class="ar-run-head"><span class="ar-line">'+esc(c.line)+'</span><div><strong>'+esc(label||('Course '+(index+1)))+'</strong><div>'+esc(run.origin)+' → '+esc(run.destination)+'</div></div></div>'+
 (run.cancelled?'<p class="ar-alert">Course annoncée supprimée.</p>':'')+
 (!run.complete?'<p class="ar-alert">Parcours non garanti : liste des arrêts incomplète ou terminus non confirmés par OJP.</p>':'')+
 '<table><thead><tr><th>Arrêt</th><th>Arrivée</th><th>Départ</th></tr></thead><tbody>'+rows+'</tbody></table></section>';
}
function draw(a){
 const body=a.body, r=a.result;
 if(!r)return;
 let html='<p class="ar-alert"><strong>Parcours non garanti</strong> · '+esc(r.message||'OJP ne confirme pas l’affectation de la voiture au service TL.')+'</p>';
 if(!r.runs.length){body.innerHTML=html;return}
 html+=r.runs.map((run,i)=>{
  const previous=r.runs[i-1], gap=previous?Math.round((at(run.calls[0])-arr(previous.calls[previous.calls.length-1]))/MIN):null;
  const turn=r.linked&&previous&&gap>=0?'<p class="ar-turn">Correspondance véhicule OJP · '+gap+' min entre les courses</p>':'';
  return turn+renderRun(run,a,i,r.ambiguous?'Course possible '+(i+1):'');
 }).join('');
 if(r.options?.length){
  html+='<h3>Autres départs du terminus</h3><p class="ar-muted">Courses de la ligne, sans lien confirmé avec votre voiture. Elles ne sont pas ajoutées à votre service.</p>'+
   r.options.map((run,i)=>'<details class="ar-options"><summary>'+hh(at(run.anchor))+' · '+esc(run.destination)+'</summary>'+renderRun(run,a,i,'Course non attribuée')+'</details>').join('');
 }
 body.innerHTML=html;
}
async function load(a){
 if(a.busy)return;
 a.busy=true;a.remaining=MAX_REQUESTS;a.refresh.disabled=true;
 const c=a.c;
 try{
  if(!a.ctx)throw Error('Connectez-vous pour consulter les horaires.');
  if(!c.startStop||!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.end<c.start||c.end-c.start>20*3600000)
   throw Error('Lieu de relève, ligne ou horaire non identifié. Les trajets techniques de dépôt ne figurent pas nécessairement dans OJP.');
  if(navigator.onLine===false)throw Error('Connexion Internet nécessaire pour consulter OJP.');
  if(!a.result)a.body.innerHTML='<p role="status">Recherche de la course, depuis son terminus…</p>';
  const first=await pageRuns(a,c.startStop,c.start-5*MIN,c.start+6*MIN);
  const atStop=first.runs.filter(r=>stopMatches(r.anchor,c.startStop));
  const exact=atStop.filter(r=>matches(r.anchor,c.start));
  const pool=exact.length?exact:atStop.filter(r=>Math.min(Math.abs(at(r.anchor)-c.start),Math.abs(arr(r.anchor)-c.start))<=5*MIN);
  let runs=pool.slice(0,5),options=[],ambiguous=pool.length!==1||!exact.length||!first.covered,linked=false;
  let message='L’affectation de la voiture '+(c.vehicle||c.line)+' n’est pas confirmée par les horaires publics.';
  if(!pool.length){
   a.stale=false;a.result={runs:[],message:'Aucune course OJP trouvée au lieu et à l’heure de relève pour cette date. Aucun passage inventé.'+(first.covered?'':' Recherche limitée par le nombre de résultats.')};draw(a);return;
  }
  if(ambiguous)message='Plusieurs courses possibles, horaire de relève non exact ou recherche incomplète. Vérifiez la course avant utilisation.';
  else {
   let current=runs[0];const seen=new Set([current.id]);
   for(let i=1;i<MAX_RUNS;i++){
    ensure(a);
    if(findEnd(current,c)>=0){message+=' Le lieu et l’heure de fin correspondent à une course affichée.';break}
    const terminal=current.calls[current.calls.length-1],finish=arr(terminal);
    if(!current.complete||current.cancelled||!Number.isFinite(finish)||finish>=c.end){
     message+=' La fin de tranche ne peut pas être reliée à ce parcours.';break;
    }
    // Query only the OJP-provided end stop, never an imagined next terminus.
    const station={name:terminal.name,ref:current.destRef,root:root(current.destRef)};
    let next;
    try{next=await pageRuns(a,station,finish,Math.min(c.end,finish+60*MIN));}
    catch(e){ensure(a);message+=' Les courses suivantes n’ont pas pu être consultées : '+e.message;break;}
    const choices=next.runs.filter(r=>!seen.has(r.id)&&!r.cancelled&&r.calls[0]===r.anchor&&
     root(r.anchor.ref)===station.root&&at(r.anchor)>=finish&&at(r.anchor)<=c.end);
    const matching=choices.filter(r=>r.complete&&sameVehicle(current,r));
    if(!next.covered||matching.length!==1||!current.vehicle){
     options=choices.slice(0,4);
     message+=' OJP ne permet pas de relier de façon certaine les courses suivantes à la même voiture.'+(a.remaining===0?' Limite de requêtes atteinte.':'');
     break;
    }
    current=matching[0];seen.add(current.id);runs.push(current);linked=true;
    if(i===MAX_RUNS-1&&findEnd(current,c)<0)message+=' Limite de courses atteinte ; fin non garantie.';
   }
  }
  ensure(a);
  a.stale=false;a.result={runs,options,ambiguous,linked,message};
  draw(a);
  a.updated.textContent='OJP 2.0 · Actualisé à '+hh(Date.now())+(day(Date.now())===c.date?' · données temps réel si disponibles':' · horaires prévus');
 } catch(e){
  if(active!==a)return;
  if(!a.ctx?.isCurrent()) {a.result=null;a.body.textContent='Session indisponible. Fermez cette fiche.';}
  else if(a.result) {
   // Never leave a previous estimate labelled as current after a failed refresh.
   a.stale=true;draw(a);a.body.insertAdjacentHTML('afterbegin','<p class="ar-alert">Actualisation impossible : '+esc(e.message)+' · horaires précédemment reçus, sans temps réel.</p>');
  }else a.body.innerHTML='<p class="ar-alert">Parcours non garanti · '+esc(e.message)+'</p>';
  a.updated.textContent='';
 }finally{a.busy=false;if(active===a)a.refresh.disabled=false}
}
function open(c,trigger){
 close();
 const ctx=window.asDeplacementsAPI?.session?.();
 c={...c,start:timeAt(c.date,c.startMinute),end:timeAt(c.date,c.endMinute),
  startStop:resolve({label:c.fromLabel,official:c.fromOfficial,quai:c.fromQuai,line:c.line}),
  endStop:resolve({label:c.toLabel,official:c.toOfficial,quai:c.toQuai,line:c.line})};
 const d=document.createElement('dialog');d.className='as-route-dialog';d.setAttribute('aria-labelledby','asRouteTitle');
 d.innerHTML='<header><button type="button" data-back aria-label="Retour à la journée">‹</button><div><h2 id="asRouteTitle">Carte de route · Tranche '+esc(c.index)+'</h2><small>'+esc(c.date.split('-').reverse().join('.'))+' · '+esc(c.vehicle||c.line||'Ligne inconnue')+'</small></div><button type="button" data-close aria-label="Fermer">×</button></header>'+
 '<div class="ar-meta"><strong>'+esc(c.from)+' '+esc(c.startText)+' → '+esc(c.to)+' '+esc(c.endText)+'</strong><button type="button" data-refresh>Actualiser</button><small data-updated aria-live="polite"></small></div><div class="ar-body" data-body aria-live="polite"></div>';
 document.body.append(d);
 const a={dialog:d,trigger,c,ctx,body:d.querySelector('[data-body]'),refresh:d.querySelector('[data-refresh]'),updated:d.querySelector('[data-updated]'),busy:false,result:null};
 active=a;
 d.querySelector('[data-back]').onclick=close;d.querySelector('[data-close]').onclick=close;a.refresh.onclick=()=>load(a);
 d.addEventListener('cancel',e=>{e.preventDefault();e.stopPropagation();close()});
 d.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}});
 d.addEventListener('close',()=>{if(active===a)close()});
 d.showModal();d.querySelector('[data-back]').focus();
 void load(a);
 // Check the session frequently even on future dates. Refresh today's estimates only while visible.
 let tick=0;
 a.timer=setInterval(()=>{
  if(a.ctx&&!a.ctx.isCurrent()){close();return}
  if(!trigger.isConnected||document.querySelector('#overlay')?.classList.contains('hidden')){close();return}
  if(++tick%24===0&&day(Date.now())===c.date&&Date.now()>=c.start-30*MIN&&Date.now()<=c.end+20*MIN&&!document.hidden&&a.result)void load(a);
 },5000);
}
function attach(card,c){
 if(!card||card.querySelector('.as-route-open'))return;
 const b=document.createElement('button');b.type='button';b.className='as-route-open';b.setAttribute('aria-label','Ouvrir la carte de route de la tranche '+c.index);b.textContent='Carte de route';
 const footer=document.createElement('div');footer.className='as-route-footer';
 footer.append(b);card.append(footer);
 b.addEventListener('click',e=>{e.stopPropagation();open(c,b)});
 card.classList.add('as-route-clickable');
 card.addEventListener('click',e=>{
  if(e.defaultPrevented||e.target.closest('button,input,textarea,select,a,label,[role="button"],[contenteditable]')||String(window.getSelection()).trim())return;
  open(c,b);
 });
}
const style=document.createElement('style');
style.textContent=
'.as-route-clickable{cursor:pointer}#overlay .service-detail-dialog .segment-card .as-route-footer{grid-row:6;grid-column:1/-1;display:flex;justify-content:flex-end;align-items:center;margin:6px 0 0;min-width:0;width:100%;box-sizing:border-box}#overlay .service-detail-dialog .as-route-footer .as-route-open{font:inherit;font-size:12px!important;font-weight:750;min-height:40px;white-space:nowrap;padding:5px 10px!important;border-radius:8px!important;flex:none;cursor:pointer;background:var(--unified-day,#e6f0f9);color:var(--unified-ink,#18314a);border:1px solid var(--unified-line,#91aac0)}'+
'.as-route-dialog{box-sizing:border-box;width:min(720px,calc(100% - 20px));max-height:92dvh;height:auto;max-width:none;border:1px solid #8cabc880;border-radius:17px;padding:0;background:#f8fafc;color:#18314a;box-shadow:0 20px 80px #0008;overflow:auto;font:inherit;color-scheme:light}'+
'.as-route-dialog::backdrop{background:#0b1429aa;backdrop-filter:blur(3px)}.as-route-dialog *{box-sizing:border-box}.as-route-dialog header{display:flex;align-items:center;gap:10px;position:sticky;top:0;background:#1c3d5c;color:#fff;padding:12px;z-index:2}.as-route-dialog header div{flex:1;min-width:0}.as-route-dialog header h2{font-size:18px;margin:0;line-height:1.28}.as-route-dialog header small{opacity:.9}.as-route-dialog button{font:inherit;cursor:pointer;min-height:40px;border-radius:9px;border:1px solid #8196ac70;padding:6px 12px}.as-route-dialog header button{min-width:42px;color:#fff;background:#ffffff16;font-size:25px;line-height:1}.ar-meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid #91a6ba55}.ar-meta strong{flex:1;min-width:150px;font-size:14px}.ar-meta button{background:#dde9f6;color:#18314a}.ar-meta small{flex-basis:100%}.ar-body{padding:12px 14px 20px}.ar-alert{margin:0 0 14px;padding:10px 12px;color:#784800;background:#fff1cd;border:1px solid #d5aa55;border-radius:9px;line-height:1.4;font-size:14px}.ar-run{border:1px solid #8babc865;border-radius:12px;overflow:hidden;margin-bottom:12px}.ar-run-head{display:flex;align-items:center;gap:9px;background:#dfeaf6;padding:10px;font-size:13px}.ar-line{background:#1c3d5c;color:#fff;font-weight:800;border-radius:8px;padding:7px 10px;font-size:18px}.ar-run table{width:100%;border-collapse:collapse;font-size:13px;table-layout:fixed}.ar-run th,.ar-run td{text-align:left;vertical-align:top;border-bottom:1px solid #9caec43d;padding:9px 6px;overflow-wrap:anywhere}.ar-run th:first-child,.ar-run td:first-child{width:46%;padding-left:10px}.ar-run td small{display:block;font-size:11px;margin-top:3px;line-height:1.3}.ar-relay{background:#d1e9ff;box-shadow:inset 4px 0 #1677bd}.ar-label{font-weight:800;color:#145b8e}.ar-outside{color:#50667b;background:#e6edf4}.ar-late{color:#ae291e;font-weight:800}.ar-early{color:#825600;font-weight:800}.ar-ok{color:#14734d;font-weight:700}.ar-turn{text-align:center;font-size:13px;font-weight:700}.ar-muted{font-size:13px;opacity:.8}.ar-options{margin-bottom:8px;border:1px solid #8babc865;border-radius:8px;padding:8px}.ar-options summary{cursor:pointer;font-weight:700;padding:4px}'+
'html[data-theme="dark"] .as-route-dialog,html[data-mode="dark"] .as-route-dialog{background:#18263a;color:#eef4fb;color-scheme:dark}html[data-theme="dark"] .ar-run-head,html[data-mode="dark"] .ar-run-head{background:#263b54}html[data-theme="dark"] .ar-relay,html[data-mode="dark"] .ar-relay{background:#24486b}html[data-theme="dark"] .ar-label,html[data-mode="dark"] .ar-label{color:#92d4ff}html[data-theme="dark"] .ar-outside,html[data-mode="dark"] .ar-outside{background:#243247;color:#c4d3e2}html[data-theme="dark"] .ar-late,html[data-mode="dark"] .ar-late{color:#ff9c96}html[data-theme="dark"] .ar-early,html[data-mode="dark"] .ar-early{color:#ffe29a}html[data-theme="dark"] .ar-ok,html[data-mode="dark"] .ar-ok{color:#99ecc6}'+
'@media(max-width:430px){.as-route-dialog{width:calc(100% - 12px);max-height:94dvh}.as-route-dialog header h2{font-size:16px}.ar-body{padding:9px 8px 15px}.ar-run th,.ar-run td{padding:8px 4px;font-size:12px}.ar-run td small{font-size:10px}.ar-run th:first-child,.ar-run td:first-child{width:44%;padding-left:6px} .as-route-open{font-size:12px!important;min-height:40px;padding:5px 9px!important}}';
document.head.append(style);
window.asTrancheRoute=Object.freeze({attach});
})();