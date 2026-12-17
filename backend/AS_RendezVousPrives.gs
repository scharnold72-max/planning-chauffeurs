// AS Calendrier — rendez-vous personnels.
// Install this function in the existing Apps Script project.
// In tlDispatch_, after session authentication and before the final error, add:
// if(n==='deletePersonalAppointment')return tlDeletePersonalAppointment_(request,actor);
// In the existing Cloudflare Worker's METHODS allowlist, add 'deletePersonalAppointment'.
// Redeploy both existing services without changing their settings.
// The actor must come exclusively from the verified session, never from request.args.
function tlDeletePersonalAppointment_(request,actor){
  if(!actor)throw Error('Connexion requise.');
  const id=request.args[0];
  if(typeof id!=='string'||!id.trim()||id.length>128)throw Error('Identifiant invalide.');
  const p=PropertiesService.getScriptProperties();
  const k='TL_APPOINTMENTS_'+actor;
  const lock=LockService.getScriptLock();
  lock.waitLock(10000);
  try{
    const entries=JSON.parse(p.getProperty(k)||'[]');
    if(!Array.isArray(entries))throw Error('Données invalides.');
    const remaining=entries.filter(function(x){return x.id!==id;});
    if(remaining.length!==entries.length)p.setProperty(k,JSON.stringify(remaining));
    return {id:id,deleted:true};
  }finally{lock.releaseLock();}
}
