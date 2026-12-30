import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src=fs.readFileSync('tl-tranche-route-v166.js','utf8');
const clock=Date.now();
const ctx=vm.createContext({
 Date,Intl,console,document:{createElement:()=>({}),head:{append:()=>{}},hidden:false},window:{},
 navigator:{onLine:true},setInterval,clearInterval,setTimeout,clearTimeout,AbortController,fetch:async()=>{throw Error("No GTFS in OJP-only fixture")},
 DOMParser:class {parseFromString(xml){return docs.get(xml);}}
});
vm.runInContext(src.replace('window.asTrancheRoute=Object.freeze({attach,watchWork,phaseForDay,openCurrent});',
 'window.asTrancheRoute=Object.freeze({attach,parse,timeAt,day,stopMatches,sameVehicle,findEnd,renderRun,load,setActive:a=>active=a});'),ctx);
const api=ctx.window.asTrancheRoute;
const today=api.day(clock),future=api.day(clock+30*86400000);
const p=(name,contents='')=>({localName:name,children:Array.isArray(contents)?contents:[],get textContent(){return Array.isArray(contents)?contents.map(c=>c.textContent).join(''):String(contents);},getElementsByTagNameNS(ns,k){return this.children.flatMap(c=>[...(c.localName===k?[c]:[]),...c.getElementsByTagNameNS(ns,k)]);},querySelector(){return null}});
const refs={gare:'ch:1:sloid:92050',ch:'ch:1:sloid:92010',bl:'ch:1:sloid:91994',roch:'ch:1:sloid:92073'};
const names={gare:'Lausanne, gare',ch:'Lausanne, Chauderon',bl:'Lausanne, Blécherette',roch:'Lausanne, St-Roch'};
const docs=new Map();
const iso=(d,m)=>new Date(api.timeAt(d,m)).toISOString();
function run(d,id,calls,anchor,vehicle='veh-A',direction='H'){
 const event=calls.map(([stop,m,quai],i)=>{
  const times=[p('TimetabledTime',iso(d,m)),p('EstimatedTime',iso(d,m+(i%2===0?3:-2)))];
  return p(i<anchor?'PreviousCall':i===anchor?'ThisCall':'OnwardCall',[p('CallAtStop',[p('StopPointRef',refs[stop]),p('StopPointName',[p('Text',names[stop])]),p('Order',i+1),p('PlannedQuay',[p('Text',quai)]),p('ServiceArrival',times),p('ServiceDeparture',times)])]);
 });
 event.push(p('Service',[p('JourneyRef',id),p('OperatingDayRef',d),p('OperatorRef','tl'),p('VehicleRef',vehicle),p('LineRef','tl:20:'+direction),p('PublishedServiceName',[p('Text','20')]),p('OriginStopPointRef',refs[calls[0][0]]),p('DestinationStopPointRef',refs[calls.at(-1)[0]])]));
 return p('StopEventResult',[p('StopEvent',event)]);
}
function payload(...runs){
 let k='fixture-'+docs.size;docs.set(k,p('OJP',[p('OJPStopEventDelivery',[p('Status','true'),...runs])]));
 return {routeVersion:1,xml:k};
}
function fixtures(d,vehicle='veh-A'){
 return [
  payload(run(d,'j1',[['gare',449,'C'],['ch',457,'A'],['roch',460,'A'],['bl',468,'C']],1,vehicle),
          run(d,'wrong',[['gare',449,'C'],['ch',457,'B'],['bl',468,'C']],1,'veh-B')),
  payload(run(d,'j2',[['bl',474,'C'],['gare',492,'C']],0,vehicle,'R')),
  payload(run(d,'j3',[['gare',495,'C'],['ch',500,'A'],['bl',512,'C']],0,vehicle))
 ];
}
function make(d,replies){
 let requests=[];
 let c={date:d,start:api.timeAt(d,457),end:api.timeAt(d,500),line:'20',vehicle:'20-01'};
 c.startStop=c.endStop={ref:refs.ch,root:'92010',name:names.ch,quai:'A'};
 const a={c,dialog:{isConnected:true},ctx:{isCurrent:()=>true,request:async(name,p)=>{requests.push({name,p});if(!replies.length)throw Error('No reply');return replies.shift()}},refresh:{},body:{innerHTML:'',insertAdjacentHTML(_,s){this.innerHTML=s+this.innerHTML}},updated:{}};
 api.setActive(a);return {a,requests};
}
const test=make(future,fixtures(future));
await api.load(test.a);
assert.equal(test.a.result.runs.length,3,test.a.body.innerHTML);
assert.equal(test.a.result.linked,true);
assert.match(test.a.body.innerHTML,/Avant la relève/);
assert.match(test.a.body.innerHTML,/Fin de tranche/);
assert.doesNotMatch(test.a.body.innerHTML,/Retard|Avance/);
assert.match(test.a.body.innerHTML,/Correspondance véhicule OJP · 6 min/);
assert.match(test.a.body.innerHTML,/20-01<\/span><span class="ar-run-sep">-<\/span><span class="ar-run-from">Lausanne, gare /);
assert.doesNotMatch(test.a.body.innerHTML,/Parcours non garanti/);
assert.equal(test.requests.length,3);
assert.ok(test.requests.every(r=>r.name==='ojpDepartures'&&r.p.route===true));
const no=make(today,fixtures(today,''));
await api.load(no.a);
assert.equal(no.a.result.runs.length,1);
assert.equal(no.a.result.options.length,1);
assert.equal(no.a.result.linked,false);
assert.match(no.a.body.innerHTML,/Retard \+3 min/);
assert.match(no.a.body.innerHTML,/Avance −2 min/);
assert.match(no.a.body.innerHTML,/sans lien confirmé/);
assert.doesNotMatch(no.a.body.innerHTML,/Correspondance véhicule OJP/);
const old=make(future,[{xml:'legacy'}]);
await api.load(old.a);
assert.match(old.a.body.innerHTML,/passerelle OJP doit être mise à jour/);
const partial=make(future,[fixtures(future)[0]]);
await api.load(partial.a);
assert.equal(partial.a.result.runs.length,1);
assert.match(partial.a.body.innerHTML,/Les courses suivantes n’ont pas pu être consultées/);
const none=make(future,[payload()]);
await api.load(none.a);
assert.equal(none.a.result.runs.length,0);
assert.match(none.a.body.innerHTML,/Aucun passage inventé/);
assert.equal(api.day(api.timeAt('2027-01-15',1500)),'2027-01-16');
assert.equal(new Date(api.timeAt('2027-01-15',457)).toISOString(),'2027-01-15T06:37:00.000Z');
assert.equal(new Date(api.timeAt('2027-07-15',457)).toISOString(),'2027-07-15T05:37:00.000Z');
console.log('OK route logic: 3 trips linked by provider vehicle, exact platform, prior stops, end marker, today/future, unlinked candidate, partial, empty, old worker, Zurich time and midnight');

