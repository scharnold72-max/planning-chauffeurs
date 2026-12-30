import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {gunzipSync} from 'node:zlib';
const data=JSON.parse(gunzipSync(Buffer.from(JSON.parse(fs.readFileSync('tl-relay-schedule-v1.json')).gzip,'base64')));
const stopSrc=fs.readFileSync('tl-deplacements-v63.js','utf8'), stopStart=stopSrc.indexOf('const TL_STOPS=')+'const TL_STOPS='.length;
const stops=Function('return '+stopSrc.slice(stopStart,stopSrc.indexOf('].map(',stopStart)+1))();
const coords=new Map(stops.map(x=>[x[0],[x[1],x[2]]]));
const ctx=vm.createContext({Date,Intl,atob,document:{createElement:()=>({}),head:{append(){}}},navigator:{onLine:true},window:{asTLStopCoord:n=>coords.get(n)||null}});
const source=fs.readFileSync('tl-tranche-route-v166.js','utf8');
vm.runInContext(source.replace('window.asTrancheRoute=Object.freeze({attach,watchWork,phaseForDay,openCurrent});','window.asTrancheRoute=Object.freeze({proposedPlan,approachWindow,routePosition,timeAt,hh,at,arr,draw,planStatus,tourSummary});'),ctx);
const api=ctx.window.asTrancheRoute,date='2026-12-28',t=m=>api.timeAt(date,m);
const c={date,index:2,line:'32',vehicle:'32-test',from:'PMGAD',to:'DD',fromDepot:false,toDepot:true,startMinute:1282,endMinute:1497,start:t(1282),end:t(1497),startText:'21:22',endText:'00:57',startStop:{name:'Prilly-Malley, gare',root:'11846',quai:'E',ref:'ch:1:sloid:11846'},endStop:null};
assert.match(fs.readFileSync('index.html','utf8'),/"PMGAD":\s*"Prilly-Malley, gare · Quai E"/);
const p=api.proposedPlan(data,c);
assert.ok(p);
assert.equal(p.reliefOnly,true);
assert.equal(p.endUnmatched,true);
assert.equal(p.alternative.length,0);
assert.equal(p.runs.length,1);
assert.deepEqual(Array.from(p.estimatedRuns,r=>[api.hh(api.at(r.calls[0])),api.hh(api.arr(r.calls.at(-1)))]),[
 ['21:33','22:01'],['22:09','22:34'],['22:46','23:12'],['23:19','23:43'],['23:46','00:12'],['00:19','00:42']
]);
for(const [i,r] of p.estimatedRuns.entries()){
 const prev=i?p.estimatedRuns[i-1]:p.runs[0];
 assert.equal(r.line,'32');
 assert.equal(prev.destination,r.origin);
 assert.ok(api.at(r.calls[0])>api.arr(prev.calls.at(-1)));
}
assert.equal(api.routePosition(c,p,false,t(1300)),null);
assert.equal(api.tourSummary(c,{...p,estimatedRuns:[]}), 'Nombre de tours non déterminé');
assert.equal(api.tourSummary(c,{...p,ambiguous:true}), '');
assert.equal(api.tourSummary({...c,start:t(1282),end:t(1325)},{...p,planned:true,estimatedRuns:p.estimatedRuns.slice(0,1)}), 'Estimation : 0 tours complets · 1 course');


const r=p.runs[0];
assert.equal(r.line,'32');
assert.equal(r.origin,'Villars-Ste-Croix, En Coulaye');
assert.equal(r.destination,'Prilly-Malley, gare');
assert.equal(r.calls.at(-1).quai,'E');
assert.equal(api.hh(api.at(r.calls[0])),'20:57');
assert.equal(api.hh(api.arr(r.calls.at(-1))),'21:22');
assert.ok(api.approachWindow(c,p,false,t(1265)));
assert.equal(api.approachWindow(c,p,false,t(1283)),null);
assert.match(api.routePosition(c,p,false,t(1265)).source,/Position théorique/);
const a={c,body:{innerHTML:''},result:{...p,planned:true,plannedRuns:p.runs,runs:[...p.runs]}};
api.planStatus(a);api.draw(a);
assert.match(a.body.innerHTML,/Villars-Ste-Croix, En Coulaye 20:57/);
assert.match(a.body.innerHTML,/Prilly-Malley, gare 21:22/);
assert.match(a.body.innerHTML,/Prise de service/);
assert.match(a.body.innerHTML,/La suite du service et le retour au dépôt ne peuvent pas être confirmés/);
assert.match(a.body.innerHTML,/Retour dépôt DD 00:57/);
assert.match(a.body.innerHTML,/Estimation : 3 tours complets · 6 courses/);
assert.match(a.body.innerHTML,/Suite possible du service/);
assert.match(a.body.innerHTML,/Course possible · non confirmée/);
assert.match(a.body.innerHTML,/Prilly-Malley, gare 21:33/);
assert.match(a.body.innerHTML,/Prilly-Malley, gare 00:42/);
assert.equal((a.body.innerHTML.match(/32-test<\/span>/g)||[]).length,1);
assert.doesNotMatch(a.body.innerHTML,/data-course="1000"/);

const shifted=structuredClone(r);
shifted.source='ojp';shifted.checkedAt=t(1283);
for(const call of shifted.calls)for(const key of ['arrival','departure'])if(Number.isFinite(call[key].planned))call[key].estimated=call[key].planned+4*60000;
const late={...p,runs:[shifted]};
assert.equal(api.approachWindow(c,late,false,t(1283)).reliefAt,t(1286));
assert.equal(api.approachWindow(c,late,true,t(1283)),null);
assert.equal(api.approachWindow(c,late,false,t(1286)),null);
console.log('OK exact terminal relief, partial service warning, no invented runs, theoretical and estimated approach, correct platform');
