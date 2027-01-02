/* AS Calendrier — fiche de route OJP 2.0, sans PDF. */
(function () {
'use strict';
const MIN=60000, MAX_RUNS=16, MAX_PAGES=4, MAX_REQUESTS=12;
const WORKER_MODE=typeof document==='undefined'&&typeof self!=='undefined'&&typeof self.postMessage==='function';
let plannerCoords=null;
const ROUTE_SCRIPT=WORKER_MODE?'':typeof document!=='undefined'?(document.currentScript?.src||''):'';
const OJP_TIMEOUT=12000, OJP_TOTAL_TIMEOUT=30000;
const fmt=new Intl.DateTimeFormat('fr-CH',{timeZone:'Europe/Zurich',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Zurich',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const local=t=>Object.fromEntries(parts.formatToParts(t).map(p=>[p.type,p.value]));
const dateMemo=new Map(),clockMemo=new Map();
function cachedMinute(cache,t,format){
 if(!Number.isFinite(t))return '—';
 const key=Math.floor(t/MIN);
 if(cache.has(key))return cache.get(key);
 const value=format(t);
 if(cache.size>=4096)cache.delete(cache.keys().next().value);
 cache.set(key,value);return value;
}
const day=t=>cachedMinute(dateMemo,t,n=>{const p=local(n);return p.year+'-'+p.month+'-'+p.day});
const hh=t=>cachedMinute(clockMemo,t,n=>fmt.format(n));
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
  quai:named(n,'PlannedQuay'),estimatedQuai:named(n,'EstimatedQuay'),vehicleAtStop:yes(n,'VehicleAtStop'),skipped:yes(n,'NotServicedStop')};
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
 const wanted=new Set((Array.isArray(line)?line:[line]).map(lineCode).filter(Boolean));
 let latest=-Infinity;
 for(const result of results){
  const event=node(result,'StopEvent'),service=node(event,'Service');
  const anchor=readCall(node(node(event,'ThisCall'),'CallAtStop'),'anchor');
  if(!anchor||!service)continue;
  const anchorTime=at(anchor);
  if(Number.isFinite(anchorTime))latest=Math.max(latest,anchorTime);
  if(!['PublishedLineName','PublishedServiceName','PublicCode'].some(k=>wanted.has(lineCode(named(service,k)))))continue;
  const calls=[...children(event,'PreviousCall').map(n=>readCall(node(n,'CallAtStop'),'before')),anchor,
   ...children(event,'OnwardCall').map(n=>readCall(node(n,'CallAtStop'),'after'))].filter(Boolean);
  const journey=val(service,'JourneyRef'),operatingDay=val(service,'OperatingDayRef'),operator=val(service,'OperatorRef'),vehicle=val(service,'VehicleRef');
  const originRef=val(service,'OriginStopPointRef'),destRef=val(service,'DestinationStopPointRef');
  const complete=!!originRef&&!!destRef&&root(calls[0].ref)===root(originRef)&&root(calls[calls.length-1].ref)===root(destRef)
   &&calls.every((c,i)=>Number.isFinite(at(c))&&(!i||at(c)>=at(calls[i-1])))
   &&calls.every((c,i)=>!i||c.order===null||calls[i-1].order===null||c.order===calls[i-1].order+1);
  const id=journey&&operatingDay?operatingDay+'|'+journey:[anchor.ref,anchorTime,journey,originRef,destRef].join('|');
  runs.push({id,journey,operatingDay,operator,vehicle,lineRef:val(service,'LineRef'),origin:calls[0].name||named(service,'OriginText'),
   destination:calls[calls.length-1].name||named(service,'DestinationText'),originRef,destRef,calls,anchor,complete,
   source:"ojp",checkedAt:Date.now(),cancelled:['Cancelled','Cancellation'].some(k=>yes(service,k)||yes(event,k))});
 }
 return {runs,count:results.length,latest};
}
const sameVehicle=(a,b)=>!!a.vehicle&&!!a.operator&&a.vehicle===b.vehicle&&a.operator===b.operator;
function findEnd(run,c){
 return run.calls.findIndex(p=>stopMatches(p,c.endStop)&&matches(p,c.end));
}
function findStart(run,c){
 return run.calls.findIndex(p=>stopMatches(p,c.startStop)&&matches(p,c.start));
}
function liveSlot(slot,now){
 if(!slot)return null;
 if(Number.isFinite(slot.actual)&&slot.actual<=now+5000)return {t:slot.actual,actual:true};
 if(Number.isFinite(slot.estimated))return {t:slot.estimated,actual:false};
 return null;
}
function trancheTiming(c,result,now=Date.now(),stale=false){
 if(!c||!result?.runs?.length||result.ambiguous||result.conflict)return null;
 const runs=result.runs.filter(run=>!run.cancelled);
 if(!runs.length)return null;
 const first=runs[0],last=runs[runs.length-1],si=findStart(first,c),ei=findEnd(last,c);
 if(si<0||ei<0)return null;
 const startCall=first.calls[si],endCall=last.calls[ei];
 const start=realtimeFresh(first,now,stale)?liveSlot(startCall.departure,now)||liveSlot(startCall.arrival,now):null;
 const end=realtimeFresh(last,now,stale)?liveSlot(endCall.arrival,now)||liveSlot(endCall.departure,now):null;
 const arrived=!!(realtimeFresh(last,now,stale)&&((endCall.vehicleAtStop&&realtimeFresh(last,now,stale,45000))||(Number.isFinite(endCall.arrival.actual)&&endCall.arrival.actual<=now)||(Number.isFinite(endCall.departure.actual)&&endCall.departure.actual<=now)));
 const plannedEnd=Number.isFinite(endCall.arrival.planned)?endCall.arrival.planned:c.end;
 const delay=end&&Number.isFinite(plannedEnd)?Math.round((end.t-plannedEnd)/MIN):null;
 return {startClock:start?hh(start.t):'',startActual:!!start?.actual,endClock:end?hh(end.t):'',endActual:!!end?.actual,arrived,endDelay:delay,late:now>=c.end&&!arrived&&!!end&&end.t>now};
}
function resolve(c){
 const m=window.asRelayResolveStop?.(c.label,c.line);
 if(!m)return null;
 // Full official place names must agree; don't substitute a station in another commune.
 if(c.official&&norm(m.name)!==norm(c.official)&&![m.name,c.official].every(v=>/^prilly malley gare( arena)?$/.test(norm(v))))return null;
 // The relief code can name a quay that this line does not publish. The line lookup
 // already keeps the quay the line actually serves, for example Sallaz on line 6.
 return m;
}
let active=null;
function close(){
 const a=active;if(!a)return;
 active=null;
 // Always unlock the UI before transferring state to the calendar or launcher.
 clearInterval(a.timer);clearTimeout(a.syncTimer);
 try{if(a.dialog.open)a.dialog.close()}catch(e){}
 finally{a.dialog.remove()}
 try{
  if(a.entry&&daySummary&&summaryValid(daySummary)&&daySummary.entries.includes(a.entry)){
   const saved=a.entry.state||(a.entry.state=summaryState(daySummary,a.entry));
   saved.result=a.result;saved.stale=a.stale;saved.lastRequest=Date.now();renderDayPosition(daySummary);
  }
  const own=matchingWorkEntry(a.c);
  if(own&&workWatch&&a.result){const saved=own.state||(own.state=workState(workWatch,own));saved.result=a.result;saved.stale=a.stale;saved.lastRequest=Date.now();renderWork(workWatch)}
 }catch(e){console.warn('AS route: état non transféré',e)}
 if(a.trigger?.isConnected)try{a.trigger.focus({preventScroll:true})}catch(e){}
}
function alive(a){return stateCurrent(a)&&a.ctx?.isCurrent();}
function ensure(a){if(!alive(a))throw Error('Session modifiée.')}
function boundedRequest(a,payload){
 const remaining=(a.ojpDeadline||Date.now()+OJP_TOTAL_TIMEOUT)-Date.now();
 if(remaining<=0){a.remaining=0;return Promise.reject(Error('Délai OJP dépassé'))}
 let timer;
 return Promise.race([
  Promise.resolve().then(()=>a.ctx.request('ojpDepartures',payload)),
  new Promise((_,reject)=>{timer=setTimeout(()=>{a.remaining=0;reject(Error('Délai OJP dépassé'))},Math.min(OJP_TIMEOUT,remaining))})
 ]).finally(()=>clearTimeout(timer));
}
async function pageRuns(a,stop,begin,end,maxPages=MAX_PAGES) {
 const map=new Map();let cursor=begin,covered=false;
 for(let n=0;n<maxPages&&a.remaining>0;n++){
  ensure(a);a.remaining--;
  const payload=await boundedRequest(a,{route:true,ref:stop.ref,name:stop.name,time:new Date(cursor).toISOString()});
  ensure(a);
  const planned=a.result?.plannedRuns||[];
  const lines=planned.some(r=>r.line&&lineCode(r.line)!==lineCode(a.c.line))?[...new Set(planned.map(r=>r.line).filter(Boolean))]:a.c.line;
  const p=parse(payload,lines);
  for(const r of p.runs)if(at(r.anchor)>=begin-2*MIN&&at(r.anchor)<=end+2*MIN) {
   const prev=map.get(r.id);if(!prev||r.calls.length>prev.calls.length||(r.calls.length===prev.calls.length&&r.anchor.vehicleAtStop&&!prev.anchor.vehicleAtStop))map.set(r.id,r);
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
 if(!Number.isFinite(real))return '<span>'+planned+'</span>';
 const diff=Math.round((real-t.planned)/MIN),actual=Number.isFinite(t.actual)&&t.actual<=Date.now();
 return '<span>'+planned+'</span><small class="'+(diff>0?'ar-late':diff<0?'ar-early':'ar-ok')+'">'+hh(real)+' · '+
  (diff>0?'Retard +'+diff+' min':diff<0?'Avance −'+Math.abs(diff)+' min':'À l’heure')+(actual?' · relevé':' · estimé')+'</small>';
}
// The marker is an inference from stop times, not GPS or proof of assignment.
function positionDay(c,now){
 return day(now)===c.date||(Number.isFinite(c.start)&&Number.isFinite(c.end)&&
  (day(c.start)===c.date||(Number.isInteger(c.startMinute)&&c.startMinute>=1440&&timeAt(c.date,c.startMinute)===c.start))&&now>=c.start-120*MIN&&now<=c.end+120*MIN);
}
function realtimeFresh(run,now,stale,maxAge=5*MIN){
 return !stale&&run.source==='ojp'&&Number.isFinite(run.checkedAt)&&now>=run.checkedAt-1000&&now-run.checkedAt<=maxAge;
}
function positionTimeline(run,now,stale){
 const fresh=realtimeFresh(run,now,stale);
 const build=live=>{
  const result=[];
  const pick=t=>{
   if(live&&Number.isFinite(t?.actual)&&t.actual<=now)return {t:t.actual,live:true,kind:'actual'};
   if(live&&Number.isFinite(t?.estimated))return {t:t.estimated,live:true,kind:'estimated'};
   return {t:t?.planned,live:false,kind:'planned'};
  };
  for(let i=0;i<run.calls.length;i++){
   const p=run.calls[i];if(p.skipped)continue;
   let arrival=pick(p.arrival),departure=pick(p.departure);
   if(!Number.isFinite(arrival.t))arrival={...departure,derived:true};
   if(!Number.isFinite(departure.t))departure={...arrival,derived:true};
   if(!Number.isFinite(arrival.t)||arrival.t>departure.t||(result.length&&arrival.t<result[result.length-1].departure.t))return null;
   result.push({i,p,arrival,departure});
  }
  return result;
 };
 const timeline=fresh?build(true):null;
 return timeline||build(false)||[];
}
function routePosition(c,r,stale,now=Date.now()){
 if(!positionDay(c,now))return null;
 const none=text=>({text,source:'',courseIndex:null});
 if(!r)return none('Recherche de la position…');
 if(!r.runs?.length)return none('Position indisponible');
 if(r.ambiguous||r.conflict)return none('Position non déterminée · courses ou véhicules non confirmés');
 const timelines=r.runs.map(run=>run.cancelled?[]:positionTimeline(run,now,stale));
 const marker=(courseIndex,stop,text,label,bounds,extra={})=>{
  const count=bounds.filter(b=>b.live).length;
  const source=count===bounds.length?'Estimation OJP':count?'Estimation partielle OJP':'Position théorique · horaire prévu';
  return {courseIndex,stopIndex:stop.i,text,label,source:source+' · voiture non confirmée',...extra};
 };
 const observed=[];
 // Only a freshly supplied VehicleAtStop flag can establish current presence.
 // A recorded arrival alone cannot prove that the vehicle is still there.
 for(let i=0;i<r.runs.length;i++){
  const run=r.runs[i];
  if(run.cancelled||!realtimeFresh(run,now,stale,45*1000))continue;
  for(let j=0;j<run.calls.length;j++){
   const p=run.calls[j];
   if(p.skipped||!p.vehicleAtStop||Number.isFinite(p.departure.actual)&&p.departure.actual<=now)continue;
   const a=p.arrival,d=p.departure,low=Math.min(...[a.planned,a.estimated,d.planned,d.estimated].filter(Number.isFinite)),high=Math.max(...[a.planned,a.estimated,d.planned,d.estimated].filter(Number.isFinite));
   if(now<low-5*MIN||now>high+5*MIN||run.calls.slice(j+1).some(x=>[x.arrival.actual,x.departure.actual].some(v=>Number.isFinite(v)&&v<=now)))continue;
   const departure=Number.isFinite(d.estimated)&&d.estimated>=now?{t:d.estimated,live:true,kind:'estimated'}:Number.isFinite(d.planned)&&d.planned>=now?{t:d.planned,live:false,kind:'planned'}:null;
   const label='À l’arrêt'+(departure?' · départ '+(departure.live?'estimé':'prévu')+' à '+hh(departure.t):' · départ en attente');
   observed.push(marker(i,{i:j,p},'À l’arrêt : '+p.name+(departure?' · départ '+hh(departure.t):' · départ en attente'),label,[{live:true},...(departure?[departure]:[])],{phase:'atStop',departure,confirmedPresence:true}));
  }
 }
 if(observed.length===1)return observed[0];
 if(observed.length>1)return none('Position non déterminée · plusieurs arrêts signalés');
 const hits=[];
 for(let i=0;i<timelines.length;i++){
  const stops=timelines[i];
  for(let j=0;j<stops.length;j++){
   const p=stops[j],prev=stops[j-1];
   if(p.arrival.t<=now&&now<p.departure.t){
    const hasLive=p.arrival.live||p.departure.live;
    const label=(hasLive?'À l’arrêt (estimé)':'Arrêt prévu')+' · départ à '+hh(p.departure.t);
    hits.push(marker(i,p,label+' : '+p.p.name,label,[p.arrival,p.departure],{phase:'atStop',arrival:p.arrival,departure:p.departure}));break;
   }
   if(prev&&prev.departure.t<=now&&now<p.arrival.t){
    const dep=prev.departure,kind=dep.derived?'planned':dep.kind;
    const movement=(kind==='actual'?'Parti de ':kind==='estimated'?'Départ estimé de ':'Départ prévu de ')+prev.p.name+' à '+hh(dep.t);
    hits.push(marker(i,p,movement+' · vers '+p.p.name,'Prochain arrêt',[dep,p.arrival],{phase:'travel',movement,previousName:prev.p.name,previousIndex:prev.i,departure:dep,arrival:p.arrival}));break;
   }
  }
 }
 if(hits.length===1)return hits[0];
 if(hits.length>1)return none('Position non déterminée · courses simultanées');
 for(let i=0;i<timelines.length-1;i++){
  if(!r.planned&&!r.linked)break;
  const p=timelines[i][timelines[i].length-1],q=timelines[i+1][0];
  if(p&&q&&r.runs[i].complete&&root(p.p.ref)===root(q.p.ref)&&p.departure.t<=now&&now<q.departure.t)
   return marker(i,p,'Battement à '+p.p.name+' · départ '+hh(q.departure.t),'Battement prévu · départ '+hh(q.departure.t),[p.departure,q.departure],{phase:'layover',arrival:p.arrival,departure:q.departure,departureTiming:q.p.departure,departureRunIndex:i+1});
 }
 const available=timelines.filter(t=>t.length);
 if(!available.length)return none('Position indisponible');
 if(now<Math.min(...available.map(t=>t[0].arrival.t)))return none('Première course prévue à '+hh(Math.min(...available.map(t=>t[0].departure.t))));
 if(now>=Math.max(...available.map(t=>t[t.length-1].departure.t)))return null;
 return none('Position indisponible entre les courses');
}
function centerPosition(a,row){
 const d=a.dialog,header=d.querySelector('header');
 if(!row||!header)return;
 const top=row.getBoundingClientRect().top-d.getBoundingClientRect().top+d.scrollTop-header.offsetHeight-12;
 d.scrollTo({top:Math.max(0,top),behavior:'instant'});
}
function updatePosition(a,force=false){
 if(!a.positionButton||!a.body.querySelector)return;
 const pos=routePosition(a.c,a.result,a.stale||navigator.onLine===false),btn=a.positionButton;
 btn.hidden=!pos;
 syncOpenCourse(a,pos); // Expand the matching course before centering the current stop.
 const old=a.body.querySelector('.ar-position');
 const key=pos?.courseIndex==null?'':pos.courseIndex+':'+pos.stopIndex;
 const row=key?a.body.querySelector('[data-course="'+pos.courseIndex+'"][data-stop="'+pos.stopIndex+'"]'):null;
 if(old&&old!==row){
  old.classList.remove('ar-position','ar-planned-position');old.removeAttribute('aria-current');
  const label=old.querySelector('[data-position-label]');if(label){label.hidden=true;label.textContent=''}
 }
 if(pos){
  const first=btn.querySelector('[data-position-text]');
  // Keep the position strip compact; distinguish a timetable-only position.
  const label=row&&pos.source.startsWith('Position théorique')?'Horaire prévu · '+pos.text:pos.text;
  if(first.textContent!==label)first.textContent=label;
  btn.setAttribute('aria-label',label+(row?' · Recentrer':''));
  btn.disabled=!row;
 }
 if(row){
  row.classList.add('ar-position');row.classList.toggle('ar-planned-position',!pos.source.startsWith('Estimation'));row.setAttribute('aria-current','location');
  const label=row.querySelector('[data-position-label]');
  if(label){label.hidden=false;if(label.textContent!==pos.label)label.textContent=pos.label}
  if(a.follow&&(force||key!==a.positionKey||row!==old)){
   const bounds=row.getBoundingClientRect(),dialog=a.dialog.getBoundingClientRect(),header=a.dialog.querySelector('header');
   if(force||key!==a.positionKey||bounds.top<dialog.top+header.offsetHeight||bounds.bottom>dialog.bottom)centerPosition(a,row);
  }
 }
 a.positionKey=key;
}
function currentCourseIndex(a,pos=routePosition(a.c,a.result,a.stale)){
 if(pos?.courseIndex!=null)return pos.courseIndex;
 const runs=a.result?.runs||[];
 if(!runs.length)return null;
 const now=Date.now();
 if(!positionDay(a.c,now)||now<a.c.start||now>a.c.end)return null;
 for(let i=0;i<runs.length;i++){
  const end=arr(runs[i].calls[runs[i].calls.length-1]);
  if(now<=end)return i;
 }
 return null;
}
function openOnlyCourse(a,index){
 if(!a.body?.querySelectorAll||index==null)return;
 a.syncingOpen=true;
 if(!a.openRuns)a.openRuns=new Set();
 a.openRuns.clear();
 for(const course of a.body.querySelectorAll('details.ar-run')){
  const i=Number(course.dataset.run);
  if(i>=1000)continue;
  const mine=i===index;
  course.open=mine;
  if(mine)a.openRuns.add(i);
 }
 clearTimeout(a.syncTimer);
 a.syncTimer=setTimeout(()=>{a.syncingOpen=false},0);
}
function syncOpenCourse(a,pos=routePosition(a.c,a.result,a.stale)){
 const current=currentCourseIndex(a,pos);
 if(current==null)return;
 if(a.followedCourse!==current){
  a.followedCourse=current;
  a.manualCourse=null;
  openOnlyCourse(a,current);
  return;
 }
 if(a.manualCourse==null){
  const open=a.body.querySelector?.('details.ar-run[open]');
  if(!open||Number(open.dataset.run)!==current)openOnlyCourse(a,current);
 }
}

function terminusArrival(run,c){
 const first=run?.calls?.[0],last=run?.calls?.[run.calls.length-1];
 return !!(c?.startStop&&!c.fromDepot&&first&&last&&stopMatches(last,c.startStop)&&matches(last,c.start)&&at(first)<c.start);
}
function runSummary(run,c){
 const first=run.calls[0],last=run.calls[run.calls.length-1];
 const vehicle=c.vehicle||run.line||c.line||'';
 const pickup=c.startStop&&!c.fromDepot&&run.calls.some(p=>stopMatches(p,c.startStop)&&matches(p,c.start));
 const relief=c.endStop&&!c.toDepot&&run.calls.some(p=>stopMatches(p,c.endStop)&&matches(p,c.end));
 const pickupCall=pickup?run.calls.find(p=>stopMatches(p,c.startStop)&&matches(p,c.start)):null;
 const reliefCall=relief?run.calls.find(p=>stopMatches(p,c.endStop)&&matches(p,c.end)):null;
 const incoming=terminusArrival(run,c);
 const origin=pickup&&!incoming?(pickupCall?.name||c.startStop?.name||first.name||run.origin):(first.name||run.origin);
 const originTime=pickup&&!incoming?(c.startText||hh(c.start)):hh(at(first));
 const dest=relief?(reliefCall?.name||c.endStop?.name||last.name||run.destination):(last.name||run.destination);
 const destTime=relief?(c.endText||hh(c.end)):hh(arr(last));
 const from='<span class="ar-run-from">'+esc(origin)+' '+esc(originTime)+'</span>';
 const to='<span class="ar-run-mark">→</span><span class="ar-run-to">'+esc(dest)+' '+esc(destTime)+'</span>';
 return vehicle?'<span class="ar-run-veh">'+esc(vehicle)+'</span><span class="ar-run-sep">-</span>'+from+'<span class="ar-run-pad"></span>'+to:from+to;
}
function renderRun(run,a,index,label,track=true){
 const c=a.c,today=!a.stale&&positionDay(c,Date.now())&&run.source==='ojp'&&Date.now()-run.checkedAt<=5*MIN;
 const rows=run.calls.map((p,j)=>{
  const pickup=stopMatches(p,c.startStop)&&matches(p,c.start);
  const end=stopMatches(p,c.endStop)&&matches(p,c.end);
  const before=at(p)<c.start&&!pickup,after=arr(p)>c.end&&!end;
  return '<tr class="'+(pickup||end?'ar-relay':before||after?'ar-outside':'')+'"'+(track?' data-course="'+index+'" data-stop="'+j+'"':'')+'><td><span>'+esc(p.name)+'</span>'+(track?'<small data-position-label hidden></small>':'')+
   (Number.isFinite(at(p))&&day(at(p))!==c.date?'<small>'+esc(day(at(p)).split('-').reverse().join('.'))+'</small>':'')+
   (pickup?'<small class="ar-label">Prise de service</small>':'')+(end?'<small class="ar-label">Fin de tranche</small>':'')+
   (before?'<small>Avant la relève</small>':'')+(after?'<small>Après la relève</small>':'')+
   (p.skipped?'<small class="ar-late">Arrêt non desservi</small>':'')+'</td><td>'+timeCell(p.arrival,today)+'</td><td>'+timeCell(p.departure,today)+'</td></tr>';
 }).join('');
 const open=a.openRuns?.has(index)?' open':'';
 return '<details class="ar-run" data-run="'+index+'"'+open+'><summary class="ar-run-head"><span class="ar-run-line">'+runSummary(run,c)+'</span><span class="ar-run-arrow" aria-hidden="true"></span></summary>'+
 (label?'<p class="ar-source">'+esc(label)+'</p>':'')+
 (run.cancelled?'<p class="ar-alert">Course annoncée supprimée.</p>':'')+
 (!run.complete?'<p class="ar-alert">Liste des arrêts incomplète.</p>':'')+
 '<table><thead><tr><th>Arrêt</th><th>Arrivée</th><th>Départ</th></tr></thead><tbody>'+rows+'</tbody></table></details>';
}
// Count only courses driven during the tranche: an incoming course ending
// at the relief belongs to the previous driver. Count a complete tour only
// when two full successive courses reverse their termini.
function tourSummary(c,r){
 if(!Number.isFinite(c.start)||!Number.isFinite(c.end)||r.ambiguous||r.conflict)return '';
 const alternatives=r.estimatedRuns||[];
 if(r.reliefOnly&&!alternatives.length)return 'Nombre de tours non déterminé';
 const runs=[...(r.runs||[]),...alternatives].filter(run=>{
  if(run.cancelled||!run.complete||!run.calls?.length)return false;
  return at(run.calls[0])<c.end&&arr(run.calls.at(-1))>c.start;
 });
 if(!runs.length)return '';
 const full=run=>at(run.calls[0])>=c.start&&arr(run.calls.at(-1))<=c.end;
 const ends=run=>[root(run.calls[0].ref),root(run.calls.at(-1).ref)];
 let tours=0;
 for(let i=0;i+1<runs.length;i++){
  const a=runs[i],b=runs[i+1],[from,to]=ends(a),[backFrom,backTo]=ends(b);
  if(full(a)&&full(b)&&from&&to&&from!==to&&from===backTo&&to===backFrom&&arr(a.calls.at(-1))<=at(b.calls[0])){tours++;i++;}
 }
 const courses=runs.length+' course'+(runs.length===1?'':'s');
 const tour=tours+' tour'+(tours===1?' complet':'s complets');
 if(r.endUnmatched&&!alternatives.length)return courses+' identifiée'+(runs.length===1?'':'s')+' · service incomplet';
 return (alternatives.length||r.planned?'Estimation : ':'')+tour+' · '+courses;
}
function draw(a){
 if(a.work){renderWork(a.owner);return}
 if(a.background){renderDayPosition(a.owner);return}
 const body=a.body, r=a.result;
 if(!r)return;
 const summary=tourSummary(a.c,r);
 let html=summary?'<p class="ar-tour-count">'+esc(summary)+'</p>':'';
 if(a.c.fromDepot)html+='<p class="ar-depot"><strong>Départ dépôt '+esc(a.c.from)+' '+esc(a.c.startText)+'</strong></p>';
 if(r.runs.length&&!r.planned&&r.message&&(!r.linked||r.ambiguous))html+='<p class="ar-alert">'+esc(r.message)+'</p>';
 if(!r.runs.length){
  html+='<p class="ar-alert">'+esc(r.message||'Aucun parcours trouvé pour cette tranche.')+'</p>';
  body.innerHTML=html;updatePosition(a);return;
 }
 html+=r.runs.map((run,i)=>{
  const previous=r.runs[i-1], gap=previous?Math.round((at(run.calls[0])-arr(previous.calls[previous.calls.length-1]))/MIN):null;
  const turn=previous&&gap>0?(r.planned?'<p class="ar-turn">Battement '+gap+' min</p>':r.linked?'<p class="ar-turn">Correspondance véhicule OJP · '+gap+' min entre les courses</p>':''):'';
  if(i===0&&terminusArrival(run,a.c)&&!r.reliefOnly)return '<p class="ar-depot">Arrivée '+esc(hh(arr(run.calls[run.calls.length-1])))+'</p>';
  return turn+renderRun(run,a,i,'');
 }).join('');
 if(r.reliefOnly){
  html+='<p class="ar-alert">Relève identifiée à l’heure prévue. La suite du service et le retour au dépôt ne peuvent pas être confirmés avec les horaires publics.</p>';
  if(r.estimatedRuns?.length){
   html+='<h3>Suite possible du service</h3><p class="ar-muted">Exemple d’enchaînement des courses publiques · affectation de la voiture non confirmée. D’autres enchaînements sont possibles.</p>';
   html+=r.estimatedRuns.map((run,i)=>{
    const previous=i?r.estimatedRuns[i-1]:r.runs.at(-1),gap=Math.round((at(run.calls[0])-arr(previous.calls.at(-1)))/MIN);
    const turn=gap>0?'<p class="ar-turn">Battement estimé '+gap+' min</p>':'';
    return turn+renderRun(run,{...a,c:{...a.c,vehicle:''}},1000+i,'Course possible · non confirmée',false);
   }).join('');
  }
 }
 if(a.c.toDepot)html+='<p class="ar-depot"><strong>Retour dépôt '+esc(a.c.to)+' '+esc(a.c.endText)+'</strong></p>';
 if(r.options?.length){
  html+='<h3>Autres départs du terminus</h3><p class="ar-muted">Courses de la ligne, sans lien confirmé avec votre voiture. Elles ne sont pas ajoutées à votre service.</p>'+
   r.options.map((run,i)=>'<details class="ar-options"><summary>'+hh(at(run.anchor))+' · '+esc(run.destination)+'</summary>'+renderRun(run,a,1000+i,'',false)+'</details>').join('');
 }
 const scroll=a.dialog?.scrollTop;
 const openOptions=new Set(Array.from(body.querySelectorAll?.('details.ar-run[open]')||[],x=>Number(x.dataset.run)).filter(i=>i>=1000));
 body.innerHTML=html;
 if(body.querySelectorAll)for(const course of body.querySelectorAll('details.ar-run')){
  const i=Number(course.dataset.run);
  course.open=i>=1000?openOptions.has(i):!!a.openRuns?.has(i);
  // Only a user activation changes the selected course. Browser toggle events
  // are asynchronous, including those from programmatic opening and old DOM.
  // Replaying them can make two courses repeatedly reopen one another.
  if(i<1000)course.querySelector('summary')?.addEventListener('click',event=>{
   if(!course.isConnected||active!==a)return;
   event.preventDefault();
   if(!a.openRuns)a.openRuns=new Set();
   if(course.open&&i!==currentCourseIndex(a)){course.open=false;a.openRuns.delete(i);a.manualCourse=i}
   else {a.manualCourse=i;openOnlyCourse(a,i)}
  });
 }
 if(Number.isFinite(scroll))a.dialog.scrollTop=scroll;
 updatePosition(a);
}
async function loadOjpOnly(a){
 if(a.busy)return;
 a.busy=true;a.remaining=a.background?6:MAX_REQUESTS;a.ojpDeadline=Date.now()+OJP_TOTAL_TIMEOUT;a.refresh.disabled=true;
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
  if(!stateCurrent(a))return;
  if(!a.ctx?.isCurrent()) {a.result=null;a.body.textContent='Session indisponible. Fermez cette fiche.';}
  else if(a.result) {
   // Never leave a previous estimate labelled as current after a failed refresh.
   a.stale=true;draw(a);a.body.insertAdjacentHTML('afterbegin','<p class="ar-alert">Actualisation impossible : '+esc(e.message)+' · horaires précédemment reçus, sans temps réel.</p>');
  }else {a.loadError=true;a.body.innerHTML='<p class="ar-alert">Parcours non garanti · '+esc(e.message)+'</p>';}
  a.updated.textContent='';
 }finally{a.busy=false;if(stateCurrent(a))a.refresh.disabled=false}
}
// Public GTFS timetable already distributed by AS Calendrier. It is used to
// search feasible chains, never as proof of the internal TL vehicle assignment.
let timetablePromise;
function timetable(){
 if(!timetablePromise){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 timetablePromise=fetch('./tl-relay-schedule-v1.json',{cache:'force-cache',signal:controller.signal}).then(r=>{
  if(!r.ok)throw Error('Horaires publics indisponibles');return r.json();
 }).then(async data=>{
  if(!data.gzip)return data;
  if(typeof DecompressionStream!=='function')throw Error('Horaires publics compressés non pris en charge');
  const bytes=Uint8Array.from(atob(data.gzip),v=>v.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
 }).catch(()=>{timetablePromise=null;return null;}).finally(()=>clearTimeout(timer));
 }
 return timetablePromise;
}
const SEC_DAY=86400;
const civilDay=(date,offset)=>new Date(Date.parse(date+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);
const DEPOT_COORD={BO:[46.534212,6.630558],DBOT:[46.534212,6.630558],DP:[46.52967,6.59799],DPO:[46.52967,6.59799],DD:[46.523838,6.532411],DO:[46.522536,6.567208]};
const depotAccessCache=new WeakMap();
function stopCoord(name){const hit=WORKER_MODE?plannerCoords?.get(name):window.asTLStopCoord?.(name);return Array.isArray(hit)&&hit.length===2?hit:null}
function metresBetween(a,b){
 if(!a||!b)return Infinity;
 const rad=x=>x*Math.PI/180,dLat=rad(b[0]-a[0]),dLon=rad(b[1]-a[1]);
 const s=Math.sin(dLat/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(dLon/2)**2;
 return 2*6371000*Math.asin(Math.min(1,Math.sqrt(s)));
}
function depotHopSeconds(metres){
 if(!Number.isFinite(metres))return null;
 // Road distance is longer than the straight line; 22 km/h plus a 2 min floor for leaving the depot.
 return Math.max(120,Math.round(metres*1.35/(22/3.6)));
}
function lineRunSeconds(data,c){
 let byDate=depotAccessCache.get(data);
 if(!byDate){byDate=new Map();depotAccessCache.set(data,byDate)}
 const key=lineCode(c.line)+'|'+c.date;
 if(byDate.has(key))return byDate.get(key);
 const entry=data.lines?.[lineCode(c.line)],best=new Map();
 if(entry){
  const [patterns,rows]=entry,masks=new Map();
  const baseDay=Math.round((Date.parse(c.date+'T00:00:00Z')-Date.parse(data.start+'T00:00:00Z'))/86400000);
  for(const row of rows){
   const pattern=patterns[row[0]],base=row[1];
   if(!pattern||pattern.length<6||pattern.length%3!==0||!Number.isFinite(base))continue;
   if(!masks.has(row[2]))masks.set(row[2],atob(data.masks[row[2]]||''));
   const mask=masks.get(row[2]);
   for(let shift=-1;shift<=1;shift++){
    const di=baseDay+shift;
    if(di<0||di>=data.days||!(mask.charCodeAt(di>>3)&(1<<(di&7))))continue;
    const calls=[];
    for(let i=0;i<pattern.length;i+=3){
     const s=data.stops[pattern[i]];
     if(s)calls.push({name:s[0],dep:base+shift*SEC_DAY+pattern[i+2],arr:base+shift*SEC_DAY+pattern[i+1]});
    }
    for(let i=0;i<calls.length;i++)for(let j=i+1;j<calls.length;j++){
     const dt=calls[j].arr-calls[i].dep;
     if(dt<=0)continue;
     const edge=calls[i].name+'\n'+calls[j].name;
     if(!best.has(edge)||best.get(edge)>dt)best.set(edge,dt);
    }
   }
  }
 }
 byDate.set(key,best);
 return best;
}
// One multi-source shortest-path calculation per line, civil day, depot and
// direction. The previous implementation repeated a full graph traversal for
// every candidate stop, even when computing the same terminal hundreds of times.
const depotDistanceCache=new WeakMap();
function depotDistances(edges,depot,code,side){
 let byDepot=depotDistanceCache.get(edges);
 if(!byDepot){byDepot=new Map();depotDistanceCache.set(edges,byDepot)}
 const key=code+'|'+side;
 if(byDepot.has(key))return byDepot.get(key);
 const graph=new Map(),names=new Set(),dist=new Map(),pending=new Set();
 for(const [edge,dt] of edges){
  const cut=edge.indexOf('\n'),from=edge.slice(0,cut),to=edge.slice(cut+1);
  names.add(from);names.add(to);
  const a=side==='to'?to:from,b=side==='to'?from:to;
  if(!graph.has(a))graph.set(a,[]);
  graph.get(a).push([b,dt]);
 }
 for(const name of names){
  const hop=depotHopSeconds(metresBetween(depot,stopCoord(name)));
  if(hop!=null){dist.set(name,hop);pending.add(name)}
 }
 // All travel weights are positive. This computes exactly the minimum
 // depot hop + public route time, in the same direction as the old search.
 while(pending.size){
  let name=null,best=Infinity;
  for(const n of pending){const d=dist.get(n);if(d<best){best=d;name=n}}
  if(name===null)break;
  pending.delete(name);
  for(const [next,dt] of graph.get(name)||[]){
   const cand=best+dt;
   if(!dist.has(next)||cand<dist.get(next)){dist.set(next,cand);pending.add(next)}
  }
 }
 byDepot.set(key,dist);
 return dist;
}
function depotAccessSeconds(data,c,stopName,side){
 const code=depotCode(side==='to'?c.to:c.from),depot=DEPOT_COORD[code],edges=lineRunSeconds(data,c);
 if(!depot||!stopName||!edges.size||(WORKER_MODE?!plannerCoords:typeof window.asTLStopCoord!=='function'))return null;
 const result=depotDistances(edges,depot,code,side).get(stopName);
 // An isolated stop with a known location can still use the same direct
 // depot hop allowed by the original algorithm.
 const direct=depotHopSeconds(metresBetween(depot,stopCoord(stopName)));
 return Number.isFinite(result)?direct==null?result:Math.min(result,direct):direct;
}
function lineServesStart(data,c,line){
 if(!data||!c?.date||!c.startStop||!Number.isInteger(c.startMinute))return false;
 const entry=data.lines?.[lineCode(line)];
 if(!entry)return false;
 const baseDay=Math.round((Date.parse(c.date+'T00:00:00Z')-Date.parse(data.start+'T00:00:00Z'))/86400000);
 if(!Number.isFinite(baseDay)||baseDay<0||baseDay>=data.days)return false;
 const [patterns,rows]=entry,masks=new Map();
 const placeMatch=(s,v)=>!!s&&!!v&&root(s[2])===v.root&&(!v.quai||norm(s[1])===norm(v.quai));
 for(const row of rows){
  const pattern=patterns[row[0]],base=row[1];
  if(!pattern||pattern.length<6||pattern.length%3!==0||!Number.isFinite(base))continue;
  if(!masks.has(row[2]))masks.set(row[2],atob(data.masks[row[2]]||''));
  const mask=masks.get(row[2]);
  for(let shift=-1;shift<=0;shift++){
   const di=baseDay+shift;
   if(di<0||di>=data.days||!(mask.charCodeAt(di>>3)&(1<<(di&7))))continue;
   for(let i=0;i<pattern.length;i+=3){
    const s=data.stops[pattern[i]],a=base+shift*SEC_DAY+pattern[i+1],b=base+shift*SEC_DAY+pattern[i+2];
    if(placeMatch(s,c.startStop)&&[a,b].some(v=>Math.floor(v/60)===c.startMinute))return true;
   }
  }
 }
 return false;
}
function resolveDutyLine(data,c){
 const current=lineCode(c?.line);
 if(!data||!c||c.fromDepot||!c.startStop)return current;
 if(current&&lineServesStart(data,c,current))return current;
 const hits=Object.keys(data.lines||{}).filter(line=>lineServesStart(data,c,line)).map(lineCode);
 if(hits.length===1)return hits[0];
 const vehicle=String(c.vehicle||'').trim().match(/^([MN]?\d+)\s*[-–]\s*\d+$/i);
 const preferred=[c.storedLine,vehicle&&vehicle[1],current].map(lineCode).filter(Boolean);
 const prefHits=[...new Set(hits.filter(line=>preferred.includes(line)))];
 return prefHits.length===1?prefHits[0]:current;
}
function partnerLine(line){
 const n=lineCode(line);
 return n==='45'?'46':n==='46'?'45':'';
}
function civilLineTrips(data,date,line){
 const entry=data?.lines?.[lineCode(line)];
 if(!entry||!date)return [];
 const baseDay=Math.round((Date.parse(date+'T00:00:00Z')-Date.parse(data.start+'T00:00:00Z'))/86400000);
 if(!Number.isFinite(baseDay)||baseDay<0||baseDay>=data.days)return [];
 const [patterns,rows]=entry,masks=new Map(),out=[];
 for(const row of rows){
  const pattern=patterns[row[0]],base=row[1];
  if(!pattern||pattern.length<6||pattern.length%3!==0||!Number.isFinite(base))continue;
  if(!masks.has(row[2]))masks.set(row[2],atob(data.masks[row[2]]||''));
  const mask=masks.get(row[2]);
  if(!(mask.charCodeAt(baseDay>>3)&(1<<(baseDay&7))))continue;
  const origin=data.stops[pattern[0]],destination=data.stops[pattern[pattern.length-3]];
  if(!origin||!destination)continue;
  out.push({line:lineCode(line),dep:base+pattern[2],arr:base+pattern[pattern.length-2],origin:origin[0],dest:destination[0]});
 }
 return out;
}
function interlinedDay(data,date,line){
 const partner=partnerLine(line);
 if(!partner||!data?.lines?.[lineCode(line)]||!data.lines[partner])return false;
 const bois='Epalinges, Bois-Murat';
 const all=[...civilLineTrips(data,date,line),...civilLineTrips(data,date,partner)];
 let same=0,other=0;
 for(const t of all){
  if(t.dest!==bois||t.arr<6*3600||t.arr>20*3600)continue;
  const next=all.filter(n=>n.origin===bois&&n.dep>=t.arr&&n.dep-t.arr<=8*60).sort((a,b)=>a.dep-b.dep||a.line.localeCompare(b.line))[0];
  if(!next)continue;
  if(next.line===t.line)same++;else other++;
 }
 return other>=8&&other>same;
}
function dutyLines(data,c){
 const line=lineCode(c?.line);
 return line&&interlinedDay(data,c.date,line)?[line,partnerLine(line)]:[line].filter(Boolean);
}
function boisMuratRoot(data){
 const hit=(data?.stops||[]).find(s=>s&&s[0]==='Epalinges, Bois-Murat');
 return hit?root(hit[2]):'';
}
function collectDutyTrips(data,c,first,last,endRequired,wholeDay=false){
 const baseDay=Math.round((Date.parse(c.date+'T00:00:00Z')-Date.parse(data.start+'T00:00:00Z'))/86400000);
 if(!Number.isFinite(baseDay)||baseDay<0||baseDay>=data.days)return [];
 const masks=new Map(),journeys=new Map(),duty=lineCode(c.line);
 const placeMatch=(s,v)=>!!s&&!!v&&root(s[2])===v.root&&(!v.quai||norm(s[1])===norm(v.quai));
 for(const line of dutyLines(data,c)){
  const entry=data.lines?.[line];
  if(!entry)continue;
  const [patterns,rows]=entry;
  // A service dated the previous day may have calls after midnight.
  for(const row of rows){
   const pattern=patterns[row[0]],base=row[1],ref=row[3];
   if(!pattern||pattern.length<6||pattern.length%3!==0||!Number.isFinite(base))continue;
   if(!masks.has(row[2]))masks.set(row[2],atob(data.masks[row[2]]||''));
   const mask=masks.get(row[2]);
   for(let shift=-1;shift<=Math.floor(last/SEC_DAY);shift++){
    const di=baseDay+shift;
    if(di<0||di>=data.days||!(mask.charCodeAt(di>>3)&(1<<(di&7))))continue;
    const departure=base+shift*SEC_DAY+pattern[2],arrival=base+shift*SEC_DAY+pattern[pattern.length-2];
    if(!Number.isFinite(departure)||!Number.isFinite(arrival)||arrival<=departure)continue;
    // The terminus queue needs every trip of the operating day. Previous-day
    // trips stay only when they still run after midnight.
    if(wholeDay){if(shift<0&&arrival<0)continue;if(departure>Math.max(last,SEC_DAY))continue;}
    else if(arrival<first||departure>last)continue;
    const origin=data.stops[pattern[0]],destination=data.stops[pattern[pattern.length-3]];
    if(!origin||!destination)continue;
    const key=[line,civilDay(c.date,shift),ref,departure,arrival,origin[3],destination[3]].join('|');
    if(journeys.has(key))continue;
    let startMatch=false,endMatch=false;
    for(let i=0;i<pattern.length;i+=3){
     const s=data.stops[pattern[i]],a=base+shift*SEC_DAY+pattern[i+1],b=base+shift*SEC_DAY+pattern[i+2];
     if(line===duty&&placeMatch(s,c.startStop)&&[a,b].some(v=>Math.floor(v/60)===c.startMinute))startMatch=true;
     if((endRequired||c.endStop)&&placeMatch(s,c.endStop)&&[a,b].some(v=>Math.floor(v/60)===c.endMinute))endMatch=true;
    }
    journeys.set(key,{key,ref,line,shift,base:base+shift*SEC_DAY,pattern,departure,arrival,origin,destination,startMatch,endMatch});
   }
  }
 }
 const trips=[...journeys.values()].sort((a,b)=>a.departure-b.departure||a.arrival-b.arrival||a.key.localeCompare(b.key));
 if(!wholeDay)return trips;
 // After the night service, buses leave the terminus. A daytime duty must not
 // keep those overnight arrivals in the morning queue.
 const night=trips.filter(t=>t.shift<0);
 if(!night.length)return trips;
 const lastNight=Math.max(...night.map(t=>t.arrival));
 const day=trips.filter(t=>t.shift>=0);
 if(!day.length)return trips;
 const firstDay=Math.min(...day.map(t=>t.departure));
 if(firstDay-lastNight>90*60&&first>lastNight)return day;
 return trips;
}
function canFollow(prev,next,boisRoot){
 if(!prev||!next)return false;
 if(prev.line===next.line)return true;
 return !!boisRoot&&root(prev.destination[2])===boisRoot&&root(next.origin[2])===boisRoot;
}
// Line 17 turns at a single stand. Croix-Péage cannot hold three buses, so the
// bus that has just arrived takes the next departure. At Renens VD, gare the
// same published minute is the bus already leaving; the arrival waits for the
// following departure.
function line17StandLinks(trips){
 const next=new Map(),byOrigin=new Map();
 for(const t of trips){
  if(t.line!=='17')continue;
  const key=root(t.origin[2]);
  if(!byOrigin.has(key))byOrigin.set(key,[]);
  byOrigin.get(key).push(t);
 }
 for(const list of byOrigin.values())list.sort((a,b)=>a.departure-b.departure||a.key.localeCompare(b.key));
 for(const t of trips){
  if(t.line!=='17')continue;
  const place=t.destination[0];
  const renens=place==='Renens VD, gare',croix=place==='Villars-Ste-Croix, Croix-Péage';
  if(!renens&&!croix)continue;
  const deps=byOrigin.get(root(t.destination[2]))||[];
  const arrived=Math.floor(t.arrival/60);
  const n=deps.find(d=>renens?Math.floor(d.departure/60)>arrived:d.departure>=t.arrival);
  if(n)next.set(t.key,n);
 }
 return next;
}
function terminusLinks(trips,boisRoot){
 const next=new Map(),terms=new Map();
 const queueKey=t=>boisRoot&&root(t.destination[2])===boisRoot?'bois:'+root(t.destination[2]):t.line+'|'+root(t.destination[2]);
 const depKey=t=>boisRoot&&root(t.origin[2])===boisRoot?'bois:'+root(t.origin[2]):t.line+'|'+root(t.origin[2]);
 for(const t of trips){
  const arrive=queueKey(t),depart=depKey(t);
  if(!terms.has(arrive))terms.set(arrive,[]);
  if(!terms.has(depart))terms.set(depart,[]);
  terms.get(arrive).push({kind:'arr',minute:Math.floor(t.arrival/60),trip:t});
  terms.get(depart).push({kind:'dep',minute:Math.floor(t.departure/60),trip:t});
 }
 for(const events of terms.values()){
  events.sort((a,b)=>a.minute-b.minute||(a.kind==='dep'?-1:1)-(b.kind==='dep'?-1:1)||a.trip.key.localeCompare(b.trip.key));
  const waiting=[];
  let open=null;
  for(const e of events){
   if(e.kind==='dep'){
    const idx=waiting.findIndex(bus=>canFollow(bus,e.trip,boisRoot));
    if(idx>=0)next.set(waiting.splice(idx,1)[0].key,e.trip);
    else open=e.trip;
   }else if(open&&Math.floor(open.departure/60)===e.minute&&canFollow(e.trip,open,boisRoot)){
    next.set(e.trip.key,open);
    open=null;
   }else waiting.push(e.trip);
  }
 }
 return next;
}
function followTerminus(start,next,c,last,data){
 const path=[start];
 let cur=start;
 const reached=t=>{
  if(t.endMatch)return true;
  if(!c.toDepot)return false;
  const back=depotAccessSeconds(data,c,t.destination[0],'to');
  return back!=null&&t.arrival<=last-back&&last-t.arrival<=60*60;
 };
 while(path.length<60){
  if(reached(cur))return {path,endUnmatched:false};
  const n=next.get(cur.key);
  if(!n||n.departure>last+30*60)break;
  path.push(n);
  cur=n;
 }
 return {path,endUnmatched:!reached(cur)};
}
// If the exact relief is known but a depot turn cannot be established, retain
// a separate, illustrative public timetable continuation. It is never used
// as a confirmed vehicle chain, for live tracking or for alarms.
function possibleDepotContinuation(start,trips,c,last,data){
 const candidates=trips.filter(t=>t.departure>=start.arrival+60&&t.arrival<=last-5*60);
 const reachable=new Map([[start.key,{trip:start,path:[start],score:0}]]);
 const costs=new Map();
 const access=t=>{
  const name=t.destination[0];
  if(!costs.has(name))costs.set(name,depotAccessSeconds(data,c,name,'to'));
  return costs.get(name);
 };
 let best=null;
 for(const t of candidates){
  let selected=null;
  for(const previous of reachable.values()){
   const p=previous.trip,wait=(t.departure-p.arrival)/60;
   if(wait<1||wait>25||root(p.destination[2])!==root(t.origin[2])||!canFollow(p,t,''))continue;
   // Prefer ordinary turnarounds rather than very short or long waits.
   const score=previous.score+Math.abs(wait-7)+Math.max(0,wait-15)*2;
   if(!selected||score<selected.score)selected={trip:t,path:[...previous.path,t],score};
  }
  if(!selected)continue;
  reachable.set(t.key,selected);
  const gap=(last-t.arrival)/60,back=access(t);
  if(gap<5||gap>60||back==null)continue;
  // Depot travel via the public route is only a ranking proxy, not an exact
  // deadhead time. This does not certify the final technical trip.
  const score=Math.abs(gap-back/60)*4+selected.score/Math.max(1,selected.path.length-1);
  if(!best||score<best.score)best={score,path:selected.path};
 }
 return best?.path.slice(1)||[];
}
function proposedPlan(data,c){
 if(!data||!c.date||(!c.startStop&&!c.fromDepot)||(!c.endStop&&!c.toDepot))return null;
 const entry=data.lines?.[lineCode(c.line)],first=c.startMinute*60,last=c.endMinute*60;
 if(!entry||!Number.isFinite(first)||!Number.isFinite(last)||last<first||last-first>20*3600)return null;
 const trips=collectDutyTrips(data,c,first,last,true,true),boisRoot=boisMuratRoot(data);
 if(!trips.length)return null;
 // At each terminus the bus that arrived first leaves first. A departure is
 // not given to the bus that has just arrived while an earlier bus is waiting.
 const next=lineCode(c.line)==='17'?line17StandLinks(trips):terminusLinks(trips,boisRoot);
 const starts=[];
 const boards=t=>!!c.startStop&&root(t.origin[2])===c.startStop.root&&(!c.startStop.quai||norm(t.origin[1])===norm(c.startStop.quai))&&Math.floor(t.departure/60)===c.startMinute;
 for(const t of trips){
  if(t.startMatch){starts.push(t);continue}
  if(!c.fromDepot||t.departure<first||t.departure-first>60*60)continue;
  const pull=depotAccessSeconds(data,c,t.origin[0],'from');
  if(pull!=null&&t.departure>=first+pull)starts.push(t);
 }
 const boarded=starts.filter(boards);
 if(boarded.length)starts.splice(0,starts.length,...boarded);
 if(!starts.length)return null;
 const chains=starts.map(t=>({start:t,delay:c.fromDepot?(t.departure-first)/60:0,...followTerminus(t,next,c,last,data)}));
 const hit=chains.filter(x=>!x.endUnmatched).sort((a,b)=>a.delay-b.delay||a.path.length-b.path.length||a.start.key.localeCompare(b.start.key));
 // An exact public relief remains valid even if the following technical return
 // to a depot cannot be reconstructed. Keep only that unique first course;
 // never invent later turns or claim the depot return has been verified.
 const reliefOnly=!hit.length&&!c.fromDepot&&c.toDepot&&starts.length===1&&starts[0].startMatch;
 const chosen=hit[0]||(reliefOnly?{...chains[0],path:[chains[0].start]}:!c.fromDepot&&!c.toDepot?chains.sort((a,b)=>a.start.departure-b.start.departure||a.start.key.localeCompare(b.start.key))[0]:null);
 if(!chosen)return null;
 const solutions=(hit.length?hit:[chosen]).map(x=>({...x,path:x.endUnmatched?x.path.filter((t,i)=>i===0||t.departure<=last):x.path}));
 const times=new Map(),asTime=seconds=>{
  if(!Number.isFinite(seconds))return NaN;
  const minute=Math.floor(seconds/60),offset=Math.floor(minute/1440);
  if(!times.has(minute))times.set(minute,timeAt(civilDay(c.date,offset),minute-offset*1440));
  return times.get(minute)+(seconds-minute*60)*1000;
 };
 function materialize(t){
  const calls=[];
  for(let i=0;i<t.pattern.length;i+=3){
   const s=data.stops[t.pattern[i]];
   if(!s)return null;
   const a=asTime(t.base+t.pattern[i+1]),b=asTime(t.base+t.pattern[i+2]);
   if(!Number.isFinite(a)||!Number.isFinite(b))return null;
   calls.push({name:s[0],ref:s[3]||s[2],quai:s[1]||'',estimatedQuai:'',order:i/3+1,
    arrival:{planned:i===0?NaN:a,estimated:NaN,actual:NaN},
    departure:{planned:i===t.pattern.length-3?NaN:b,estimated:NaN,actual:NaN}});
  }
  const origin=calls[0],dest=calls[calls.length-1];
  return {id:t.key,journey:t.ref,line:t.line,operatingDay:civilDay(c.date,t.shift),source:'gtfs',verifyState:'À vérifier',
    operator:'',vehicle:'',origin:origin.name,destination:dest.name,originRef:origin.ref,destRef:dest.ref,
    calls,anchor:origin,complete:true,cancelled:false};
 }
 const runs=solutions[0].path.map(materialize);
 const estimatedRuns=reliefOnly?possibleDepotContinuation(chosen.start,trips,c,last,data).map(materialize).filter(Boolean):[];
 if(runs.some(r=>!r))return null;
 // Only expose the rival's times, not a second invented assignment.
 const alternative=solutions[1]?.path.map(t=>Math.floor(t.departure/60))||[];
 const pull=c.fromDepot?depotAccessSeconds(data,c,runs[0].origin,'from'):null;
 return {runs,alternative,wide:false,pullOutMin:pull==null?null:Math.ceil(pull/60),endUnmatched:!!solutions[0].endUnmatched,reliefOnly,estimatedRuns};
}
function startOnlyPlan(data,c){
 return proposedPlan(data,c);
}
function compatibleOjp(candidate,run){
 const first=candidate.calls[0],last=candidate.calls[candidate.calls.length-1],a=run.calls[0],b=run.calls[run.calls.length-1];
 if(!run.complete||root(a.ref)!==root(first.ref)||root(b.ref)!==root(last.ref)||
    !sameMinute(at(a),at(first))||!sameMinute(arr(b),arr(last)))return false;
 // Where OJP supplies the same journey identifier, it is the public course.
 if(candidate.journey&&run.journey===candidate.journey)return true;
 // Otherwise require identical dated station/time sequences, not just a
 // coincident departure, and accept only one matching OJP course.
 return candidate.calls.length===run.calls.length&&candidate.calls.every((p,i)=>
  root(p.ref)===root(run.calls[i].ref)&&sameMinute(at(p),at(run.calls[i])));
}
function planStatus(a){
 const r=a.result,checked=r.runs.filter(x=>x.source==='ojp').length;
 const conflicts=r.runs.some((x,i)=>i>0&&r.runs[i-1].vehicle&&x.vehicle&&
   r.runs[i-1].operator&&x.operator&&!sameVehicle(r.runs[i-1],x));
 r.conflict=conflicts;
 r.message='Enchaînement estimé à partir des horaires publics et des heures de la tranche. Affectation de la voiture '+(a.c.vehicle||a.c.line)+' non garantie. '+
  checked+'/'+r.runs.length+' courses vérifiées auprès d’OJP.'+
  (r.wide?' Des battements prolongés ont été nécessaires.':'')+
  (a.c.fromDepot&&a.c.toDepot?' Les deux bornes sont des dépôts ; aucune relève publique ne confirme cette proposition.':'')+
  (r.alternative.length?' D’autres enchaînements horaires sont possibles.':'')+
  (r.reliefOnly?' Relève identifiée ; suite du service et retour dépôt non confirmés.':r.endUnmatched?' L’heure de fin '+a.c.endText+' à '+a.c.to+' ne correspond à aucun passage publié de la ligne '+a.c.line+' à cet arrêt.':'')+
  (conflicts?' OJP signale des références de véhicules différentes sur des courses consécutives ; ce parcours ne peut pas être considéré comme une affectation.':'');
}
// Preserve previously reported actual stop times for the same dated journey;
// do not preserve old VehicleAtStop flags, which are only current snapshots.
function mergeOjpRun(previous,next){
 const line=previous?.line||next?.line;
 if(!previous?.journey||previous.journey!==next.journey||!previous.operatingDay||previous.operatingDay!==next.operatingDay||
  previous.calls.length!==next.calls.length||!previous.calls.every((p,i)=>root(p.ref)===root(next.calls[i].ref)&&sameMinute(at(p),at(next.calls[i]))))return {...next,line};
 return {...next,line,calls:next.calls.map((p,i)=>{
  const old=previous.calls[i],carry=(kind)=>Number.isFinite(p[kind].actual)||!Number.isFinite(old[kind].actual)?p[kind]:{...p[kind],actual:old[kind].actual};
  return {...p,arrival:carry('arrival'),departure:carry('departure')};
 })};
}
// One extra request for the currently relevant stop only, while the view is open.
// The normal two-minute refresh still verifies the chain of courses.
function workVisible(){
 return !document.hidden||((typeof window.asNativeCalendarDuty==='function'||/\bASLauncherAndroid\//.test(navigator.userAgent||''))&&Number.isFinite(window.asLauncherDutyHeartbeat)&&Date.now()-window.asLauncherDutyHeartbeat<20000);
}
async function refreshCurrentStop(a){
 if(a.busy||!alive(a)||navigator.onLine===false||(document.hidden&&!(a.work&&workVisible()))||!a.result)return;
 const now=Date.now(),c=a.c,r=a.result;
 if(!positionDay(c,now)||(now<c.start-30*MIN&&!approachWindow(c,r,a.stale,now))||now>c.end+120*MIN)return;
 const pos=routePosition(c,r,a.stale,now);
 if(pos?.courseIndex==null)return;
 const run=r.runs[pos.courseIndex];
 if(!run?.complete||run.cancelled)return;
 // Shortly after a departure, look for the actual departure at the previous
 // stop; near the next stop, prefer its arrival/presence.
 let i=pos.stopIndex;
 if(pos.phase==='travel'&&pos.departure&&now-pos.departure.t<=45*1000&&pos.arrival?.t-now>25*1000&&pos.previousIndex!=null)i=pos.previousIndex;
 const p=run.calls[i],time=at(p);
 if(!Number.isFinite(time)||!p?.ref)return;
 a.busy=true;a.remaining=1;a.ojpDeadline=Date.now()+OJP_TOTAL_TIMEOUT;
 try{
  const result=await pageRuns(a,{ref:p.ref,name:p.name,root:root(p.ref)},time-2*MIN,time+2*MIN,1);
  ensure(a);
  const matching=result.runs.filter(x=>compatibleOjp(run,x)&&root(x.anchor.ref)===root(p.ref)&&matches(x.anchor,time)&&
   (run.source!=='ojp'||!run.journey||!run.operatingDay||(x.journey===run.journey&&x.operatingDay===run.operatingDay))&&
   (r.planned||!r.linked||!run.vehicle||!x.vehicle||sameVehicle(run,x)));
  if(matching.length===1){
   r.runs[pos.courseIndex]=mergeOjpRun(run,{...matching[0],source:'ojp',checkedAt:Date.now(),verifyState:'Horaire OJP'});
   a.stale=false;
   if(r.planned)planStatus(a);
   draw(a);
  }
 }catch(e){/* A failed targeted lookup is not evidence that the vehicle left. */}
 finally{a.busy=false}
}

async function verifyPlan(a,liveOnly=false){
 const r=a.result,c=a.c;
 if(!r?.planned||!alive(a)||a.busy)return;
 a.busy=true;a.remaining=a.background?6:MAX_REQUESTS;a.ojpDeadline=Date.now()+OJP_TOTAL_TIMEOUT;a.refresh.disabled=true;
 try{
  const now=Date.now(),today=positionDay(c,now);
  if(navigator.onLine===false){a.stale=true;planStatus(a);draw(a);return} a.stale=false;
  let indices=r.plannedRuns.map((_,i)=>i);
  if(today)indices.sort((i,j)=>Math.abs(at(r.plannedRuns[i].calls[0])-now)-Math.abs(at(r.plannedRuns[j].calls[0])-now));
  if(liveOnly)indices=indices.filter(i=>{
   const trip=r.plannedRuns[i],start=at(trip.calls[0]),end=arr(trip.calls[trip.calls.length-1]),live=r.runs[i];
   const last=live?.calls?.[live.calls.length-1],forecast=realtimeFresh(live||{},now,a.stale)?last?.arrival?.estimated:NaN;
   const until=Number.isFinite(forecast)?Math.min(end+120*MIN,Math.max(end,forecast)):end;
   return now>=start-25*MIN&&now<=until+15*MIN;
  }).slice(0,3);
  let cursor=0;
  const check=async()=>{
   while(cursor<indices.length&&a.remaining>0){
    ensure(a);
    const i=indices[cursor++],candidate=r.plannedRuns[i],origin=candidate.calls[0],time=at(origin);
    try{
     const stop={ref:origin.ref,name:origin.name,root:root(origin.ref)};
     const response=await pageRuns(a,stop,time-2*MIN,time+2*MIN,2);
     ensure(a);
     const matches=response.runs.filter(x=>compatibleOjp(candidate,x));
     const exact=matches.filter(x=>x.journey&&x.journey===candidate.journey);
     const pool=exact.length?exact:matches;
     if(pool.length===1){
      r.runs[i]=mergeOjpRun(r.runs[i],{...pool[0],source:'ojp',checkedAt:Date.now(),verifyState:'Horaire OJP'});
     }else{
      r.runs[i]={...candidate,verifyState:'Non confirmé par OJP'};
     }
    }catch(e){
     ensure(a);r.runs[i]={...candidate,verifyState:'OJP indisponible'};
    }
    planStatus(a);draw(a);
   }
  };
  // Limit concurrency and total calls shared with the legacy OJP feature.
  await Promise.all([check(),check()]);
  ensure(a);
  for(let i=0;i<r.runs.length;i++)if(r.runs[i].verifyState==='À vérifier')r.runs[i]={...r.runs[i],verifyState:'OJP non consulté (limite de requêtes)'};
  planStatus(a);draw(a);
  a.updated.textContent='Horaires publics · Contrôle OJP à '+hh(Date.now())+(today?' · temps réel seulement si fourni':' · horaires prévus');
 }catch(e){
  if(alive(a)){planStatus(a);draw(a);a.updated.textContent='Contrôle OJP interrompu.';}
 }finally{a.busy=false;if(stateCurrent(a))a.refresh.disabled=false}
}
const routePlanMemo=new WeakMap();
function memoizedPlan(data,c){
 if(!data)return null;
 let cache=routePlanMemo.get(data);if(!cache){cache=new Map();routePlanMemo.set(data,cache)}
 const k=JSON.stringify([c.date,c.line,c.startMinute,c.endMinute,c.from,c.to,c.fromDepot,c.toDepot,c.startStop,c.endStop]);
 if(cache.has(k))return cache.get(k);
 const plan=proposedPlan(data,c);
 if(cache.size>=6)cache.delete(cache.keys().next().value);
 cache.set(k,plan);return plan;
}
// The journey planner may traverse thousands of public trips. Do it off the UI
// thread. One worker stores the public data and memoizes the same algorithm.
let plannerWorker=null,plannerData=null,plannerSeq=0;
const plannerPending=new Map();
function stopPlanner(error){
 const w=plannerWorker;plannerWorker=null;plannerData=null;
 if(w)w.terminate();
 for(const job of plannerPending.values()){clearTimeout(job.timer);job.reject(error)}
 plannerPending.clear();
}
function queryPlanner(data,c,kind){
 if(!data)return Promise.resolve(kind==='line'?lineCode(c.line):null);
 if(!ROUTE_SCRIPT||typeof Worker!=='function')return new Promise((resolve,reject)=>setTimeout(()=>{
  try{resolve(kind==='line'?resolveDutyLine(data,c):memoizedPlan(data,c))}catch(e){reject(e)}
 },0));
 if(!plannerWorker){
  try{
   const w=new Worker(ROUTE_SCRIPT);
   plannerWorker=w;
   w.onmessage=event=>{
    if(plannerWorker!==w)return;
    const {id,result,error}=event.data||{},job=plannerPending.get(id);
    if(!job)return;
    plannerPending.delete(id);clearTimeout(job.timer);
    if(error)job.reject(Error(error));else job.resolve(result);
   };
   w.onerror=()=>{if(plannerWorker===w)stopPlanner(Error('Calcul des horaires indisponible'))};
   w.onmessageerror=w.onerror;
  }catch(e){return Promise.reject(Error('Calcul des horaires indisponible'))}
 }
 const w=plannerWorker,id=++plannerSeq;
 // Only public station coordinates/timetable data go to the worker. Never a
 // session, token, driver name or other private scheduling fields.
 const context={};
 for(const key of ['date','line','storedLine','startMinute','endMinute','from','to','fromDepot','toDepot','startStop','endStop','vehicle'])context[key]=c[key];
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{if(plannerWorker===w)stopPlanner(Error('Délai de calcul des horaires dépassé'))},15000);
  plannerPending.set(id,{resolve,reject,timer});
  try{
   if(plannerData!==data){
    const coords=typeof window.asTLStopCoord==='function'?[...new Set(data.stops.map(s=>s[0]))].map(name=>[name,stopCoord(name)]).filter(([,x])=>x):null;
    w.postMessage({id,kind,context,data,coords});plannerData=data;
   }else w.postMessage({id,kind,context});
  }catch(e){stopPlanner(e)}
 });
}
async function load(a,liveOnly=false){
 if(a.busy)return;
 if(liveOnly&&a.result?.planned){await verifyPlan(a,true);return;}
 const c=a.c;
 if(!a.ctx||!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.end<c.start||c.end-c.start>20*3600000)
  return loadOjpOnly(a);
 a.busy=true;a.refresh.disabled=true;
 let plan=null,planError=null;
 try{
  if(!a.result)a.body.innerHTML='<p role="status">Recherche des courses entre le début et la fin de la tranche…</p>';
  // Yield before decoding the timetable, then keep the UI responsive.
  await new Promise(resolve=>setTimeout(resolve,0));ensure(a);
  const data=await timetable();ensure(a);
  if(data){
   const line=await queryPlanner(data,c,'line');ensure(a);
   if(line&&lineCode(line)!==lineCode(c.line)){
    c.line=line;a.c.line=line;
    c.startStop=resolve({label:c.fromLabel,official:c.fromOfficial,quai:c.fromQuai,line:c.line});
    c.endStop=resolve({label:c.toLabel,official:c.toOfficial,quai:c.toQuai,line:c.line});
   }
  }
  plan=await queryPlanner(data,c,'plan');ensure(a);
 }catch(e){if(!alive(a))return;planError=e;}
 finally{a.busy=false;if(stateCurrent(a))a.refresh.disabled=false;}
 if(!alive(a))return;
 if(planError){
  if(a.result){a.stale=true;draw(a)}
  else if(!a.background)a.body.innerHTML='<p class="ar-alert">Calcul des horaires indisponible. Fermez la fiche puis réessayez.</p>';
  a.updated.textContent='Calcul des horaires interrompu.';
  return;
 }
 if(!plan){
  if(c.fromDepot||c.toDepot){
   a.stale=false;a.result={runs:[],message:'Aucun enchaînement public compatible trouvé entre le dépôt et la relève. Les trajets techniques ne sont pas publiés dans OJP.'};draw(a);return;
  }
  if(a.work&&navigator.onLine===false)return;
  return loadOjpOnly(a);
 }
 a.stale=false;
 a.result={...plan,planned:true,plannedRuns:plan.runs,runs:[...plan.runs]};
 planStatus(a);draw(a);
 a.updated.textContent='Horaires publics · Contrôle OJP en cours…';
 await verifyPlan(a,!!a.background);
}

// A depot-to-same-depot tranche without a line is an unassigned reserve.
// Do not turn its planned depot into a claim about the driver's real location.
const depotNames={BO:'Dépôt de la Borde',DBOT:'Dépôt de la Borde',DD:'Dépôt de Denges',DP:'Dépôt de Perrelet',DPO:'Dépôt de Perrelet Ouest',DO:'Dépôt m1 d’Ecublens'};
function depotCode(value){const k=String(value||'').trim().toUpperCase();return k==='DBOT'?'BO':Object.prototype.hasOwnProperty.call(depotNames,k)?k:''}
function reserveTranche(c){
 const from=depotCode(c.from),to=depotCode(c.to);
 const assigned=/^[MN]?\d+(?:\s*[-–]\s*\d+)?$/i;
 return !!from&&from===to&&!assigned.test(String(c.line||'').trim())&&!assigned.test(String(c.vehicle||'').trim())&&
  [c.line,c.vehicle].every(v=>!v||/^(?:[-–—]+|r[eé]serve|res|rsv|r)$/i.test(String(v).trim()));
}
function scheduleContext(c){
 return {...c,reserve:reserveTranche(c),depotName:depotNames[depotCode(c.from)]||c.fromOfficial||c.from,
  fromDepot:c.fromDepot===true||!!depotCode(c.from)||/^d[eé]p[oô]t\b/i.test(c.fromOfficial||''),
  toDepot:c.toDepot===true||!!depotCode(c.to)||/^d[eé]p[oô]t\b/i.test(c.toOfficial||''),
  start:timeAt(c.date,c.startMinute),end:timeAt(c.date,c.endMinute),
  dutyStart:timeAt(c.date,c.dutyStartMinute),dutyEnd:timeAt(c.date,c.dutyEndMinute)};
}
function prepareContext(c){
 return {...scheduleContext(c),
  startStop:resolve({label:c.fromLabel,official:c.fromOfficial,quai:c.fromQuai,line:c.line}),
  endStop:resolve({label:c.toLabel,official:c.toOfficial,quai:c.toQuai,line:c.line})};
}
// Full duty timeline: shared by the detail and the personal calendar banner.
function countdown(target,now){
 const sec=Math.max(0,Math.ceil((target-now)/1000));
 return [Math.floor(sec/3600),Math.floor(sec%3600/60),sec%60].map(v=>String(v).padStart(2,'0')).join(':');
}
function sameDutyEntry(a,b){return !!a?.dutyId&&a.dutyId===b?.dutyId&&a.date===b.date&&a.index===b.index}
function dutySelection(entries,now,isLate=entryLate){
 const valid=entries.filter(e=>Number.isFinite(e.c.start)&&Number.isFinite(e.c.end)&&e.c.end>e.c.start).sort((a,b)=>a.c.start-b.c.start);
 if(!valid.length)return {kind:'unknown',text:'Horaires de service indisponibles'};
 const first=valid[0],last=valid[valid.length-1],c=first.c;
 const start=Number.isFinite(c.dutyStart)?Math.min(c.start,c.dutyStart):c.start;
 const end=Number.isFinite(c.dutyEnd)?Math.max(last.c.end,c.dutyEnd):last.c.end;
 const visible=day(now)===c.date||(now>=start&&now<end+120*MIN);
 if(!visible)return {hidden:true};
 const phase=(kind,text,detail,target,related,entry=null,extra={})=>({kind,text,detail,target,related,entry,...extra});
 if(now<start)return phase('before','Service prévu à '+hh(start),c.dutyFrom||c.from,start,first);
 const active=valid.filter(e=>now>=e.c.start&&now<e.c.end);
 if(active.length>1)return phase('unknown','Tranches simultanées · position non déterminée','',end,first);
 if(active.length){
  const e=active[0];
  return phase(e.c.reserve?'reserve':'tranche','Tranche '+e.c.index,'',e.c.end,e,e);
 }
 const late=valid.filter(e=>!e.c.reserve&&now>=e.c.end&&now<e.c.end+120*MIN&&isLate(e,now)).pop();
 if(late)return phase('tranche','Tranche '+late.c.index,'',late.c.end,late,late,{late:true});
 if(now>=end)return phase('finished','Service terminé à '+hh(end),'',end,last);
 if(now<first.c.start){
  if(first.c.fromDepot&&!first.c.reserve)return phase('prep','Préparation du bus · '+first.c.depotName,'Sortie à '+hh(first.c.start),first.c.start,first);
  return phase('initial','Début de service','Début de tranche à '+hh(first.c.start),first.c.start,first);
 }
 const next=valid.find(e=>e.c.start>now);
 if(next){
  const previous=valid[valid.indexOf(next)-1],n=next.c;
  const prep=Math.max(0,Math.min(Number(n.prepMinutes)||0,(n.start-previous.c.end)/MIN));
  const transfer=n.gapKnown?Math.max(0,Math.min(Number(n.transferMinutes)||0,(n.start-previous.c.end)/MIN-prep)):0;
  const prepAt=n.start-prep*MIN,transferAt=prepAt-transfer*MIN;
  if(prep&&now>=prepAt)return phase('prep','Préparation du bus · '+n.depotName,'Sortie à '+hh(n.start),n.start,next);
  if(transfer&&now>=transferAt)return phase('transfer','Déplacement prévu · '+previous.c.to+' → '+n.from,'Reprise à '+hh(n.start),prepAt,next);
  return phase('pause',n.gapKnown?'Pause':'Pause / transition prévue',(transfer?'Déplacement à '+hh(transferAt)+' · ':'')+'Reprise à '+hh(n.start),transferAt,next);
 }
 return phase('closing','Fin de service en cours',(last.c.to&&c.dutyTo&&last.c.to!==c.dutyTo?'Déplacement prévu · '+last.c.to+' → '+c.dutyTo+' · ':'')+'Fin prévue à '+hh(end),end,last);
}
// Only follow a complete public course that matches the exact relief stop/time.
// Start at the actual/estimated (otherwise planned) departure from its terminus,
// not an arbitrary number of minutes before the shift.
function approachWindow(c,result,stale,now){
 if(c.index<2||c.reserve||c.fromDepot||!result?.runs?.length||result.ambiguous||result.conflict)return null;
 const run=result.runs[0],relief=findStart(run,c);
 if(!run.complete||run.cancelled||relief<1)return null;
 const origin=run.calls[0],stop=run.calls[relief];
 if(origin.skipped||stop.skipped)return null;
 if(result.alternative?.length&&!sameMinute(timeAt(c.date,result.alternative[0]),at(origin)))return null;
 const timeline=positionTimeline(run,now,stale),first=timeline.find(p=>p.i===0),last=timeline.find(p=>p.i===relief);
 if(!first||!last)return null;
 const fresh=realtimeFresh(run,now,stale);
 const reached=fresh&&((Number.isFinite(stop.arrival.actual)&&stop.arrival.actual<=now)||
  (Number.isFinite(stop.departure.actual)&&stop.departure.actual<=now)||
  (stop.vehicleAtStop&&realtimeFresh(run,now,stale,45000)&&Math.abs(now-last.arrival.t)<=5*MIN));
 if(now<first.departure.t||(now>=c.start&&(reached||now>=last.arrival.t)))return null;
 return {departureAt:first.departure.t,reliefAt:last.arrival.t,origin:origin.name,relief:stop.name,atRelief:reached||now>=last.arrival.t};
}
function entryApproach(e,now){
 const state=effectiveState(e);
 return approachWindow(e.c,state?.result,!!state?.stale||navigator.onLine===false,now);
}
function dutyWithApproach(entries,now){
 const phase=dutySelection(entries,now);
 const e=phase.related;
 if(e&&['pause','transfer','tranche','reserve'].includes(phase.kind)){
  const approach=entryApproach(e,now);
  if(approach){phase.approach=approach;phase.before=true}
  if(['tranche','reserve'].includes(phase.kind)&&!phase.before){
   const next=entries.find(x=>x.c.index===e.c.index+1&&x.c.start>now);
   const incoming=next&&entryApproach(next,now);
   if(incoming){phase.nextEntry=next;phase.nextApproach=incoming}
  }
 }
 return phase;
}
function phaseForDay(raw,now,view){
 const entries=(raw||[]).map(c=>({c:scheduleContext(c)}));
 const fresh=now-(view?.viewAt||0)<20000;
 const phase=dutySelection(entries,now,e=>navigator.onLine!==false&&sameDutyEntry(e.c,view)&&!!view.liveLate&&fresh);
 if(fresh&&view?.approach&&sameDutyEntry(phase.related?.c,view)&&['pause','transfer','tranche'].includes(phase.kind)&&now>=view.approach.departureAt&&(now<phase.related.c.start||now<view.approach.reliefAt)){
  phase.approach=view.approach;phase.before=true;
 }
 if(fresh&&phase.kind==='tranche'&&sameDutyEntry(phase.related?.c,view)&&view?.nextBus&&view.nextBus.index===phase.related.c.index+1){
  phase.nextBus=view.nextBus;
 }
 if(fresh&&phase.kind==='reserve'&&view?.previewOnly&&view.dutyId===phase.related.c.dutyId&&view.date===phase.related.c.date&&view.index===phase.related.c.index+1){
  phase.nextBus={index:view.index,title:view.title,detail:view.detail};
 }
 phase.nextService=nextServiceForPhase(phase,now);
 return phase;
}
function daySelection(entries,now){
 if(entries.some(e=>Number.isFinite(e.c.dutyStart)))return dutyWithApproach(entries,now);
 const valid=entries.filter(e=>Number.isFinite(e.c.start)&&Number.isFinite(e.c.end)&&e.c.end>e.c.start);
 const ongoing=valid.filter(e=>now>=e.c.start&&now<e.c.end);
 if(ongoing.length===1)return {entry:ongoing[0],before:false};
 if(ongoing.length>1)return {entry:null,text:'Tranches simultanées · position non déterminée'};
 if(!valid.length)return {entry:null,text:'Horaires de service indisponibles'};
 const late=valid.filter(e=>!e.c.reserve&&now>=e.c.end&&now<e.c.end+120*MIN&&entryLate(e,now)).sort((a,b)=>b.c.end-a.c.end)[0];
 if(late)return {entry:late,before:false,late:true};
 if(day(now)!==valid[0].c.date&&!valid.some(e=>day(e.c.end)===day(now)&&now>=e.c.start&&now<=e.c.end))return {entry:null,hidden:true};
 const next=valid.filter(e=>e.c.start>now).sort((a,b)=>a.c.start-b.c.start)[0];
 if(next&&now>=next.c.start-30*MIN&&!next.c.reserve)return {entry:next,before:true};
 if(next)return {entry:null,text:valid.some(e=>e.c.end<=now)?'Pause · prochaine tranche à '+hh(next.c.start):'Service prévu à '+hh(next.c.start)};
 return {entry:null,text:'Service terminé'};
}
// The compact view uses the same validated timeline as the route marker.
function eventClock(raw,pick,fresh,now){
 raw=raw||{};
 const actual=fresh&&Number.isFinite(raw.actual)&&raw.actual<=now;
 const real=actual?raw.actual:fresh&&Number.isFinite(raw.estimated)?raw.estimated:NaN;
 const time=pick?pick.t:Number.isFinite(real)?real:raw.planned;
 const observed=Number.isFinite(time)&&(pick?!!pick.live&&!pick.derived:Number.isFinite(real));
 const kind=observed?(pick?.kind==='actual'||!pick&&actual?'actual':'estimated'):'planned';
 const delta=observed&&Number.isFinite(raw.planned)?Math.round((time-raw.planned)/MIN):null;
 const delay=delta===null?'':delta>0?'Retard +'+delta+' min':delta<0?'Avance −'+Math.abs(delta)+' min':'À l’heure';
 return {time:hh(time),plannedTime:hh(raw.planned),kind,delay,live:observed};
}
function positionDetails(c,result,stale,now){
 const pos=routePosition(c,result,stale,now);
 if(!pos)return {name:'',source:'',time:'',live:false};
 if(pos.courseIndex==null)return {name:pos.text||'',source:'',time:'',live:false};
 const run=result.runs[pos.courseIndex],stop=run.calls[pos.stopIndex];
 const fresh=realtimeFresh(run,now,stale)&&pos.source.startsWith('Estimation');
 const arrival=eventClock(stop.arrival,pos.arrival,fresh,now);
 const departureRaw=pos.departureTiming||stop.departure;
 const departureFresh=pos.departureRunIndex==null?fresh:realtimeFresh(result.runs[pos.departureRunIndex],now,stale);
 const departure=pos.confirmedPresence&&!pos.departure?null:eventClock(departureRaw,pos.departure,departureFresh,now);
 const t=pos.phase==='travel'?(arrival.time==='—'?eventClock(stop.departure,pos.arrival,fresh,now):arrival):
  pos.phase==='layover'||pos.confirmedPresence&&!pos.departure?arrival:departure||arrival;
 return {name:stop.name,source:pos.source,time:t.time,plannedTime:t.plannedTime,
  status:pos.label+(t.delay?' · '+t.delay:''),label:pos.label,phase:pos.phase,delay:t.delay,movement:pos.movement||'',previousName:pos.previousName||'',live:t.live,marked:true,
  arrival,departure,direction:pos.phase==='travel'?String(run.destination||''):'',confirmedPresence:!!pos.confirmedPresence};
}
// Compact overview: one stop line with its displayed passing time and delay.
function shortStopName(name){
 return String(name||'').replace(/^(Lausanne|Pully|Prilly|Renens VD|Ecublens VD|Bussigny|Épalinges|Epalinges|Lutry|Chavannes-Renens),\s*/i,'');
}
function compactDayPosition(p){
 const label=String(p.label||'').split(' · ')[0],name=shortStopName(p.name);
 const theoretical=!p.source?.startsWith('Estimation');
 if(p.phase==='atStop'||p.phase==='layover'){
  const a=p.arrival,d=p.departure,arrival=a&&a.time!=='—'?'Arrivée'+(a.kind==='estimated'?' estimée':a.kind==='planned'?' prévue':'')+' '+a.time:'';
  const departure=d&&d.time!=='—'?'Départ '+(d.kind==='estimated'?'estimé ':d.kind==='planned'?'prévu ':'')+'à '+d.time+(d.delay?' - '+d.delay:''):p.confirmedPresence?'Départ en attente':'';
  return {name:[label,name].filter(Boolean).join(' - ')+(arrival?' · '+arrival:''),status:departure};
 }
 const clock=theoretical?(p.plannedTime&&p.plannedTime!=='—'?p.plannedTime:p.time):(p.time&&p.time!=='—'?p.time:p.plannedTime);
 const stop=[name,clock&&clock!=='—'?'à '+clock:''].filter(Boolean).join(' ');
 return {name:[theoretical?'Horaire prévu':'',label,stop,theoretical?'':p.delay].filter(Boolean).join(' - '),status:''};
}
function nextServiceForPhase(phase,now){
 const c=phase.related?.c;
 if(!c||!Number.isFinite(c.start)||c.start<=now||!(phase.kind==='pause'||(phase.kind==='transfer'&&phase.approach)))return null;
 const vehicle=c.reserve?'Réserve':[c.vehicle,c.line].map(v=>String(v||'').trim()).find(v=>v&&!/^[-–—]+$/.test(v))||'';
 const code=String(c.fromCode||c.from||'').trim();
 const place=/^[A-Z0-9_.-]{1,12}$/.test(code)?code:shortStopName(c.fromOfficial||c.from)||'—';
 return {label:'Prochain service'+(vehicle?' - '+vehicle:''),place,clock:hh(c.start),target:c.start};
}
let daySummary=null;
function summaryValid(s){return daySummary===s&&s.box.isConnected&&s.dialog.classList.contains('service-detail-dialog')&&
 !document.querySelector('#overlay')?.classList.contains('hidden')&&!!s.ctx?.isCurrent();}
function stopSummary(){if(daySummary){clearInterval(daySummary.timer);daySummary=null}}
function matchingWorkEntry(c){return workWatch?.entries.find(e=>sameDutyEntry(e.c,c))}
function matchingActive(c){return active&&sameDutyEntry(active.c,c)?active:null}
function effectiveState(entry){return matchingActive(entry.c)||matchingWorkEntry(entry.c)?.state||entry.state}
function stateCurrent(a){
 if(a.work)return workWatch&&workWatch.id===a.ownerId&&a.entry.state===a&&!matchingActive(a.c);
 return a.background?summaryValid(a.owner)&&a.entry.state===a&&!active:active===a&&a.dialog.isConnected;
}
function summaryState(s,entry){
 return {background:true,owner:s,entry,c:entry.c,ctx:s.ctx,dialog:s.dialog,body:document.createElement('div'),
  refresh:{disabled:false},updated:{textContent:''},result:null,busy:false,stale:false,lastRequest:0};
}
function routeView(c,a,now,selection){
 if(c.reserve)return {name:'Réserve · '+c.depotName,status:'Aucune ligne attribuée',highlight:false};
 const stale=!!a?.stale||navigator.onLine===false;
 const p=a?.result?positionDetails(c,a.result,stale,now):{name:navigator.onLine===false?'Connexion indisponible':a?.loadError?'Position indisponible':'Recherche de la position…'};
 if(p.marked){
  const compact=compactDayPosition(p);
  return {name:compact.name,status:(selection.before?'Avant la relève · Tranche '+c.index+(compact.status?' · ':''):'')+(compact.status||''),passingDetail:compact.status||'',direction:p.direction||'',highlight:!!p.source?.startsWith('Estimation')};
 }
 // At depot departure, the technical movement may not be in the public feed.
 const firstPublic=a?.result?.runs?.[0]?.calls?.[0],firstTime=firstPublic?at(firstPublic):NaN;
 const technical=c.fromDepot&&now>=c.start&&((Number.isFinite(firstTime)&&now<firstTime)||now<c.start+MIN);
 return {name:technical?'Sortie · '+c.depotName:(p.name||'Position indisponible'),status:technical?'Trajet technique · position non disponible':'Tranche '+c.index+(selection.before?' · Avant la relève':'')+(p.status?' · '+p.status:''),time:p.time||'',highlight:false};
}
function renderDayPosition(s){
 if(!summaryValid(s))return;
 const now=Date.now(),selection=daySelection(s.entries,now),entry=selection.entry||(selection.approach?selection.related:null),box=s.box;
 box.hidden=selection.hidden===true;
 if(box.hidden){s.current=null;s.button.disabled=true;return}
 let name=selection.text||'',status=selection.detail||'',time='',extra='',highlight=false;
 if(entry){
  const v=routeView(entry.c,effectiveState(entry),now,selection);
  name=v.name;status=v.status;time=v.time||'';highlight=v.highlight;
  if(selection.nextEntry){
   const next=selection.nextEntry, incoming=routeView(next.c,effectiveState(next),now,{before:true});
   extra='Tranche '+next.c.index+' · '+incoming.name;
  }
 }else if(Number.isFinite(selection.target)&&!['finished','unknown'].includes(selection.kind))time=countdown(selection.target,now);
 let detail='';
 const nextService=nextServiceForPhase(selection,now);
 if(nextService){
  // The displayed countdown refers to the forthcoming service, not the end of the pause.
  status=selection.approach&&entry?[name,status.replace(/^Avant la relève · Tranche \d+(?: · )?/, '')].filter(Boolean).join(' · '):'';
  name='Prochain service';
  detail=[nextService.label.replace(/^Prochain service(?: - )?/,''),nextService.place+'\u00a0'+nextService.clock].filter(Boolean).join(' – ');
  time=countdown(nextService.target,now);
  extra='';
 }
 if(!nextService){
  const stop=name.match(/^(?:Horaire prévu - )?Prochain arrêt(?: prévu)? - (.+)$/);
  if(stop){
   name='Prochain arrêt';
   detail=stop[1].replace(/ à (?=\d{1,2}:\d{2})/,'\u00a0à\u00a0');
  }
 }
 box.classList.toggle('ar-day-next',!!nextService);
 const fields={'[data-day-name]':name,'[data-day-detail]':detail,'[data-day-status]':status,'[data-day-source]':extra,'[data-day-time]':time};
 for(const [sel,value] of Object.entries(fields)){const el=box.querySelector(sel);if(el.textContent!==value)el.textContent=value;el.hidden=!value}
 box.classList.toggle('ar-day-marked',highlight);
 s.button.disabled=!entry;s.current=entry||null;
}
// Load the upcoming route during the preceding break, including long approaches.
function prefetchChoice(entries,now){
 const valid=entries.filter(e=>Number.isFinite(e.c.start)&&Number.isFinite(e.c.end)).sort((a,b)=>a.c.start-b.c.start);
 return valid.find((e,i)=>{
  if(e.c.reserve||e.c.start<=now)return false;
  if(day(now)!==e.c.date&&!(now>=e.c.start-120*MIN&&now<e.c.start))return false;
  if(e.c.index<2)return e.c.start-now<=15*MIN;
  const prev=valid.slice(0,i).reverse().find(p=>p.c.dutyId===e.c.dutyId&&p.c.date===e.c.date);
  return (prev&&now>=prev.c.start)||e.c.start-now<=90*MIN;
 })||null;
}
function requestDue(a,now){
 return !a||(!a.busy&&(now-(a.lastRequest||0)>=2*MIN||!!a.result&&now-(a.lastStopRequest||0)>=30000));
}
function pollEntry(entries,current,now){
 const next=prefetchChoice(entries,now);
 if(!current)return next;
 if(!next||next===current)return current;
 const a=effectiveState(current),b=effectiveState(next);
 if(a?.busy||requestDue(a,now))return current;
 const first=b?.result?.runs?.[0]?.calls?.[0],departure=first?at(first):NaN;
 const relevant=!b?.result||(Number.isFinite(departure)&&now>=departure-25*MIN)||!!entryApproach(next,now);
 return relevant&&requestDue(b,now)?next:current;
}
function summaryTick(s){
 if(!summaryValid(s)){if(daySummary===s)stopSummary();return}
 renderDayPosition(s);
 const entry=pollEntry(s.entries,s.current,Date.now());
 if(!entry||entry.c.reserve||active||matchingWorkEntry(entry.c)||document.hidden||navigator.onLine===false)return;
 const a=entry.state||(entry.state=summaryState(s,entry));
 if(a.busy)return;
 const now=Date.now();
 if(now-a.lastRequest>=2*MIN){a.lastRequest=now;a.lastStopRequest=now;a.loadError=false;void load(a,!!a.result).finally(()=>{if(summaryValid(s))renderDayPosition(s)});}
 else if(a.result&&now-(a.lastStopRequest||0)>=30000){a.lastStopRequest=now;void refreshCurrentStop(a).finally(()=>{if(summaryValid(s))renderDayPosition(s)});}
}
function attachDayPosition(card,c,button){
 const dialog=card.closest('.service-detail-dialog');
 if(!dialog||dialog.querySelector('.as-sick-planned'))return null;
 const ctx=window.asDeplacementsAPI?.session?.();
 if(!ctx||!ctx.isCurrent())return null;
 let s=daySummary;
 if(!s||s.dialog!==dialog||!s.box.isConnected||!s.ctx.isCurrent()){
  stopSummary();
  const box=document.createElement('section');
  box.className='ar-day-position';box.hidden=true;
  box.innerHTML='<div class="ar-day-heading">Emplacement actuel</div><button type="button" class="ar-day-link" aria-label="Ouvrir la carte de route de la tranche suivie" disabled><span class="ar-day-main"><span data-day-name></span><span data-day-time></span></span><span data-day-detail hidden></span><small data-day-status></small><small data-day-source></small></button>';
  const noteStatus=dialog.querySelector('#noteStatus');
  if(noteStatus)noteStatus.after(box);
  else{const list=card.closest('.segment-list');if(!list)return null;list.after(box)}
  s={dialog,ctx,box,button:box.querySelector('button'),entries:[],current:null};
  daySummary=s;
  s.button.onclick=()=>{if(s.current&&summaryValid(s))open(s.current.c,s.button,s.current)};
  s.timer=setInterval(()=>summaryTick(s),1000);
  // Wait until all tranches of the same detail have been attached.
  Promise.resolve().then(()=>summaryTick(s));
 }
 const entry={c,button,card,state:null};s.entries.push(entry);return entry;
}

function open(c,trigger,entry=null,standalone=false){
 close();
 const ctx=window.asDeplacementsAPI?.session?.();
 c=prepareContext(c);
 const d=document.createElement('dialog');d.className='as-route-dialog';d.setAttribute('aria-labelledby','asRouteTitle');
 d.innerHTML='<header><div><h2 id="asRouteTitle">Carte de route · Tranche '+esc(c.index)+'</h2><div class="ar-route-meta"><small class="ar-route-date">'+esc(c.date.split('-').reverse().join('.'))+'</small><small class="ar-route-duty"><span class="ar-route-line">'+esc(c.reserve?'Réserve':c.vehicle||c.line||'Ligne inconnue')+'</span> <span class="ar-route-place">'+esc(c.from)+' '+esc(c.startText)+' - '+esc(c.endText)+' '+esc(c.to)+'</span></small></div></div><button type="button" data-close aria-label="Fermer">×</button><button type="button" data-position hidden><span data-position-text></span></button></header>'+
 '<button type="button" data-refresh hidden>Actualiser</button><small data-updated hidden aria-live="polite"></small><div class="ar-body" data-body aria-live="polite"></div>';
 document.body.append(d);
 const saved=entry?effectiveState(entry):null;
 const a={dialog:d,trigger,c,ctx,body:d.querySelector('[data-body]'),refresh:d.querySelector('[data-refresh]'),updated:d.querySelector('[data-updated]'),busy:false,result:saved?.result||null,stale:!!saved?.stale,entry,positionButton:d.querySelector('[data-position]'),follow:true};
 active=a;
 d.querySelector('[data-close]').onclick=close;a.refresh.onclick=()=>load(a);
 a.positionButton.onclick=()=>{a.follow=true;updatePosition(a,true)};
 for(const event of ['wheel','touchmove'])d.addEventListener(event,()=>{a.follow=false},{passive:true});
 d.addEventListener('pointerdown',e=>{if(e.target===d)a.follow=false});
 d.addEventListener('keydown',e=>{if(['PageUp','PageDown','ArrowUp','ArrowDown','Home','End',' '].includes(e.key)&&e.target!==a.positionButton)a.follow=false});
 d.addEventListener('cancel',e=>{e.preventDefault();e.stopPropagation();close()});
 d.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}});
 d.addEventListener('close',()=>{if(active===a)close()});
 d.showModal();d.querySelector('[data-close]').focus();
 // Paint the modal before rendering a cached route, and keep Close available
 // even if a cached result or live update fails.
 setTimeout(()=>{
 if(!stateCurrent(a))return;
 try{
 if(!c.reserve)updatePosition(a);
 if(c.reserve){
  a.refresh.hidden=true;
  a.body.innerHTML='<p class="ar-depot"><strong>Réserve · '+esc(c.depotName)+'</strong><small>Aucune ligne ni voiture attribuée. Le départ du dépôt et le lieu de présence ne sont pas confirmés. Aucun parcours OJP ne peut être établi.</small></p>';
  a.updated.textContent='Horaires de réserve : '+c.startText+' → '+c.endText;
  a.positionButton.hidden=true;
 }else if(a.result?.planned){draw(a);void verifyPlan(a,false)}
 else if(a.result&&!a.stale){draw(a);void load(a,true)}
 else void load(a);
 }catch(e){a.busy=false;a.body.innerHTML='<p class="ar-alert">Impossible d’afficher cette carte de route. Fermez la fiche puis réessayez.</p>';console.warn('AS route',e)}
 },0);
 // Check the session frequently even on future dates. Refresh today's estimates only while visible.
 let tick=0;
 a.timer=setInterval(()=>{
  if(a.ctx&&!a.ctx.isCurrent()){close();return}
  if(!trigger.isConnected||(!standalone&&document.querySelector('#overlay')?.classList.contains('hidden'))){close();return}
  if(c.reserve)return;
  updatePosition(a);
  if(++tick%6===0&&positionDay(c,Date.now())&&(Date.now()>=c.start-30*MIN||approachWindow(c,a.result,a.stale,Date.now()))&&Date.now()<=c.end+20*MIN&&!document.hidden&&a.result){
   if(tick%24===0)void load(a,true);else void refreshCurrentStop(a);
  }
 },5000);
}
function attach(card,c){
 if(!card||card.querySelector('.as-route-open'))return;
 c=prepareContext(c);
 if(c.reserve){
  const number=card.querySelector('.as-detail-vehicle-number'),dir=card.querySelector('.as-tranche-direction');
  if(number){number.textContent='Réserve';number.parentElement.style.removeProperty('display')}
  if(dir){dir.textContent=c.depotName+' · sans ligne attribuée';dir.title=dir.textContent;dir.hidden=false;dir.style.fontSize=''}
 }
 const b=document.createElement('button');b.type='button';b.className='as-route-open';b.setAttribute('aria-label','Ouvrir la carte de route de la tranche '+c.index);b.textContent='Carte de route';
 const footer=document.createElement('div');footer.className='as-route-footer';
 footer.append(b);card.append(footer);
 const entry=attachDayPosition(card,c,b);
 b.addEventListener('click',e=>{e.stopPropagation();open(c,b,entry)});
 card.classList.add('as-route-clickable');
 card.addEventListener('click',e=>{
  if(e.defaultPrevented||e.target.closest('button,input,textarea,select,a,label,[role="button"],[contenteditable]')||String(window.getSelection()).trim())return;
  open(c,b,entry);
 });
}
if(WORKER_MODE){
 let publicData=null;
 self.onmessage=event=>{
  const {id,kind,context,data,coords}=event.data||{};
  try{
   if(data){publicData=data;plannerCoords=coords?new Map(coords):null}
   if(!publicData)throw Error('Horaires publics indisponibles');
   const result=kind==='line'?resolveDutyLine(publicData,context):memoizedPlan(publicData,context);
   self.postMessage({id,result});
  }catch(e){self.postMessage({id,error:String(e.message||e)})}
 };
 return;
}
const style=document.createElement('style');
style.textContent=
'.as-route-clickable{cursor:pointer}#overlay .service-detail-dialog .segment-card .as-route-footer{grid-row:4;grid-column:2;display:flex;justify-content:flex-end;align-items:center;margin:4px 0 0;min-width:0;box-sizing:border-box}#overlay .service-detail-dialog .segment-card:has(.as-depot-note,.as-tranche-travel) .as-route-footer{grid-row:5}#overlay .service-detail-dialog .as-route-footer .as-route-open{font:inherit;font-size:12px!important;font-weight:400;min-height:32px;white-space:nowrap;padding:4px 9px!important;border-radius:8px!important;flex:none;cursor:pointer;background:var(--unified-day,#e6f0f9);color:var(--unified-ink,#18314a);border:1px solid var(--unified-line,#91aac0)}'+
'.as-route-dialog{box-sizing:border-box;width:min(720px,calc(100% - 20px));max-height:92dvh;height:auto;max-width:none;border:1px solid #8cabc880;border-radius:17px;padding:0;background:#f8fafc;color:#18314a;box-shadow:0 20px 80px #0008;overflow:auto;font:inherit;color-scheme:light}'+
'.ar-tour-count{margin:0 0 10px;padding:8px 10px;border:1px solid #8babc865;border-radius:9px;background:#91a6ba19;font-size:13px;font-weight:700}.ar-depot{margin:0 0 8px;padding:2px 2px 6px;font-size:13px}.ar-depot strong{font-weight:600}.ar-source{margin:0;padding:7px 10px;background:#91a6ba19;font-size:12px;font-weight:650}.as-route-dialog::backdrop{background:#0b1429aa;backdrop-filter:blur(3px)}.as-route-dialog *{box-sizing:border-box}.as-route-dialog header{display:flex;align-items:center;gap:8px;position:sticky;top:0;background:#1c3d5c;color:#fff;padding:7px 8px;z-index:2}.as-route-dialog header div{flex:1;min-width:0}.as-route-dialog header h2{font-size:13px;margin:0;line-height:1.2;font-weight:600}.as-route-dialog header small{display:block;margin-top:2px;opacity:.92;font-size:11px;line-height:1.25}.as-route-dialog header .ar-route-meta{display:flex;align-items:baseline;gap:8px;margin-top:2px;min-width:0}.as-route-dialog header .ar-route-date{flex:none;margin-top:0;text-align:left}.as-route-dialog header .ar-route-duty{flex:1;min-width:0;margin-top:0;text-align:center}.as-route-dialog header .ar-route-line,.as-route-dialog header .ar-route-place{display:inline}.as-route-dialog button{font:inherit;cursor:pointer;min-height:40px;border-radius:9px;border:1px solid #8196ac70;padding:6px 12px}.as-route-dialog header button{min-width:34px;min-height:34px;color:#fff;background:#ffffff16;font-size:22px;line-height:1;padding:2px 8px}.ar-body{padding:8px 10px 16px}.ar-alert{margin:0 0 10px;padding:8px 10px;color:#784800;background:#fff1cd;border:1px solid #d5aa55;border-radius:9px;line-height:1.4;font-size:13px}.ar-run{border:1px solid #8babc865;border-radius:10px;overflow:hidden;margin-bottom:6px;background:#fff}.ar-run-head{display:flex;align-items:center;gap:8px;background:#dfeaf6;padding:8px 10px;font-size:13px;cursor:pointer;list-style:none}.ar-run-head::-webkit-details-marker{display:none}.ar-run-line{flex:1;min-width:0;overflow-wrap:anywhere;display:grid;grid-template-columns:auto auto minmax(0,1fr);column-gap:.35em;row-gap:1px;align-items:baseline}.ar-run-veh{grid-column:1;grid-row:1}.ar-run-sep,.ar-run-mark{grid-column:2;text-align:center}.ar-run-sep{grid-row:1}.ar-run-mark{grid-row:2}.ar-run-from{grid-column:3;grid-row:1}.ar-run-pad{grid-column:1;grid-row:2}.ar-run-to{grid-column:3;grid-row:2}.ar-run-line:not(:has(.ar-run-veh)){grid-template-columns:auto minmax(0,1fr)}.ar-run-line:not(:has(.ar-run-veh)) .ar-run-from{grid-column:1/-1;grid-row:1}.ar-run-line:not(:has(.ar-run-veh)) .ar-run-mark{grid-column:1;grid-row:2}.ar-run-line:not(:has(.ar-run-veh)) .ar-run-to{grid-column:2;grid-row:2}.ar-run-arrow{flex:none;width:8px;height:8px;border-right:2px solid #1c3d5c;border-bottom:2px solid #1c3d5c;transform:rotate(-45deg);margin:0 4px 0 2px}.ar-run[open] .ar-run-arrow{transform:rotate(45deg);margin-top:-2px}.ar-run table{width:100%;border-collapse:collapse;font-size:13px;table-layout:fixed}.ar-run th,.ar-run td{text-align:left;vertical-align:top;border-bottom:1px solid #9caec43d;padding:9px 6px;overflow-wrap:anywhere}.ar-run th:first-child,.ar-run td:first-child{width:46%;padding-left:10px}.ar-run td small{display:block;font-size:11px;margin-top:3px;line-height:1.3}.ar-relay{background:#d1e9ff;box-shadow:inset 4px 0 #1677bd}.ar-label{font-weight:800;color:#145b8e}.ar-outside{color:#50667b;background:#e6edf4}.ar-late{color:#ae291e;font-weight:800}.ar-early{color:#825600;font-weight:800}.ar-ok{color:#14734d;font-weight:700}.ar-turn{text-align:center;font-size:12px;margin:2px 0 6px;opacity:.8}.ar-muted{font-size:13px;opacity:.8}.ar-options{margin-bottom:8px;border:1px solid #8babc865;border-radius:8px;padding:8px}.ar-options summary{cursor:pointer;font-weight:700;padding:4px}'+
'html[data-theme="dark"] .as-route-dialog,html[data-mode="dark"] .as-route-dialog{background:#18263a;color:#eef4fb;color-scheme:dark}html[data-theme="dark"] .ar-run,html[data-mode="dark"] .ar-run{background:#18263a}html[data-theme="dark"] .ar-run-head,html[data-mode="dark"] .ar-run-head{background:#263b54}html[data-theme="dark"] .ar-run-arrow,html[data-mode="dark"] .ar-run-arrow{border-color:#d5e6f7}html[data-theme="dark"] .ar-relay,html[data-mode="dark"] .ar-relay{background:#24486b}html[data-theme="dark"] .ar-label,html[data-mode="dark"] .ar-label{color:#92d4ff}html[data-theme="dark"] .ar-outside,html[data-mode="dark"] .ar-outside{background:#243247;color:#c4d3e2}html[data-theme="dark"] .ar-late,html[data-mode="dark"] .ar-late{color:#ff9c96}html[data-theme="dark"] .ar-early,html[data-mode="dark"] .ar-early{color:#ffe29a}html[data-theme="dark"] .ar-ok,html[data-mode="dark"] .ar-ok{color:#99ecc6}'+
'@media(max-width:430px){.as-route-dialog{width:calc(100% - 12px);max-height:94dvh}.as-route-dialog header h2{font-size:13px}.ar-body{padding:8px 8px 14px}.ar-run th,.ar-run td{padding:8px 4px;font-size:12px}.ar-run td small{font-size:10px}.ar-run th:first-child,.ar-run td:first-child{width:44%;padding-left:6px} .as-route-open{font-size:12px!important;min-height:40px;padding:5px 9px!important}}';
style.textContent+=`
.as-route-dialog header{display:grid;grid-template-columns:minmax(0,1fr) auto}
.as-route-dialog header [data-position]{grid-column:1/-1;text-align:left;min-height:0;line-height:1.35;font-size:13px;padding:7px 10px;color:#fff;background:#ffffff12;overflow-wrap:anywhere}
.as-route-dialog header [data-position] span{display:block;font-weight:400}
.as-route-dialog header [data-position]:disabled{cursor:default}
.as-route-dialog [hidden]{display:none!important}
.as-route-dialog .ar-run th,.as-route-dialog .ar-run td,.as-route-dialog .ar-run td strong,.as-route-dialog .ar-run td small,.as-route-dialog .ar-source,.as-route-dialog .ar-turn,.as-route-dialog .ar-options summary,.as-route-dialog .ar-run-head strong{font-weight:400}
.as-route-dialog tr.ar-position{--ar-pulse-a:#fce1e1;--ar-pulse-b:#f6c1c1;background:var(--ar-pulse-a);color:#642525;box-shadow:inset 4px 0 #c83f4b;animation:ar-position-pulse 2.6s ease-in-out infinite}
.as-route-dialog tr.ar-position td,.as-route-dialog tr.ar-position td *{font-weight:700}
.as-route-dialog tr.ar-position [data-position-label]{color:#a62c37}
@keyframes ar-position-pulse{0%,100%{background-color:var(--ar-pulse-a)}50%{background-color:var(--ar-pulse-b)}}
html[data-theme="dark"] .as-route-dialog tr.ar-position,html[data-mode="dark"] .as-route-dialog tr.ar-position{--ar-pulse-a:#5b303b;--ar-pulse-b:#773b49;color:#fff;box-shadow:inset 4px 0 #ff818c}
html[data-theme="dark"] .as-route-dialog tr.ar-position [data-position-label],html[data-mode="dark"] .as-route-dialog tr.ar-position [data-position-label]{color:#ffd0d4}
@media(prefers-reduced-motion:reduce){.as-route-dialog tr.ar-position{animation:none}}
.as-route-dialog tr.ar-position.ar-planned-position{animation:none;background:#e4eaf0;color:#263e53;box-shadow:inset 4px 0 #70879b}
.as-route-dialog tr.ar-position.ar-planned-position [data-position-label]{color:#40566b}
html[data-theme="dark"] .as-route-dialog tr.ar-position.ar-planned-position,html[data-mode="dark"] .as-route-dialog tr.ar-position.ar-planned-position{background:#344454;color:#fff;box-shadow:inset 4px 0 #a2b6c8}
html[data-theme="dark"] .as-route-dialog tr.ar-position.ar-planned-position [data-position-label],html[data-mode="dark"] .as-route-dialog tr.ar-position.ar-planned-position [data-position-label]{color:#d4e2ee}
`;
style.textContent+=`
#overlay .service-detail-dialog .ar-day-position[hidden],#overlay .service-detail-dialog .pdf-panel,#overlay .service-detail-dialog #pdfChoose{display:none!important}
#overlay .service-detail-dialog .ar-day-position{min-width:0;margin:9px 0 0;color:var(--unified-ink,#18314a)}
.ar-day-heading{font-size:12px;font-weight:700;margin:0 0 4px}
#overlay .service-detail-dialog .ar-day-link{width:100%;display:block;text-align:left;padding:9px 10px!important;border:1px solid var(--unified-line,#b1c2d3);border-radius:10px;background:var(--unified-day,#e8eff7);color:var(--unified-ink,#18314a);white-space:normal;min-width:0;min-height:46px;box-shadow:none;line-height:1.3;font:inherit}
.ar-day-main{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:clamp(11px,3.2vw,13px);font-weight:600;overflow-wrap:anywhere}
.ar-day-main [data-day-time]{white-space:nowrap}
.ar-day-link small{display:block;font-size:11px;font-weight:400;margin-top:3px;overflow-wrap:anywhere}
.ar-day-link [hidden]{display:none!important}
#overlay .service-detail-dialog .ar-day-marked .ar-day-link{background:#f9d9da!important;color:#802e31!important;border-color:#dc9b9e}
html[data-mode="dark"] #overlay .service-detail-dialog .ar-day-marked .ar-day-link,html[data-theme="dark"] #overlay .service-detail-dialog .ar-day-marked .ar-day-link{background:#60373f!important;color:#ffe1e1!important;border-color:#a86570}
#overlay .service-detail-dialog .ar-day-link [data-day-detail]{display:block;margin-top:2px;font-size:clamp(13px,3.85vw,16px);font-weight:600;line-height:1.25}
html body #overlay .dialog.service-detail-dialog .ar-day-position.ar-day-next .ar-day-link{background:linear-gradient(110deg,#861332,#ae2143)!important;border-color:#921534!important;color:white!important}
#overlay .service-detail-dialog .ar-day-next .ar-day-link *{color:white!important;-webkit-text-fill-color:currentColor}
#overlay .service-detail-dialog .ar-day-next .ar-day-main{align-items:baseline;font-variant-numeric:tabular-nums}
#overlay .service-detail-dialog .ar-day-link:disabled{opacity:1;cursor:default}
`;
document.head.append(style);
let workWatch=null,workSeq=0;
function entryLate(entry,now){
 const a=effectiveState(entry);
 if(!a?.result||a.stale||navigator.onLine===false)return false;
 const t=trancheTiming(entry.c,a.result,now,false);
 if(t&&t.endClock)return !t.arrived&&t.late;
 if(t?.arrived)return false;
 const p=positionDetails(entry.c,a.result,false,now);
 return !!(p.marked&&p.live&&p.source?.startsWith('Estimation'));
}
function workChoice(entries,now){
 if(entries.some(e=>Number.isFinite(e.c.dutyStart))){
  const groups=new Map();
  for(const e of entries){const k=e.c.dutyId||e.c.date;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e)}
  const picks=Array.from(groups.values(),g=>dutyWithApproach(g,now)).map(p=>p.kind==='reserve'&&p.nextEntry?{...p,entry:p.nextEntry,before:true,approach:p.nextApproach,previewOnly:true,nextEntry:null}:p.entry?p:p.approach?{...p,entry:p.related}:p).filter(p=>p.entry&&!p.entry.c.reserve);
  return picks.sort((a,b)=>Number(!!a.late)-Number(!!b.late)||b.entry.c.start-a.entry.c.start)[0]||null;
 }
 const valid=entries.filter(e=>Number.isFinite(e.c.start)&&Number.isFinite(e.c.end)&&e.c.end>e.c.start);
 const ongoing=valid.filter(e=>now>=e.c.start&&now<e.c.end);
 if(ongoing.length===1)return {entry:ongoing[0],before:false};
 if(ongoing.length>1)return null;
 const recent=valid.filter(e=>!e.c.reserve&&now>=e.c.end&&now<e.c.end+120*MIN).sort((a,b)=>b.c.end-a.c.end);
 const next=valid.filter(e=>e.c.start>now&&!e.c.reserve).sort((a,b)=>a.c.start-b.c.start)[0];
 const late=recent.find(e=>entryLate(e,now));
 if(late)return {entry:late,before:false,late:true};
 if(next&&now>=next.c.start-30*MIN&&day(now)===next.c.date)return {entry:next,before:true};
 const pending=recent.find(e=>now<e.c.end+10*MIN&&!e.state?.result);
 if(pending)return {entry:pending,before:false,late:true};
 return null;
}
function workState(w,entry){
 return {work:true,background:true,owner:w,ownerId:w.id,entry,c:entry.c,ctx:w.ctx,dialog:{isConnected:true},body:document.createElement('div'),
  refresh:{disabled:false},updated:{textContent:''},result:null,busy:false,stale:false,lastRequest:0};
}
function renderWork(w){
 if(workWatch!==w)return;
 const choice=workChoice(w.entries,Date.now());
 if(!choice){w.onChange(null);return}
 const entry=choice.entry,a=effectiveState(entry),now=Date.now();
 const base={dutyId:entry.c.dutyId,date:entry.c.date,index:entry.c.index,line:entry.c.line,vehicle:entry.c.vehicle,startText:entry.c.startText,endText:entry.c.endText,late:!!choice.late,liveLate:!!choice.late&&entryLate(entry,now),viewAt:now,approach:choice.approach||null,before:!!choice.before,previewOnly:!!choice.previewOnly,timing:a?.result?trancheTiming(entry.c,a.result,now,!!a.stale||navigator.onLine===false):null};
 const v=routeView(entry.c,a,now,choice);
 let nextBus=null;
 if(choice.nextEntry){
  const next=choice.nextEntry,incoming=routeView(next.c,effectiveState(next),now,{before:true});
  nextBus={index:next.c.index,title:incoming.name,detail:incoming.status};
 }
 w.onChange({...base,title:v.name,detail:v.status,positionDetail:v.passingDetail||'',direction:v.direction||'',marked:v.highlight,nextBus});

}
function workTick(w){
 if(workWatch!==w||!workVisible())return;
 const ctx=window.asDeplacementsAPI?.session?.();
 if(!ctx||!ctx.isCurrent()||!w.ctx?.isCurrent()){stopWork();w.onChange(null);return}
 w.ctx=ctx;
 renderWork(w);
 const now0=Date.now(),choice=workChoice(w.entries,now0),entry=pollEntry(w.entries,choice?.entry,now0);
 if(!entry||entry.c.reserve||matchingActive(entry.c)||!workVisible())return;
 const a=entry.state||(entry.state=workState(w,entry));
 if(a.busy)return;
 const now=Date.now();
 // Try the cached public timetable even if Android reports no network.
 if(navigator.onLine===false){
  if(!a.result?.runs?.length&&now-(a.lastOfflineAttempt||0)>=60000){
   a.lastOfflineAttempt=now;
   void load(a).finally(()=>{if(workWatch===w)renderWork(w)});
  }
  return;
 }
 if(now-a.lastRequest>=2*MIN){a.lastRequest=now;a.lastStopRequest=now;a.loadError=false;void load(a,!!a.result).finally(()=>{if(workWatch===w)renderWork(w)});}
 else if(a.result&&now-(a.lastStopRequest||0)>=30000){a.lastStopRequest=now;void refreshCurrentStop(a).finally(()=>{if(workWatch===w)renderWork(w)});}
}
function stopWork(){if(workWatch){clearInterval(workWatch.timer);workWatch=null}}
function watchWork(raw,onChange){
 const input=raw||[],key=JSON.stringify(input),ctx=window.asDeplacementsAPI?.session?.();
 if(!input.length||!ctx||!ctx.isCurrent()){stopWork();onChange(null);return}
 if(workWatch&&workWatch.key===key&&workWatch.ctx?.isCurrent()){workWatch.onChange=onChange;if(typeof window.asNativeCalendarDuty==='function')workTick(workWatch);return}
 const entries=input.map(c=>({c:prepareContext(c),state:null})).filter(e=>Number.isFinite(e.c.start)&&Number.isFinite(e.c.end));
 if(!entries.length){stopWork();onChange(null);return}
 stopWork();
 const w={id:++workSeq,key,onChange,entries,ctx};
 workWatch=w;
 w.timer=setInterval(()=>workTick(w),5000);
 workTick(w);
}
function openCurrent(raw,trigger){
 const ctx=window.asDeplacementsAPI?.session?.();
 if(!raw||!raw.dutyId||!raw.index||!trigger?.isConnected||!ctx?.isCurrent())return;
 const c=scheduleContext(raw);
 if(!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.end<c.start)return;
 open(raw,trigger,matchingWorkEntry(c)||null,true);
}
window.asTrancheRoute=Object.freeze({attach,watchWork,phaseForDay,openCurrent});
})();
