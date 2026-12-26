import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {gunzipSync} from 'node:zlib';
const src=fs.readFileSync(fs.existsSync('workfix/tl-tranche-route-v1.js')?'workfix/tl-tranche-route-v1.js':'tl-tranche-route-v1.js','utf8');
const data=JSON.parse(gunzipSync(Buffer.from(JSON.parse(fs.readFileSync(fs.existsSync('work/schedule.json')?'work/schedule.json':'tl-relay-schedule-v1.json','utf8').replace(/\n/g,'')).gzip,'base64')));
const docs=new Map();
const ctx=vm.createContext({Date,Intl,console,atob,navigator:{onLine:true},DOMParser:class {parseFromString(x){return docs.get(x)}},document:{createElement:()=>({}),head:{append:()=>{}}},window:{}});
vm.runInContext(src.replace('window.asTrancheRoute=Object.freeze({attach,watchWork});','window.asTrancheRoute=Object.freeze({proposedPlan,startOnlyPlan,resolveDutyLine,compatibleOjp,renderRun,draw,planStatus,timeAt,hh,at,arr,verifyPlan,setActive:a=>active=a});'),ctx);
const api=ctx.window.asTrancheRoute;
function c(line,startMinute,endMinute,startStop,endStop,fromDepot=false){
 let date='2026-12-29';return {date,line,startMinute,endMinute,startStop,endStop,fromDepot,start:api.timeAt(date,startMinute),end:api.timeAt(date,endMinute),vehicle:line+'-test',from:fromDepot?'BO':'SFP',to:'SFN',startText:fromDepot?'04:58':'10:23',endText:fromDepot?'09:25':'12:47'}
}
const sfc={root:'79254',quai:'C'},sfa={root:'79254',quai:'A'};
const c4=c('4',298,565,null,sfa,true),p4=api.proposedPlan(data,c4);
const c9=c('9',623,767,sfc,sfa),p9=api.proposedPlan(data,c9);
const dep=p=>Array.from(p.runs,r=>api.hh(api.at(r.calls[0])));
console.log('4',dep(p4));console.log('9',dep(p9));
assert.deepEqual(dep(p4),['05:00','05:06','05:17','05:40','06:01','06:24','06:47','07:16','07:46','08:16','08:47','09:16']);
assert.deepEqual(dep(p9),['10:01','10:50','11:39','12:28']);
assert.equal(p4.runs[0].calls[0].name,'Lausanne, Vieux-Moulin');
assert.equal(p9.runs[0].calls[0].name,'Crissier, Place Centrale');
assert.equal(p4.runs.at(-1).calls.some(x=>x.name==='Lausanne, St-François'&&api.hh(api.at(x))==='09:25'),true);
assert.equal(p9.runs.at(-1).calls.some(x=>x.name==='Lausanne, St-François'&&api.hh(api.at(x))==='12:47'),true);
assert.ok(p4.alternative.length>0&&p9.alternative.length>0);
assert.equal(api.proposedPlan(data,{...c4,date:'2028-03-05'}),null);
assert.equal(api.proposedPlan(data,{...c9,endStop:{root:'999999',quai:'A'}}),null);
const a={c:c4,body:{innerHTML:''},result:{...p4,planned:true,plannedRuns:p4.runs,runs:[...p4.runs]}};
api.planStatus(a);api.draw(a);
assert.match(a.body.innerHTML,/Départ dépôt · BO 04:58/);
assert.match(a.body.innerHTML,/trajet technique non publié/);
assert.match(a.body.innerHTML,/Enchaînement estimé/);
assert.match(a.body.innerHTML,/0\/12 courses vérifiées auprès d’OJP/);
assert.match(a.body.innerHTML,/Fin de tranche/);
assert.doesNotMatch(a.body.innerHTML,/Retard \+|Avance −/);
const r=p9.runs[0];assert.equal(api.compatibleOjp(r,{...r,source:'ojp'}),true);
assert.equal(api.compatibleOjp(r,{...p9.runs[1],source:'ojp'}),false);
console.log('OK actual public schedule examples, depot, both anchors, missing data, alternative, OJP trip identity and labels');

