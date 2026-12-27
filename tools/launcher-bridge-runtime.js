// Read-only view; no sign-in, writes, reminders or independent account.
const DRIVER='planning-tl-driver-v3', TOKEN='planning-tl-token-v3', CACHE='grillos_services_cache_v1:';
let revision=0, scheduleAt=0, readAt=0, pending=null, denied=false, cacheAt=0;
function identity(){
 try{
  const driver=localStorage.getItem(DRIVER)||'',token=localStorage.getItem(TOKEN)||'';
  return driver&&token&&Number(token.split('.')[1])>Date.now()?{driver,token}:null;
 }catch(_){return null}
}
function same(id){const now=identity();return !!(now&&id&&now.driver===id.driver&&now.token===id.token);}
function stopTracking(){asWorkView=null;window.asTrancheRoute?.watchWork([],()=>{});}
function reset(id){
 revision++;personalDriver=id?.driver||'';sessionToken=id?.token||'';records=[];scheduleAt=0;cacheAt=0;readAt=0;pending=null;denied=false;stopTracking();
}
function cache(id){
 try{
  const profile=JSON.parse(localStorage.getItem('as-offline-profile:'+id.driver)||'null');
  const data=JSON.parse(localStorage.getItem(CACHE+id.driver)||'null');
  if(profile?.token!==id.token||!profile.profile?.people?.includes(id.driver)||!data||!Array.isArray(data.records)||!Number.isFinite(data.time)||data.time>Date.now()+60000||Date.now()-data.time>86400000)return;
  if(!denied&&data.time>cacheAt){cacheAt=data.time;records=data.records.filter(r=>r.driver===id.driver);scheduleAt=data.time;}
 }catch(_){}
}
function refresh(id,now){
 if(pending||now-readAt<60000)return;
 readAt=now;
 const gen=revision, seen=cacheAt;
 pending=(async()=>{
  try{
   const [profile,list]=await Promise.all([call('getAccess'),call('listData')]);
   if(!same(id)||gen!==revision)return;
   if(!profile?.people?.includes(id.driver)||!Array.isArray(list)){denied=true;records=[];scheduleAt=0;stopTracking();return}
   denied=false;cache(id);
   // A modification made in the real Calendar during the request wins.
   if(cacheAt===seen){records=list.filter(r=>r.driver===id.driver);scheduleAt=Date.now();}
  }catch(e){
   if(same(id)&&gen===revision&&/session|expir|autoris|authentif|jeton|token|401|403/i.test(String(e.message||e))){denied=true;records=[];scheduleAt=0;stopTracking();}
  }finally{if(gen===revision)pending=null}
 })();
}
window.asDeplacementsAPI=Object.freeze({session(){
 const id=identity();
 if(!same(id)||id.driver!==personalDriver||id.token!==sessionToken||denied||!scheduleAt)return null;
 return Object.freeze({driver:id.driver,isCurrent:()=>same(id)&&id.token===sessionToken&&!denied,request(name,payload){
  if(!same(id)||id.token!==sessionToken||denied||!['ojpLocations','ojpTrip','ojpDepartures'].includes(name))return Promise.reject(Error('Non autorisé'));
  return call(name,payload);
 }});
}});
window.asNativeCalendarDuty=function(){
 const id=identity();
 if(!id){if(sessionToken||personalDriver)reset(null);return {bridgeVersion:1,logout:true,loaded:false};}
 if(id.driver!==personalDriver||id.token!==sessionToken)reset(id);
 const now=Date.now();cache(id);refresh(id,now);
 if(denied)return {bridgeVersion:1,logout:true,loaded:false};
 if(!scheduleAt||now-scheduleAt>86400000){stopTracking();return {bridgeVersion:1,owner:id.driver,loaded:false};}
 window.asLauncherDutyHeartbeat=now;
 window.asTrancheRoute?.watchWork(asOwnTrancheContexts(),v=>{asWorkView=v});
 return {...asLauncherDutyState(now,records,asWorkView),bridgeVersion:1,owner:id.driver,scheduleAt};
};
