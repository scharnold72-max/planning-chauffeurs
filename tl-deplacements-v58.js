/* AS Calendrier — AS Déplacements. Open Journey Planner 2.0. */
(function(){
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const direct=(n,k)=>n&&Array.from(n.children||[]).find(e=>e.localName===k);
const all=(n,k)=>n?Array.from(n.getElementsByTagNameNS('*',k)):[];
const val=(n,k)=>direct(n,k)?.textContent.trim()||'';
const named=(n,k)=>val(direct(n,k),'Text')||val(n,k);
const hh=s=>{const d=new Date(s);return Number.isFinite(+d)?new Intl.DateTimeFormat('fr-CH',{timeZone:'Europe/Zurich',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d):'—'};
const mins=s=>{const m=/^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(s);return m?Math.ceil((+m[1]||0)*1440+(+m[2]||0)*60+(+m[3]||0)+(+m[4]||0)/60):null};
const duration=s=>{const m=mins(s);return m===null?'':m>=60?Math.floor(m/60)+' h '+String(m%60).padStart(2,'0'):m+' min'};
function parse(r){
 const doc=new DOMParser().parseFromString(r.xml,'application/xml');
 if(doc.querySelector('parsererror'))throw Error('Réponse de transport illisible.');
 let delivery=all(doc,'OJPLocationInformationDelivery')[0]||all(doc,'OJPTripDelivery')[0];
 if(delivery&&val(delivery,'Status')==='false')throw Error('Aucun résultat disponible pour cette recherche.');
 return doc;
}
function results(r){
 const doc=parse(r);
 return all(doc,'PlaceResult').map(el=>{
  const p=direct(el,'Place');if(!p)return null;
  const stop=direct(p,'StopPlace'), pos=direct(p,'GeoPosition');
  const latText=val(pos,'Latitude'),lonText=val(pos,'Longitude');
  const lat=latText?Number(latText):NaN,lon=lonText?Number(lonText):NaN;
  const name=named(p,'Name')||named(stop,'StopPlaceName')||named(direct(p,'Address'),'Name');
  const ref=val(stop,'StopPlaceRef');
  if(!name)return null;
  if(ref)return {kind:'stop',ref,name,lat,lon};
  if(Number.isFinite(lat)&&Number.isFinite(lon))return {kind:'gps',name,lat,lon};
  return null;
 }).filter(Boolean);
}
const distance=(a,b)=>{let r=Math.PI/180,x=Math.sin((b.lat-a.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lon-a.lon)*r/2)**2;return Math.round(12742000*Math.asin(Math.min(1,Math.sqrt(x))))};
function timeParts(d){let p=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Zurich',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d);return Object.fromEntries(p.map(x=>[x.type,x.value]))}
function nowFields(){const p=timeParts(new Date());return [p.year+'-'+p.month+'-'+p.day,p.hour+':'+p.minute]}
function utc(date,time){
 const [y,m,d]=date.split('-').map(Number),[h,min]=time.split(':').map(Number);
 const target=Date.UTC(y,m-1,d,h,min);if(!Number.isFinite(target))throw Error('Choisissez une date et une heure.');
 let t=target;
 for(let i=0;i<3;i++){let p=timeParts(new Date(t)), represented=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute);t+=target-represented;}
 let p=timeParts(new Date(t));if(Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute)!==target)throw Error('Cette heure n’existe pas (changement d’heure).');
 return new Date(t).toISOString();
}
function locName(n){return named(n,'StopPointName')||named(n,'Name')||'Arrêt';}
function serviceTime(n,k){const x=direct(n,k);return {time:val(x,'EstimatedTime')||val(x,'TimetabledTime'),estimated:!!val(x,'EstimatedTime')}}
function renderTrips(r){
 const doc=parse(r),trips=all(doc,'TripResult').map(x=>direct(x,'Trip')).filter(Boolean);
 if(!trips.length)return '<p class="asdp-message">Aucun itinéraire trouvé. Essayez un autre horaire.</p>';
 return trips.map((trip,i)=>{
  const legs=Array.from(trip.children).filter(n=>n.localName==='Leg');
  let cancelled=all(trip,'Cancelled').some(n=>n.textContent.trim()==='true');
  let transfers= Math.max(0,legs.filter(l=>direct(l,'TimedLeg')).length-1);
  const items=legs.map(l=>{
   const timed=direct(l,'TimedLeg'), walking=direct(l,'ContinuousLeg'),transfer=direct(l,'TransferLeg');
   if(timed){
    const a=direct(timed,'LegBoard'),b=direct(timed,'LegAlight'),service=direct(timed,'Service'),mode=val(direct(service,'Mode'),'PtMode');
    const line=named(service,'PublishedLineName')||named(service,'LineName')||mode||'Transport';
    const dest=named(service,'DestinationText'),dep=serviceTime(a,'ServiceDeparture'),arr=serviceTime(b,'ServiceArrival');
    const quay=named(a,'EstimatedQuay')||named(a,'PlannedQuay');
    const cancelled=all(timed,'Cancelled').some(n=>n.textContent.trim()==='true');
    let intermediates=Array.from(timed.children).filter(x=>x.localName==='LegIntermediate').map(n=>locName(n));
    return '<li><div class="asdp-leg-head"><span class="asdp-line">'+esc(line)+'</span><strong>'+esc(dest?'Direction '+dest:mode==='rail'?'Train': 'Transport public')+'</strong></div>'+
      (cancelled?'<p class="asdp-error">Course supprimée</p>':'')+
      '<div class="asdp-stop"><b>'+hh(dep.time)+'</b> '+esc(locName(a))+(quay?' · Quai '+esc(quay):'')+'</div>'+
      (intermediates.length?'<details><summary>'+intermediates.length+' arrêt(s) intermédiaire(s)</summary>'+intermediates.map(s=>'<div>'+esc(s)+'</div>').join('')+'</details>':'')+
      '<div class="asdp-stop"><b>'+hh(arr.time)+'</b> '+esc(locName(b))+'</div>'+
      (dep.estimated||arr.estimated?'<small>Horaire estimé si disponible</small>':'')+'</li>';
   }
   const leg=walking||transfer;if(!leg)return '';
   const type=val(leg,'TransferType'), personal=val(direct(leg,'Service'),'PersonalMode');
   const foot=personal==='foot'||type==='walk'||(!personal&&!transfer);
   const label=transfer?(type==='remainInVehicle'?'Rester à bord':foot?'Correspondance à pied':'Correspondance'):foot?'À pied':'Déplacement';
   const a=locName(direct(leg,'LegStart')),b=locName(direct(leg,'LegEnd'));
   const length=val(leg,'Length');
   return '<li class="asdp-walk"><strong>'+label+' · '+esc(duration(val(l,'Duration')||val(leg,'Duration'))||'Durée non précisée')+'</strong>'+(length?' · '+esc(length)+' m':'')+'<div>'+esc(a)+' → '+esc(b)+'</div></li>';
  }).join('');
  return '<article class="asdp-trip"><details '+(i===0?'open':'')+'><summary><div><strong>'+hh(val(trip,'StartTime'))+' – '+hh(val(trip,'EndTime'))+'</strong><small>'+esc(duration(val(trip,'Duration')))+' · '+transfers+' correspondance(s)'+(cancelled?' · Supprimé':'')+'</small></div><span>⌄</span></summary><ol>'+items+'</ol></details></article>';
 }).join('');
}
const style=document.createElement('style');
style.textContent=`
#asDeplacements{--dp-ink:var(--unified-ink,#203950);--dp-panel:var(--unified-panel,#fff);--dp-bg:var(--unified-day,#edf2f6);--dp-line:var(--unified-line,#d5dfe8);--dp-accent:#176fa3;width:min(94vw,680px);max-height:92dvh;box-sizing:border-box;padding:0;border:1px solid var(--dp-line);border-radius:21px;color:var(--dp-ink);background:var(--dp-panel);box-shadow:0 16px 45px #18354b44;font-family:inherit}
#asDeplacements::backdrop{background:#172a3dbb}#asDeplacements *{box-sizing:border-box}#asDeplacements header{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;padding:16px 18px;background:var(--dp-panel);border-bottom:1px solid var(--dp-line)}#asDeplacements h2{font-size:22px;margin:0}#asDeplacements h3{font-size:17px;margin:16px 0 8px}#asDeplacements button,#asDeplacements input,#asDeplacements select,#asDeplacements a.asdp-button{font:inherit;border:1px solid var(--dp-line);border-radius:10px;background:var(--dp-bg);color:var(--dp-ink);padding:10px;min-height:42px}#asDeplacements button:disabled{opacity:.5}#asDeplacements button{cursor:pointer}#asDeplacements .asdp-body{padding:16px;display:grid;gap:12px}#asDeplacements .asdp-place{border:1px solid var(--dp-line);border-radius:14px;padding:12px;display:grid;gap:7px;background:var(--dp-panel)}#asDeplacements label{font-size:13px;font-weight:700}#asDeplacements .asdp-row{display:flex;gap:7px;align-items:center}#asDeplacements .asdp-row input{min-width:0;flex:1;width:100%}#asDeplacements .asdp-row select{min-width:0}#asDeplacements .asdp-tools{display:flex;gap:7px;flex-wrap:wrap}#asDeplacements .asdp-tools button{font-size:13px;min-height:36px}#asDeplacements .asdp-confirm{display:grid;grid-template-columns:1fr 1fr;gap:8px}#asDeplacements .asdp-primary{background:#176fa3;color:#fff;font-weight:700;border:0}#asDeplacements .asdp-choice{display:block;text-align:left;width:100%;margin-top:5px;background:var(--dp-panel)}#asDeplacements small{display:block;opacity:.8;font-size:12px;line-height:1.4}#asDeplacements .asdp-message{margin:4px 0;font-size:14px}#asDeplacements .asdp-error{color:#c13e52;font-weight:600}#asDeplacements .asdp-trip{border:1px solid var(--dp-line);border-radius:14px;margin-bottom:9px;overflow:hidden}#asDeplacements summary{cursor:pointer;padding:12px;list-style:none}#asDeplacements .asdp-trip>details>summary{display:flex;align-items:center;justify-content:space-between;background:var(--dp-bg)}#asDeplacements summary strong{font-size:19px}#asDeplacements ol{list-style:none;margin:0;padding:10px 14px}#asDeplacements li{border-left:3px solid #176fa3;padding:10px 0 10px 12px;margin:0 0 4px}#asDeplacements .asdp-walk{border-color:#8a9dab;font-size:14px}#asDeplacements .asdp-leg-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:14px}#asDeplacements .asdp-line{border-radius:6px;background:#176fa3;color:white;min-width:30px;text-align:center;padding:4px 8px;font-weight:700}#asDeplacements .asdp-stop{margin-top:9px;font-size:14px}#asDeplacements a.asdp-button{display:block;text-align:center;text-decoration:none}#asDeplacements [hidden]{display:none!important}#asDeplacements .asdp-time{display:grid;grid-template-columns:1fr 1fr;gap:7px}#asDeplacements .asdp-time input{width:100%;min-width:0}#asDeplacements .asdp-privacy{font-size:12px;opacity:.76;line-height:1.4}
`;
document.head.append(style);
const dialog=document.createElement('dialog');dialog.id='asDeplacements';
dialog.innerHTML='<header><h2>Déplacements</h2><button type="button" data-close aria-label="Fermer">✕</button></header><div class="asdp-body">'+
 ['from','to'].map((id,i)=>'<section class="asdp-place"><label for="asdp-'+id+'">'+(i?'Arrivée':'Départ')+'</label><div class="asdp-row"><input maxlength="160" type="search" id="asdp-'+id+'" placeholder="Arrêt, adresse ou lieu"><button type="button" data-search="'+id+'">Chercher</button></div><div class="asdp-tools">'+(!i?'<button type="button" data-gps>⌖ Ma position</button><button type="button" data-home>⌂ Domicile</button><button type="button" data-save>Enregistrer domicile</button>':'')+'</div><small data-selected="'+id+'"></small><div data-choices="'+id+'"></div></section>').join('')+
 '<div class="asdp-row"><button type="button" data-swap>⇅ Inverser</button><select id="asdp-moment" aria-label="Départ ou arrivée"><option value="dep">Partir à</option><option value="arr">Arriver à</option></select><button type="button" data-now>Maintenant</button></div>'+
 '<div class="asdp-time"><input id="asdp-date" type="date" aria-label="Date"><input id="asdp-time" type="time" aria-label="Heure"></div><button class="asdp-primary" type="button" data-trip>Rechercher les itinéraires</button><div role="status" data-status></div><section data-result></section><a class="asdp-button" href="https://www.sbb.ch/fr" target="_blank" rel="noopener noreferrer" data-cff>Ouvrir les CFF ↗</a><div class="asdp-privacy">Les recherches utilisent les données OJP 2.0 (opentransportdata.swiss). La position est envoyée uniquement sur demande pour calculer le trajet. Le domicile est mémorisé uniquement sur cet appareil.</div></div>';
document.body.append(dialog);
const q=s=>dialog.querySelector(s), input=id=>q('#asdp-'+id), choices=id=>q('[data-choices="'+id+'"]');
let state={from:null,to:null}, busy=false, requestId=0, focus=null;
const currentSession=()=>window.asDeplacementsAPI?.session()||null;
function homeKey(){const ctx=currentSession();return ctx?'as-deplacements-home:'+ctx.driver:null}
function status(s,error=false){q('[data-status]').innerHTML='<p class="asdp-message'+(error?' asdp-error':'')+'">'+esc(s)+'</p>'}
function clearResults(){q('[data-result]').replaceChildren();q('[data-status]').replaceChildren()}
function setPlace(id,p){state[id]=p;input(id).value=p?.name||'';q('[data-selected="'+id+'"]').textContent=p?'✓ '+p.name:'';choices(id).replaceChildren();clearResults();cff()}
function cff(){
 const a=state.from,b=state.to;const u=new URL('https://www.sbb.ch/fr');
 const numeric=p=>{
  if(p?.kind!=='stop')return null;
  if(/^\d{7}$/.test(p.ref))return p.ref;
  const match=/^ch:1:sloid:(\d{1,5})$/.exec(p.ref);
  return match?String(8500000+Number(match[1])):null;
 };
 const x=numeric(a),y=numeric(b);
 // Format de lien CFF fourni par l'utilisateur. Les adresses restent à saisir aux CFF.
 if(x&&y){u.searchParams.set('stops',a.name+'_I'+x+'~'+b.name+'_I'+y);u.searchParams.set('day',q('#asdp-date').value);u.searchParams.set('time',q('#asdp-time').value.replace(':','_'));u.searchParams.set('moment',q('#asdp-moment').value);}
 q('[data-cff]').href=u.href;
}
function resetTime(){const [d,t]=nowFields();q('#asdp-date').value=d;q('#asdp-time').value=t;cff()}
function locked(on){busy=on;dialog.querySelectorAll('button:not([data-close])').forEach(b=>b.disabled=on)}
async function run(task){if(busy)return;const ctx=currentSession();if(!ctx){status('Votre session n’est plus disponible. Fermez puis rouvrez Déplacements.',true);return}const n=++requestId;locked(true);try{await task(()=>dialog.open&&n===requestId&&ctx.isCurrent(),ctx.request)}catch(e){if(n===requestId&&dialog.open&&ctx.isCurrent())status(e.message||'Recherche indisponible.',true)}finally{if(n===requestId)locked(false)}}
async function search(id){const t=input(id).value.trim();if(t.length<2){status('Saisissez au moins deux caractères.',true);return}
 return run(async (alive,request)=>{status('Recherche des lieux…');const items=results(await request('ojpLocations',{query:t}));if(!alive()||input(id).value.trim()!==t)return;status(items.length?'Choisissez un résultat.':'Aucun lieu trouvé.');renderChoices(id,items,null);});
}
function renderChoices(id,items,near){
 const target=choices(id);target.replaceChildren();
 if(near){const h=document.createElement('small');h.textContent='Arrêts à proximité · distance à vol d’oiseau';target.append(h);}
 for(const p of items){const b=document.createElement('button');b.className='asdp-choice';b.type='button';b.textContent=p.name+(near&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)?' · '+distance(near,p)+' m':'');b.onclick=()=>setPlace(id,p);target.append(b);}
}
for(const id of ['from','to']){
 input(id).oninput=()=>{state[id]=null;q('[data-selected="'+id+'"]').textContent='';choices(id).replaceChildren();clearResults();cff()};
 input(id).onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();search(id)}};
 q('[data-search="'+id+'"]').onclick=()=>search(id);
}
q('[data-gps]').onclick=()=>run(async (alive,request)=>{
 if(!navigator.geolocation)throw Error('Position indisponible. Recherchez une adresse ou un arrêt.');
 status('Recherche de votre position…');
 const pos=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,()=>reject(Error('Position non accessible. Autorisez la localisation ou choisissez un arrêt.')),{enableHighAccuracy:true,timeout:15000,maximumAge:30000}));
 if(!alive())return;const p={kind:'gps',name:'Ma position',lat:pos.coords.latitude,lon:pos.coords.longitude};setPlace('from',p);status('Position obtenue. Recherche des arrêts proches…');
 const items=results(await request('ojpLocations',p));if(!alive())return;
 items.sort((a,b)=>(Number.isFinite(a.lat)?distance(p,a):Infinity)-(Number.isFinite(b.lat)?distance(p,b):Infinity));
 status(items.length?'Le trajet peut partir de votre position, ou choisissez un arrêt.':'Position obtenue. Vous pouvez rechercher un itinéraire.');
 renderChoices('from',items,p);
});
q('[data-save]').onclick=()=>{const p=state.from,key=homeKey();if(!key||!p){status('Choisissez d’abord votre domicile dans le champ Départ.',true);return}if(!confirm('Mémoriser ce lieu comme domicile uniquement sur cet appareil ?'))return;try{localStorage.setItem(key,JSON.stringify({...p,name:p.name==='Ma position'?'Domicile':p.name}));status('Domicile enregistré.')}catch{status('Stockage local indisponible.',true)}};
q('[data-home]').onclick=()=>{try{const k=homeKey(),p=k&&JSON.parse(localStorage.getItem(k)||'null');if(!p)throw Error();setPlace('from',p)}catch{status('Aucun domicile enregistré. Choisissez un lieu puis Enregistrer domicile.',true)}};
q('[data-swap]').onclick=()=>{const a=state.from,b=state.to;setPlace('from',b);setPlace('to',a)};
q('[data-now]').onclick=()=>{q('#asdp-moment').value='dep';resetTime();clearResults()};
for(const id of ['date','time','moment'])q('#asdp-'+id).onchange=()=>{clearResults();cff()};
q('[data-trip]').onclick=()=>run(async (alive,request)=>{
 if(!state.from||!state.to)throw Error('Sélectionnez le départ et l’arrivée dans les résultats de recherche.');
 const p={from:state.from,to:state.to,time:utc(q('#asdp-date').value,q('#asdp-time').value),moment:q('#asdp-moment').value};
 q('[data-result]').replaceChildren();status('Recherche des itinéraires…');
 const r=await request('ojpTrip',p);if(!alive())return;
 status('Horaires fournis par OJP · heure suisse');q('[data-result]').innerHTML=renderTrips(r);
});
q('[data-close]').onclick=()=>dialog.close();
dialog.addEventListener('close',()=>{requestId++;locked(false);state={from:null,to:null};if(focus?.isConnected)focus.focus()});
window.asOpenDeplacements=function(prefill){
 if(!currentSession()){alert('Votre session AS Calendrier est indisponible. Actualisez la page puis réessayez.');return}
 if(dialog.open)return;
 window.asDeplacementsAPI.closeMenus();
 focus=document.activeElement;state={from:null,to:null};setPlace('from',null);setPlace('to',null);resetTime();
 if(prefill?.kind==='gps'&&Number.isFinite(prefill.lat)&&Number.isFinite(prefill.lon))setPlace('to',prefill);
 dialog.showModal();
};
})();