const n=(name,contents='')=>({localName:name,children:Array.isArray(contents)?contents:[],get textContent(){return Array.isArray(contents)?contents.map(c=>c.textContent).join(''):String(contents)},getElementsByTagNameNS(ns,k){return this.children.flatMap(c=>[...(c.localName===k?[c]:[]),...c.getElementsByTagNameNS(ns,k)])},querySelector(){return null}});
const timing=(label,t)=>n(label,Number.isFinite(t.planned)?[n('TimetabledTime',new Date(t.planned).toISOString()),n('EstimatedTime',new Date(t.planned+180000).toISOString())]:[]);
function xmlFixture(r,vehicle=''){
 const event=r.calls.map((p,i)=>n(i===0?'ThisCall':'OnwardCall',[n('CallAtStop',[n('StopPointRef',p.ref),n('StopPointName',[n('Text',p.name)]),n('Order',i+1),n('PlannedQuay',[n('Text',p.quai)]),timing('ServiceArrival',p.arrival),timing('ServiceDeparture',p.departure)])]));
 event.push(n('Service',[n('JourneyRef',r.journey),n('OperatingDayRef',r.operatingDay),n('OperatorRef','TL'),n('VehicleRef',vehicle),n('PublishedServiceName',[n('Text','9')]),n('OriginStopPointRef',r.originRef),n('DestinationStopPointRef',r.destRef)]));
 const k='fixture-'+docs.size;docs.set(k,n('OJP',[n('OJPStopEventDelivery',[n('Status','true'),n('StopEventResult',[n('StopEvent',event)])])]));
 return {routeVersion:1,xml:k};
}
let queries=0;
const ctest={c:c9,body:{innerHTML:''},dialog:{isConnected:true},refresh:{},updated:{},result:{...p9,planned:true,plannedRuns:p9.runs,runs:[...p9.runs]},ctx:{isCurrent:()=>true,request:async(name,p)=>{
 queries++;
 const run=p9.runs.find(x=>x.originRef===p.ref&&Math.abs(api.at(x.calls[0])-Date.parse(p.time)-120000)<1000);
 if(!run)throw Error('Not found');return xmlFixture(run);
}}};
api.setActive(ctest);
await api.verifyPlan(ctest);
assert.equal(queries,4);
assert.equal(ctest.result.runs.filter(x=>x.source==='ojp').length,4);
assert.match(ctest.body.innerHTML,/4\/4 courses vérifiées auprès d’OJP/);
assert.doesNotMatch(ctest.body.innerHTML,/Retard \+|Avance −/);
console.log('OK OJP verification simulated: 4/4 courses, no vehicle assignment invented, no future delay');
const cr4={root:'79239',quai:'D',name:'Epalinges, Croisettes'};
const holiday={date:'2026-12-25',line:'45',storedLine:'46',vehicle:'45-01',startMinute:570,endMinute:786,startStop:cr4,endStop:cr4,fromDepot:false,toDepot:false,from:'CR4',to:'CR4',startText:'09:30',endText:'13:06'};
holiday.start=api.timeAt(holiday.date,holiday.startMinute);holiday.end=api.timeAt(holiday.date,holiday.endMinute);
assert.equal(api.resolveDutyLine(data,holiday),'46');
assert.equal(api.proposedPlan(data,{...holiday,line:'46'}),null);
const holidayPlan=api.startOnlyPlan(data,{...holiday,line:'46'});
assert.equal(holidayPlan.runs.length,15);
assert.equal(holidayPlan.endUnmatched,true);
assert.equal(holidayPlan.runs[0].calls.some(p=>p.name==='Epalinges, Croisettes'&&p.quai==='D'&&api.hh(api.at(p))==='09:30'),true);
assert.equal(api.resolveDutyLine(data,c9),'9');
console.log('OK holiday CR4 09:30 uses line 46 when the vehicle is numbered 45-01');
