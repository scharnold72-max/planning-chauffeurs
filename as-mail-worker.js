// AS Mail API v1 — separate Cloudflare Worker
const ORIGIN="https://scharnold72-max.github.io",BASE="https://as-mail-api.scharnold72.workers.dev",CAL="https://script.google.com/macros/s/AKfycbwMC2nb93WgV-oKkQ5JO105-VTJmkrq1QGOE5rF0oqfhGIChzcFAtpTUcDXnCOqyfN7Cg/exec";
const P={
 gmail:{slug:"google",id:"857074526787-f46bl3uktip6uj1a9se0pn6voirqhlou.apps.googleusercontent.com",secret:"GOOGLE_CLIENT_SECRET",auth:"https://accounts.google.com/o/oauth2/v2/auth",token:"https://oauth2.googleapis.com/token",scope:"https://www.googleapis.com/auth/gmail.modify",profile:"https://gmail.googleapis.com/gmail/v1/users/me/profile"},
 outlook:{slug:"microsoft",id:"d6ff9154-8666-4a13-bd62-4116239e11ce",secret:"MICROSOFT_CLIENT_SECRET",auth:"https://login.microsoftonline.com/common/oauth2/v2.0/authorize",token:"https://login.microsoftonline.com/common/oauth2/v2.0/token",scope:"https://graph.microsoft.com/Mail.ReadWrite https://graph.microsoft.com/Mail.Send https://graph.microsoft.com/User.Read offline_access",profile:"https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName"}
};
const enc=new TextEncoder(),dec=new TextDecoder();
const headers={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Methods":"POST, GET, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Vary":"Origin","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
function json(x,status=200){return new Response(JSON.stringify(x),{status,headers:{...headers,"Content-Type":"application/json; charset=utf-8"}})}
class Fault extends Error{constructor(message,status=400){super(message);this.status=status}}
function b64(x){return btoa(String.fromCharCode(...new Uint8Array(x))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")}
function unb64(x){return Uint8Array.from(atob(x.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(x.length/4)*4,"=")),c=>c.charCodeAt(0))}
function random(){return b64(crypto.getRandomValues(new Uint8Array(32)))}
async function hash(s){return b64(await crypto.subtle.digest("SHA-256",enc.encode(s)))}
async function key(env){let bytes;try{bytes=unb64(env.MAIL_ENCRYPTION_KEY||"")}catch{}if(!bytes||bytes.length!==32)throw new Fault("Clé de chiffrement invalide.",503);return crypto.subtle.importKey("raw",bytes,"AES-GCM",false,["encrypt","decrypt"])}
async function seal(env,value,aad){const iv=crypto.getRandomValues(new Uint8Array(12)),data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(aad)},await key(env),enc.encode(JSON.stringify(value)));return b64(iv)+"."+b64(data)}
async function open(env,value,aad){const [iv,data]=value.split(".");return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(iv),additionalData:enc.encode(aad)},await key(env),unb64(data))))}
async function schema(env){await env.DB.batch([
 env.DB.prepare("CREATE TABLE IF NOT EXISTS mail_accounts (owner TEXT NOT NULL, device TEXT NOT NULL, provider TEXT NOT NULL, secret TEXT NOT NULL, expires INTEGER NOT NULL, version TEXT NOT NULL, lease INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(owner,device,provider))"),
 env.DB.prepare("CREATE TABLE IF NOT EXISTS mail_flows (state TEXT PRIMARY KEY, owner TEXT NOT NULL, device TEXT NOT NULL, provider TEXT NOT NULL, verifier TEXT NOT NULL, expires INTEGER NOT NULL, status TEXT NOT NULL)")
])}
async function actor(session){
 // Existing Apps Script validates the HMAC and expiry; never trust a driver field from the client.
 if(typeof session!=="string"||session.length>240)throw new Fault("Connexion AS Calendrier requise.",401);
 const a=session.split(".");
 if(a.length!==4||!a[0]||!/^\d{13}$/.test(a[1])||Number(a[1])<=Date.now()||!/^[a-f0-9-]{36}$/.test(a[2])||!/^[A-Za-z0-9_-]{43}$/.test(a[3]))throw new Fault("Session AS Calendrier invalide.",401);
 let r,j;try{r=await fetch(CAL,{method:"POST",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:JSON.stringify({name:"getAccess",args:[],session}),redirect:"follow"});j=await r.json()}catch{throw new Fault("Validation de session indisponible (Apps Script).",503)}
 if(!r.ok||j.ok!==true||!Array.isArray(j.result?.people)||!j.result.people.includes(a[0])||!["admin","group","individual"].includes(j.result.access))throw new Fault("Session AS Calendrier refusée.",401);
 return a[0]
}
async function identity(body){const owner=await actor(body.session);if(typeof body.device!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(body.device))throw new Fault("Appareil invalide.");return {owner,device:await hash("AS-Mail-v1:"+owner+":"+body.device)}}
function provider(p){if(!Object.hasOwn(P,p))throw new Fault("Fournisseur inconnu.");return P[p]}
function aad(i,p){return JSON.stringify([i.owner,i.device,p])}
function redirect(c){return BASE+"/oauth/"+c.slug+"/callback"}
function safeProviderError(t){
 const allowed=["invalid_client","invalid_grant","invalid_scope","unauthorized_client","access_denied","interaction_required","consent_required","temporarily_unavailable","invalid_request","server_error"];
 const code=Array.isArray(t?.error_codes)&&/^\d{3,9}$/.test(String(t.error_codes[0]))?"AADSTS"+t.error_codes[0]:String(t?.error_description||"").match(/\bAADSTS\d{3,9}\b/)?.[0];
 const type=allowed.includes(t?.error)?t.error:"provider_error";
 return code?type+"_"+code:type;
}
function safeFlowMessage(code){
 if(code.includes("AADSTS7000215")||code.includes("AADSTS7000222")||code.includes("invalid_client"))return "Secret client refusé ou expiré ("+code+"). Vérifiez la Valeur dans Cloudflare.";
 if(code.includes("AADSTS65001")||code.includes("consent_required")||code.includes("access_denied"))return "Autorisation non accordée ("+code+").";
 return "Connexion AS Mail : "+code;
}
function tokenFault(code){const e=new Fault(safeFlowMessage(code),502);e.flowCode=code;return e}
async function exchange(env,c,params){
 if(!env[c.secret])throw tokenFault("token_secret_missing");
 const body=new URLSearchParams({client_id:c.id,client_secret:env[c.secret],...(c.slug==="microsoft"?{scope:c.scope}:{}),...params}).toString();
 let r;try{r=await fetch(c.token,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"},body,redirect:"manual"})}catch(e){throw tokenFault(/redirect/i.test(String(e?.message||""))?"token_transport_redirect":"token_transport")}
 if(r.status>=300&&r.status<400)throw tokenFault("token_redirect_http_"+r.status);
 let t;try{t=await r.json()}catch{throw tokenFault("token_non_json_http_"+r.status)}
 if(!t||typeof t!=="object")throw tokenFault("token_invalid_response");
 if(!r.ok||!t.access_token){const code="token_"+safeProviderError(t);const e=new Fault(safeFlowMessage(code),t.error==="invalid_grant"?409:502);e.flowCode=code;throw e}
 if(typeof t.access_token!=="string"||!Number.isFinite(Number(t.expires_in))||Number(t.expires_in)<=0)throw tokenFault("token_invalid_expiry");
 return t
}
function resultPage(ok,p){return new Response("<!doctype html><html lang='fr'><meta charset='utf-8'><title>AS Mail</title><p>"+(ok?"Compte connecté. Revenez à AS Mail.":"Connexion non terminée. Revenez à AS Mail et réessayez.")+"</p></html>",{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'","X-Content-Type-Options":"nosniff",...(p?{"Set-Cookie":"__Host-asmail_"+p+"=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0"}:{})}})}
async function start(env,i,p){const c=provider(p),state=random(),verifier=random(),expires=Date.now()+600000;
 if(!env[c.secret])throw new Fault("Fournisseur non configuré.",503);
 await env.DB.batch([
  env.DB.prepare("DELETE FROM mail_flows WHERE expires < ? OR (owner=? AND device=? AND provider=?)").bind(Date.now(),i.owner,i.device,p),
  env.DB.prepare("INSERT INTO mail_flows VALUES (?,?,?,?,?,?,?)").bind(state,i.owner,i.device,p,await seal(env,verifier,state),expires,"pending")
 ]);
 return {url:BASE+"/oauth/"+c.slug+"/launch?state="+state,state}
}
async function launch(req,env,p){
 const c=provider(p),state=new URL(req.url).searchParams.get("state")||"";
 if(!/^[A-Za-z0-9_-]{43}$/.test(state))return resultPage(false,p);
 const row=await env.DB.prepare("SELECT verifier FROM mail_flows WHERE state=? AND provider=? AND expires>? AND status='pending'").bind(state,p,Date.now()).first();
 if(!row)return resultPage(false,p);
 const changed=await env.DB.prepare("UPDATE mail_flows SET status='launched' WHERE state=? AND status='pending' AND expires>?").bind(state,Date.now()).run();
 if(changed.meta.changes!==1)return resultPage(false,p);
 const verifier=await open(env,row.verifier,state),u=new URL(c.auth);
 u.search=new URLSearchParams({client_id:c.id,redirect_uri:redirect(c),response_type:"code",scope:c.scope,state,code_challenge:await hash(verifier),code_challenge_method:"S256",...(p==="gmail"?{access_type:"offline",prompt:"consent select_account"}:{response_mode:"query",prompt:"select_account"})}).toString();
 return new Response(null,{status:302,headers:{Location:u.href,"Cache-Control":"no-store","Referrer-Policy":"no-referrer","Set-Cookie":"__Host-asmail_"+p+"="+state+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600"}})
}
async function callback(req,env,p){
 const c=provider(p),params=new URL(req.url).searchParams,state=params.get("state")||"";const cookie=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("__Host-asmail_"+p+"="));if(cookie!=="__Host-asmail_"+p+"="+state)return resultPage(false,p);
 if(!/^[A-Za-z0-9_-]{43}$/.test(state))return resultPage(false);
 const row=await env.DB.prepare("SELECT * FROM mail_flows WHERE state=? AND provider=? AND expires>? AND status='launched'").bind(state,p,Date.now()).first();
 if(!row)return resultPage(false,p);
 const claimed=await env.DB.prepare("UPDATE mail_flows SET status='processing' WHERE state=? AND status='launched' AND expires>?").bind(state,Date.now()).run();
 if(claimed.meta.changes!==1)return resultPage(false);
 let stage="consent";try{
  if(params.get("error")||!params.get("code")){const e=new Fault("Autorisation refusée.");e.flowCode="consent_"+safeProviderError({error:params.get("error"),error_description:params.get("error_description")});throw e}
  stage="pkce";const verifier=await open(env,row.verifier,state);
  stage="token";const t=await exchange(env,c,{grant_type:"authorization_code",code:params.get("code"),redirect_uri:redirect(c),code_verifier:verifier});
  stage="refresh_token";if(!t.refresh_token)throw new Fault("Autorisation durable non accordée.");
  stage="profile";const prof=await fetch(c.profile,{headers:{Authorization:"Bearer "+t.access_token},redirect:"manual"});if(prof.status>=300&&prof.status<400){const e=new Fault("Redirection fournisseur refusée.");e.flowCode="profile_redirect_http_"+prof.status;throw e}
  const data=await prof.json(),email=p==="gmail"?data.emailAddress:data.mail||data.userPrincipalName;
  if(!prof.ok||typeof email!=="string"||!email){const e=new Fault("Compte non identifié.");e.flowCode="profile_http_"+prof.status;throw e}
  stage="encryption";const secret=await seal(env,{refresh:t.refresh_token,access:t.access_token,email},aad(row,p));
  stage="database";const results=await env.DB.batch([
   env.DB.prepare("INSERT INTO mail_accounts (owner,device,provider,secret,expires,version,lease) SELECT owner,device,provider,?,?,?,0 FROM mail_flows WHERE state=? AND status='processing' AND expires>? ON CONFLICT(owner,device,provider) DO UPDATE SET secret=excluded.secret,expires=excluded.expires,version=excluded.version,lease=0").bind(secret,Date.now()+Number(t.expires_in)*1000,random(),state,Date.now()),
   env.DB.prepare("UPDATE mail_flows SET status='done',verifier='' WHERE state=? AND status='processing' AND expires>?").bind(state,Date.now())
  ]);
  return resultPage(results[0].meta.changes===1,p)
 }catch(e){const candidate=e?.flowCode||stage;const reason=/^[a-zA-Z0-9_]{1,100}$/.test(candidate)?candidate:"internal";await env.DB.prepare("UPDATE mail_flows SET status=?,verifier='' WHERE state=? AND status='processing'").bind("failed:"+reason,state).run();return resultPage(false,p)}
}
async function token(env,i,p){
 const c=provider(p),args=[i.owner,i.device,p],db=env.DB;
 for(let attempt=0;attempt<8;attempt++){
  const row=await db.prepare("SELECT * FROM mail_accounts WHERE owner=? AND device=? AND provider=?").bind(...args).first();
  if(!row)throw new Fault("Compte non connecté sur cet appareil.",404);
  const value=await open(env,row.secret,aad(i,p));
  if(row.expires>Date.now()+90000&&value.access)return {token:value.access,expires:row.expires,email:value.email};
  const now=Date.now(),lock=now+30000;
  const claim=await db.prepare("UPDATE mail_accounts SET lease=? WHERE owner=? AND device=? AND provider=? AND version=? AND lease<=?").bind(lock,...args,row.version,now).run();
  if(claim.meta.changes!==1){await new Promise(r=>setTimeout(r,350));continue}
  try{
   const t=await exchange(env,c,{grant_type:"refresh_token",refresh_token:value.refresh,...(p==="outlook"?{scope:c.scope}:{})});
   const expires=Date.now()+Number(t.expires_in)*1000,secret=await seal(env,{refresh:t.refresh_token||value.refresh,access:t.access_token,email:value.email},aad(i,p));
   const changed=await db.prepare("UPDATE mail_accounts SET secret=?,expires=?,version=?,lease=0 WHERE owner=? AND device=? AND provider=? AND version=? AND lease=?").bind(secret,expires,random(),...args,row.version,lock).run();
   if(changed.meta.changes!==1)throw new Fault("Compte modifié. Réessayez.",409);
   return {token:t.access_token,expires,email:value.email}
  }catch(e){await db.prepare("UPDATE mail_accounts SET lease=0 WHERE owner=? AND device=? AND provider=? AND version=? AND lease=?").bind(...args,row.version,lock).run();throw e}
 }
 throw new Fault("Renouvellement en cours. Réessayez.",503)
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname;
 try{
  if(path==="/health"&&req.method==="GET"){await key(env);await schema(env);return json({ok:true,version:1,revision:4,google:!!env.GOOGLE_CLIENT_SECRET,microsoft:!!env.MICROSOFT_CLIENT_SECRET})}
  const cb=Object.keys(P).find(x=>path==="/oauth/"+P[x].slug+"/callback");
  if(cb&&req.method==="GET")return await callback(req,env,cb);
  const lp=Object.keys(P).find(x=>path==="/oauth/"+P[x].slug+"/launch");if(lp&&req.method==="GET")return await launch(req,env,lp);
  if(req.headers.get("Origin")!==ORIGIN)return json({ok:false,error:"Origine non autorisée."},403);
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST"||!["/start","/flow","/status","/token","/disconnect"].includes(path))return json({ok:false,error:"Route inconnue."},404);
  const raw=await req.text();if(raw.length>8192)throw new Fault("Requête trop longue.",413);
  let body;try{body=JSON.parse(raw)}catch{throw new Fault("JSON invalide.")}
  if(!body||typeof body!=="object")throw new Fault("Requête invalide.");
  const i=await identity(body),p=body.provider;
  if(path==="/start")return json({ok:true,...await start(env,i,p)});
  if(path==="/status"){const q=await env.DB.prepare("SELECT provider FROM mail_accounts WHERE owner=? AND device=?").bind(i.owner,i.device).all();return json({ok:true,providers:q.results.map(x=>x.provider)})}
  provider(p);
  if(path==="/flow"){const row=await env.DB.prepare("SELECT status FROM mail_flows WHERE state=? AND owner=? AND device=? AND provider=? AND expires>?").bind(String(body.state||""),i.owner,i.device,p,Date.now()).first();if(row?.status?.startsWith("failed:"))throw new Fault(safeFlowMessage(row.status.slice(7)),409);return json({ok:true,status:row?.status||"expired"})}
  if(path==="/token")return json({ok:true,...await token(env,i,p)});
  await env.DB.batch([env.DB.prepare("DELETE FROM mail_flows WHERE owner=? AND device=? AND provider=?").bind(i.owner,i.device,p),env.DB.prepare("DELETE FROM mail_accounts WHERE owner=? AND device=? AND provider=?").bind(i.owner,i.device,p)]);
  return json({ok:true})
 }catch(e){if(path.includes("/callback"))return resultPage(false);return json({ok:false,error:e instanceof Fault?e.message:"Service AS Mail temporairement indisponible."},e instanceof Fault?e.status:503)}
}};
