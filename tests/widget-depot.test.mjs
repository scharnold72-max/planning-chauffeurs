import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {gunzipSync} from 'node:zlib';
const read=f=>fs.readFileSync(f,'utf8'), data=JSON.parse(gunzipSync(Buffer.from(JSON.parse(read('tl-relay-schedule-v1.json')).gzip,'base64')));
const html=read('launcher-bridge.html'),ctx=vm.createContext({atob,Date,Intl,window:{},document:{createElement:()=>({setAttribute(){},addEventListener(){}}),body:{append(){}},head:{append(){}},getElementById:()=>null},navigator:{onLine:false},console});
vm.runInContext(html.split('<body><script>')[1].split('</script>')[0].replace('window.asNativeCalendarDuty=function','window.contexts=asTrancheContexts;window.asNativeCalendarDuty=function'),ctx);
for(const f of ['tl-relay-v67.js','tl-lines-v71.js','tl-tranche-route-v166.js'])vm.runInContext(read(f).replace('{attach,watchWork,phaseForDay,openCurrent}', '{prepareContext,proposedPlan,timeAt,routeView,resolveDutyLine}'),ctx);
const w=ctx.window,a=w.asTrancheRoute;
const r={date:'2027-01-02',start:'04:39',end:'13:19',service:'BO',destination:'SA'},seg={line:'7',vehicle:'7-01',from:'BO',to:'RID',start:'04:52',end:'08:30'};
const c=a.prepareContext(w.contexts(r,[seg])[0]),now=a.timeAt(r.date,300);

// Use the real background page and the public timetable, without an OJP connection.
const plan=a.proposedPlan(data,c);
assert.ok(plan?.runs.length);
const view=a.routeView(c,{result:plan},now,{});
assert.equal(view.name,'Horaire prévu - Prochain arrêt - Ours à 05:01');
assert.equal(view.direction,'Pully, Val-Vert');
assert.equal(view.highlight,false);
