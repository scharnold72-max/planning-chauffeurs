import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const html=fs.readFileSync('launcher-bridge.html','utf8');
execFileSync('python3',['tools/generate-launcher-bridge.py']);
assert.equal(fs.readFileSync('launcher-bridge.html','utf8'),html);
const script=html.split('<body><script>')[1].split('</script>')[0];
const storage=new Map();let now=Date.parse('2026-12-27T08:40:00Z');
class Clock extends Date{constructor(...a){super(...(a.length?a:[now]))}static now(){return now}}
const windows={asTrancheRoute:{watchWork(_input,cb){cb(null)},phaseForDay(){return null}}};
let remote=[];
const ctx=vm.createContext({window:windows,Date:Clock,Intl,localStorage:{getItem:k=>storage.get(k)||null},navigator:{onLine:true},fetch:async(_url,request)=>({ok:true,json:async()=>({ok:true,result:JSON.parse(request.body).name==='getAccess'?{people:['Arnold','Zoltan']}:remote})}),AbortController,setTimeout,clearTimeout});
vm.runInContext(script,ctx);
const r=(driver,date,start,vehicle)=>({driver,date,id:driver+date,start,end:'13:56',service:'BO',destination:'SA',work:'8h04',segments:[{line:'41',vehicle,from:'BO',to:'SA3',start:'05:10',end:'09:36'},{line:'44',vehicle:'44-01',from:'CR4',to:'CR4',start:'10:44',end:'13:43'}]});
function login(driver,rows){const token='test.'+(now+86400000)+'.sig';storage.set('planning-tl-driver-v3',driver);storage.set('planning-tl-token-v3',token);storage.set('as-offline-profile:'+driver,JSON.stringify({token,profile:{people:[driver]}}));storage.set('grillos_services_cache_v1:'+driver,JSON.stringify({time:now,records:rows}));remote=rows;}
const snapshot=()=>windows.asNativeCalendarDuty();
login('Arnold',[r('Arnold','2026-12-29','04:45','4-02'),r('Zoltan','2026-12-27','04:57','41-02')]);let a=snapshot();assert.equal(a.owner,'Arnold');assert.equal(a.nextServices.length,1);assert.equal(a.nextServices[0].vehicle,'4-02');assert.equal(a.nextServices[0].tranches.length,2);assert.equal(a.nextServices[0].tranches[0].vehicle,'4-02');
assert.ok(!JSON.stringify(a).includes('.sig'));assert.ok(!JSON.stringify(a).includes('notes'));
now+=5000;login('Zoltan',[r('Zoltan','2026-12-27','04:57','41-02')]);a=snapshot();assert.equal(a.owner,'Zoltan');assert.equal(a.nextServices[0].vehicle,'41-02');assert.equal(a.nextServices[0].tranches[0].vehicle,'41-02');
now+=5000;storage.set('grillos_services_cache_v1:Zoltan',JSON.stringify({time:now,records:[r('Zoltan','2026-12-27','04:59','44-01')]}));a=snapshot();assert.equal(a.nextServices[0].vehicle,'44-01');
storage.delete('planning-tl-token-v3');assert.equal(snapshot().logout,true);assert.equal(snapshot().nextServices,undefined);
console.log('OK: profile filtering, switch, save, logout, no credentials in snapshot');
