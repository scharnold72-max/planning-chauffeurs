/**
 * AS Calendrier — Group membership helpers (Google Apps Script).
 * STAGING SOURCE ONLY. Not active until integrated into the existing
 * authenticated Apps Script API and deployed.
 *
 * Preserve the existing listData/saveData auth protections. NEVER accept
 * the user name or the administrator flag from client-provided arguments.
 * Obtain {name,isAdmin} from a verified server-side session instead.
 *
 * Sheet schema "Groupes": GroupID | Nom | MembresJSON | UpdatedAt
 */
var AS_GROUPS_SHEET='Groupes';

function asGroupsSheet_(spreadsheet){
  var sh=spreadsheet.getSheetByName(AS_GROUPS_SHEET);
  if(!sh){
    sh=spreadsheet.insertSheet(AS_GROUPS_SHEET);
    sh.getRange(1,1,1,4).setValues([['GroupID','Nom','MembresJSON','UpdatedAt']]);
    sh.setFrozenRows(1);
  }
  return sh;
}
function asGroupsRead_(spreadsheet){
  var sh=spreadsheet.getSheetByName(AS_GROUPS_SHEET);
  if(!sh||sh.getLastRow()<2)return [];
  return sh.getRange(2,1,sh.getLastRow()-1,4).getValues()
    .filter(function(r){return r[0]&&r[1]})
    .map(function(r){
      var members=[];
      try{members=JSON.parse(r[2]||'[]')}catch(e){}
      return {id:String(r[0]),name:String(r[1]),members:Array.isArray(members)?members.map(String):[]};
    });
}
function asGroupsValidate_(groups,existingDrivers){
  if(!Array.isArray(groups)||groups.length>50)throw Error('Groupes invalides');
  var ids={},labels={};
  var allowed={};
  existingDrivers.forEach(function(n){allowed[String(n)]=true});
  return groups.map(function(g){
    var id=String(g.id||'').trim(),name=String(g.name||'').trim();
    if(!/^[a-zA-Z0-9_-]{1,64}$/.test(id)||name.length<1||name.length>60)
      throw Error('Identifiant ou nom invalide');
    if(ids[id]||labels[name.toLowerCase()])throw Error('Groupe en double');
    ids[id]=true;labels[name.toLowerCase()]=true;
    if(!Array.isArray(g.members))throw Error('Membres invalides');
    var members=[];
    g.members.forEach(function(member){
      var n=String(member);
      if(!allowed[n])throw Error('Conducteur inconnu : '+n);
      if(members.indexOf(n)<0)members.push(n);
    });
    return {id:id,name:name,members:members};
  });
}
function asGroupsSave_(spreadsheet,verifiedUser,groups,existingDrivers){
  if(!verifiedUser||verifiedUser.isAdmin!==true)throw Error('Administrateur requis');
  var normalized=asGroupsValidate_(groups,existingDrivers);
  var lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try{
    var sh=asGroupsSheet_(spreadsheet),last=sh.getLastRow();
    if(last>1)sh.getRange(2,1,last-1,4).clearContent();
    if(normalized.length){
      sh.getRange(2,1,normalized.length,4).setValues(
        normalized.map(function(g){return [g.id,g.name,JSON.stringify(g.members),new Date()]})
      );
    }
    SpreadsheetApp.flush();
  }finally{lock.releaseLock()}
  return normalized;
}
function asVisibleDrivers_(verifiedUser,groups,existingDrivers){
  if(!verifiedUser||!verifiedUser.name)throw Error('Session requise');
  if(verifiedUser.isAdmin===true)return existingDrivers.slice();
  var own=String(verifiedUser.name),visible={};
  visible[own]=true;
  groups.forEach(function(g){
    if(g.members.indexOf(own)>=0)g.members.forEach(function(n){visible[n]=true});
  });
  return existingDrivers.filter(function(n){return !!visible[n]});
}
function asCanModifyDriver_(verifiedUser,driver){
  return !!verifiedUser&&(verifiedUser.isAdmin===true||String(verifiedUser.name)===String(driver));
}

/**
 * Integration points in EXISTING backend, not exposed on their own:
 *
 * - listGroups: verify session. If admin, return asGroupsRead_(spreadsheet).
 * - saveGroups: verify admin session on SERVER, then call asGroupsSave_(...).
 * - listData: use asVisibleDrivers_ to restrict returned TL journeys.
 * - saveData / importData / deleteData: apply asCanModifyDriver_
 *   to the target driver on SERVER before any changes.
 * - Keep private appointments and other protected data outside group sharing.
 * - Existing "group" and "individual" legacy values should be migrated only
 *   after reviewing the current backend's user schema.
 *
 * Do not deploy this file alone; it is a library, not a replacement API.
 */