package ch.ascalendrier.pilot;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.webkit.*;
import android.view.WindowInsets;
import android.widget.*;
import org.json.*;

public class MainActivity extends Activity {
 private static final String SITE="https://scharnold72-max.github.io/planning-chauffeurs/";
 private WebView web;
 private TextView status;
 private AlertDialog permissionsDialog;
 private LinearLayout permissionsBox;
 private String syncState="En attente du calendrier";
 private void paintStatus(){if(status==null)return;android.content.SharedPreferences p=ReminderReceiver.prefs(this);boolean exact=Build.VERSION.SDK_INT<31||getSystemService(AlarmManager.class).canScheduleExactAlarms();boolean notify=getSystemService(NotificationManager.class).areNotificationsEnabled();status.setText((p.getBoolean("enabled",false)?"Rappels actifs":"Rappels désactivés")+" · "+(exact?"Alarmes OK":"Alarmes à autoriser")+" · "+(notify?"Notifications OK":"Notifications à autoriser")+"\n"+syncState);}

 private final Handler handler=new Handler(Looper.getMainLooper());
 private boolean active=false;
 private boolean ready=false;
 private final Runnable tick=new Runnable(){public void run(){if(!active)return; sync(); handler.postDelayed(this,5000);}};
 @Override public void onCreate(Bundle b){
 super.onCreate(b);
 LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);
 Button settings=new Button(this);settings.setText("⚙ Rappels · réglages Android");settings.setAllCaps(false);settings.setOnClickListener(v->settings());layout.addView(settings);
 Button permissions=new Button(this);permissions.setText("Autorisations · configuration");permissions.setAllCaps(false);permissions.setOnClickListener(v->showPermissions());layout.addView(permissions);
 status=new TextView(this);status.setTextSize(11);status.setPadding(12,2,12,5);status.setOnClickListener(v->settings());layout.addView(status);paintStatus();
 web=new WebView(this);layout.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(layout);layout.setOnApplyWindowInsetsListener((v,insets)->{if(Build.VERSION.SDK_INT>=30){android.graphics.Insets s=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());v.setPadding(s.left,s.top,s.right,s.bottom);}else{v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());}return insets;});layout.requestApplyInsets();
 web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(true);
 web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);
 web.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
 web.setWebViewClient(new WebViewClient(){
 @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){if(!r.isForMainFrame())return false;Uri u=r.getUrl();if(trusted(u))return false;try{if("https".equals(u.getScheme()))startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception ignored){}return true;}
 @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap icon){ready=false;}
 @Override public void onPageCommitVisible(WebView v,String url){ready=trusted(Uri.parse(url));sync();}
 @Override public void onPageFinished(WebView v,String url){ready=trusted(Uri.parse(url));sync();}
 });
 web.loadUrl(SITE); ReminderReceiver.channels(this);
 if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},1);
 else if(!ReminderReceiver.prefs(this).getBoolean("setupShownV6",false)){ReminderReceiver.prefs(this).edit().putBoolean("setupShownV6",true).apply();showPermissions();}
 }
 @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] results){super.onRequestPermissionsResult(requestCode,permissions,results);if(requestCode==1&&!ReminderReceiver.prefs(this).getBoolean("setupShownV6",false)){ReminderReceiver.prefs(this).edit().putBoolean("setupShownV6",true).apply();showPermissions();}}
 private boolean trusted(Uri u){return "https".equals(u.getScheme())&&"scharnold72-max.github.io".equals(u.getHost())&&u.getPath()!=null&&u.getPath().startsWith("/planning-chauffeurs/");}
 @Override protected void onResume(){super.onResume();paintStatus();refreshPermissions();active=true;handler.removeCallbacks(tick);handler.post(tick);}
 @Override protected void onPause(){active=false;handler.removeCallbacks(tick);super.onPause();}
 @Override protected void onDestroy(){handler.removeCallbacks(tick);super.onDestroy();}
 private void openSetting(String action,boolean packageUri){
  try{Intent i=new Intent(action);if(packageUri)i.setData(Uri.parse("package:"+getPackageName()));startActivity(i);}
  catch(Exception e){try{startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));}catch(Exception ignored){}}
 }
 private void permissionRow(String title,Boolean ok,Runnable action){
  Button b=new Button(this);b.setAllCaps(false);b.setText((ok==null?"• ":ok?"✓ ":"! ")+title);b.setTextColor(ok==null?0xff344054:ok?0xff157347:0xffb42318);b.setOnClickListener(v->action.run());permissionsBox.addView(b);
 }
 private void refreshPermissions(){
  if(permissionsBox==null||permissionsDialog==null||!permissionsDialog.isShowing())return;
  permissionsBox.removeAllViews();
  TextView hint=new TextView(this);hint.setText("Appuyez sur chaque autorisation manquante. Android demande votre accord. Revenez ici après chaque étape.");permissionsBox.addView(hint);
  permissionRow("Notifications",getSystemService(NotificationManager.class).areNotificationsEnabled(),()->startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName())));
  permissionRow("Alarmes exactes",Build.VERSION.SDK_INT<31||getSystemService(AlarmManager.class).canScheduleExactAlarms(),()->{if(Build.VERSION.SDK_INT>=31)openSetting(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,true);});
  permissionRow("Affichage flottant",Settings.canDrawOverlays(this),()->openSetting(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,true));
  permissionRow("Batterie · vérifier les restrictions",getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName())?Boolean.TRUE:null,()->openSetting(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,true));
  permissionRow("Accès restreint · si Android refuse",null,()->openSetting(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,true));
  permissionRow("Écran verrouillé · vérifier les notifications",null,()->startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName())));
  permissionRow("Tester la voix française",null,()->VoiceAnnouncement.test(this));
  permissionRow("Réglages de la voix Android",null,()->openSetting("com.android.settings.TTS_SETTINGS",false));
 }
 private void showPermissions(){
  permissionsBox=new LinearLayout(this);permissionsBox.setOrientation(1);permissionsBox.setPadding(24,12,24,12);
  ScrollView scroll=new ScrollView(this);scroll.addView(permissionsBox);
  permissionsDialog=new AlertDialog.Builder(this).setTitle("Configuration Android").setView(scroll).setPositiveButton("Fermer",null).create();
  permissionsDialog.show();refreshPermissions();
 }
 private void settings(){
 android.content.SharedPreferences p=ReminderReceiver.prefs(this);
 LinearLayout box=new LinearLayout(this);box.setPadding(24,12,24,0);box.setOrientation(1);
 Switch enabled=new Switch(this);enabled.setText("Activer les rappels natifs");enabled.setChecked(p.getBoolean("enabled",false));box.addView(enabled);
 TextView intro=new TextView(this);intro.setText("1 · Réveil automatique\n2 · Rappels périodiques\n3 · Rappels avant le début du service\nUne fréquence vide désactive les répétitions.");box.addView(intro);
 Button exactButton=new Button(this);exactButton.setText("Autoriser les alarmes exactes");exactButton.setOnClickListener(v->{if(Build.VERSION.SDK_INT>=31)startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getPackageName())));});box.addView(exactButton);
 Button notificationButton=new Button(this);notificationButton.setText("Réglages des notifications");notificationButton.setOnClickListener(v->startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName())));box.addView(notificationButton);
 EditText wake=number(box,"Réveil · minutes avant",p.getInt("wake",80));EditText leave=number(box,"Départ du domicile · minutes avant",p.getInt("leave",20));
 EditText pause=number(box,"Alarme de pause · minutes avant",p.getInt("pause",10));
 Switch wakeOn=new Switch(this);wakeOn.setText("Réveil automatique");wakeOn.setChecked(p.getBoolean("wakeOn",true));box.addView(wakeOn);
 Button testWake=new Button(this);testWake.setText("Tester le réveil maintenant");testWake.setOnClickListener(v->{try{startForegroundService(new Intent(this,WakeAlarmService.class));}catch(Exception ex){Toast.makeText(this,"Réveil indisponible",Toast.LENGTH_LONG).show();}});box.addView(testWake);
 Switch leaveOn=new Switch(this);leaveOn.setText("Alerte départ du domicile");leaveOn.setChecked(p.getBoolean("leaveOn",true));box.addView(leaveOn);
 EditText firstLead=number(box,"Annonces · commencer X min avant service",p.getInt("firstLead",60));
 EditText firstEvery=optional(box,"Annonces · toutes les X minutes (vide = aucune)",p.getInt("firstEvery",10));
 EditText lastEvery=optional(box,"Après l'heure de départ · toutes les X minutes",p.getInt("lastEvery",5));
 EditText pauseEvery=optional(box,"Pause · annonces toutes les X minutes",p.getInt("pauseEvery",10));
 EditText personalEvery=optional(box,"Rendez-vous personnel · annonces toutes les X minutes",p.getInt("personalEvery",5));
 Switch personalVoice=new Switch(this);personalVoice.setText("Prononcer les rappels personnels");personalVoice.setChecked(p.getBoolean("personalVoice",true));box.addView(personalVoice);
 Button testVoice=new Button(this);testVoice.setText("Tester la voix");testVoice.setOnClickListener(v->VoiceAnnouncement.test(this));box.addView(testVoice);
 Switch floating=new Switch(this);floating.setText("Minuteur flottant");floating.setChecked(p.getBoolean("floating",false));box.addView(floating);
 Button overlayPermission=new Button(this);overlayPermission.setText("Autoriser l’affichage par-dessus les applications");overlayPermission.setOnClickListener(v->{try{startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+getPackageName())));}catch(Exception ex){Toast.makeText(this,"Autorisation indisponible",Toast.LENGTH_LONG).show();}});box.addView(overlayPermission);
 Button testLock=new Button(this);testLock.setText("Tester le minuteur sur écran verrouillé · 2 minutes");testLock.setOnClickListener(v->{try{startForegroundService(new Intent(this,FloatingTimerService.class).putExtra("testUntil",System.currentTimeMillis()+120000L));Toast.makeText(this,"Verrouillez puis rallumez l’écran.",Toast.LENGTH_LONG).show();}catch(Exception ex){Toast.makeText(this,"Test indisponible",Toast.LENGTH_LONG).show();}});box.addView(testLock);
 Button testFloat=new Button(this);testFloat.setText("Tester le minuteur flottant · 2 minutes");testFloat.setOnClickListener(v->{if(!Settings.canDrawOverlays(this)){Toast.makeText(this,"Autorisez d’abord l’affichage flottant.",Toast.LENGTH_LONG).show();return;}try{startForegroundService(new Intent(this,FloatingTimerService.class).putExtra("testUntil",System.currentTimeMillis()+120000L));}catch(Exception ex){Toast.makeText(this,"Minuteur indisponible",Toast.LENGTH_LONG).show();}});box.addView(testFloat);
 ScrollView scroll=new ScrollView(this);scroll.addView(box);
 new AlertDialog.Builder(this).setTitle("Rappels Android (pilote)").setView(scroll).setNegativeButton("Annuler",null).setNeutralButton("Autorisations",(d,w)->{showPermissions();}).setPositiveButton("Enregistrer",(d,w)->{
 try{int a=minutes(wake),b=minutes(leave),c=minutes(pause);p.edit().putBoolean("enabled",enabled.isChecked()).putInt("wake",a).putInt("leave",b).putInt("pause",c).putBoolean("wakeOn",wakeOn.isChecked()).putBoolean("leaveOn",leaveOn.isChecked()).putInt("firstLead",minutes(firstLead)).putInt("firstEvery",optionalMinutes(firstEvery)).putInt("lastEvery",optionalMinutes(lastEvery)).putInt("pauseEvery",optionalMinutes(pauseEvery)).putInt("personalEvery",optionalMinutes(personalEvery)).putBoolean("personalVoice",personalVoice.isChecked()).putBoolean("floating",floating.isChecked()).apply();if(!enabled.isChecked()||!floating.isChecked())stopService(new Intent(this,FloatingTimerService.class));if(!enabled.isChecked())stopService(new Intent(this,WakeAlarmService.class));ReminderReceiver.replace(this,new JSONArray());paintStatus();sync();if(enabled.isChecked()&&Build.VERSION.SDK_INT>=31&&!getSystemService(AlarmManager.class).canScheduleExactAlarms())Toast.makeText(this,"Autorisez les alarmes exactes dans Rappels Android.",Toast.LENGTH_LONG).show();}catch(Exception e){Toast.makeText(this,"Durée invalide",Toast.LENGTH_LONG).show();}
 }).show();
 }
 private EditText number(LinearLayout l,String label,int value){TextView t=new TextView(this);t.setText(label);l.addView(t);EditText e=new EditText(this);e.setInputType(2);e.setText(""+value);l.addView(e);return e;}
 private EditText optional(LinearLayout l,String label,int value){EditText e=number(l,label,value);if(value==0)e.setText("");return e;}
 private int optionalMinutes(EditText e){return e.getText().toString().trim().isEmpty()?0:minutes(e);}
 private int minutes(EditText e){int n=Integer.parseInt(e.getText().toString());if(n<0||n>1440)throw new IllegalArgumentException();return n;}
 private void sync(){
 if(web==null||web.getUrl()==null||!trusted(Uri.parse(web.getUrl())))return;
 if(!ready&&web.getProgress()<100)return;
 if(!ReminderReceiver.prefs(this).getBoolean("enabled",false)){paintStatus();return;}
 String js="(()=>{try{if(typeof personalDriver==='undefined'||typeof loaded==='undefined')return null;if(!sessionToken||!personalDriver){if(document.body.classList.contains('as-session-resuming'))return null;return JSON.stringify({logout:true});}let now=Date.now(),max=now+7*86400000,items=[],seen=new Set();for(let x of (typeof personalItems==='undefined'?[]:personalItems)){let t=new Date(x.date+'T'+x.start).getTime(),k=[x.date,x.start,x.end,x.title].join('|');if(t>now&&t<max&&!seen.has(k)){seen.add(k);items.push({kind:'personal',t:t,label:String(x.title||''),lead:x.lead==null?reminderLead('personal'):Number(x.lead)});}}if(loaded){for(let r of records.filter(x=>x.driver===personalDriver)){try{let ss=serviceTranches(r),m=trancheMinutes(r.start);if(m===null&&ss.length)m=trancheMinutes(ss[0].start);if(m!==null){let t=shiftInstant(r.date,m);if(t>now&&t<max)items.push({kind:'work',t:t,lead:reminderLead('work'),place:String(ss.length?(ss[0].from||r.service||''):(r.service||''))});}for(let b of trancheBreaks(r)){if(b.end>now&&b.start<max)items.push({kind:'pause',t:b.end,start:b.start,eventAt:b.next,place:String(b.segment.from||'')});}}catch(e){}}}return JSON.stringify({items:items,loaded:loaded});}catch(e){return JSON.stringify({error:String(e)});}})()";
 web.evaluateJavascript(js,value->{try{Object decoded=new JSONTokener(value).nextValue();if(!(decoded instanceof String)){syncState="Calendrier en attente";paintStatus();return;}JSONObject data=new JSONObject((String)decoded);if(data.has("error")){syncState="Erreur calendrier : "+data.optString("error");paintStatus();return;}if(data.optBoolean("logout")){ReminderReceiver.replace(this,new JSONArray());stopService(new Intent(this,FloatingTimerService.class));stopService(new Intent(this,WakeAlarmService.class));return;}if(!data.optBoolean("loaded",false)){syncState="Chargement des données";paintStatus();return;}JSONArray input=data.getJSONArray("items"),out=new JSONArray();android.content.SharedPreferences p=ReminderReceiver.prefs(this);for(int i=0;i<input.length();i++){JSONObject x=input.getJSONObject(i);long t=x.getLong("t");String kind=x.getString("kind");String place=x.optString("place","");
 if(kind.equals("work")){
  int leaveMin=p.getInt("leave",20),first=p.getInt("firstLead",60);
  long split=t-leaveMin*60000L;
  if(p.getBoolean("wakeOn",true))add(out,t-p.getInt("wake",80)*60000L,t,"Réveil",false);
  if(p.getBoolean("leaveOn",true))add(out,split,t,"Départ du domicile",false);
  addTimer(out,t-x.optInt("lead",60)*60000L,t,t,"Début du service",place,"work");
  voices(out,t-first*60000L,t,Math.min(t,split),p.getInt("firstEvery",10),"work",place);
  voices(out,split,t,t,p.getInt("lastEvery",5),"work",place);
  if(p.getBoolean("leaveOn",true)&&p.getInt("lastEvery",5)==0)voices(out,split,t,t,Math.max(1,leaveMin+1),"work",place);
 }else if(kind.equals("pause")){
  long begin=x.getLong("start");
  addTimer(out,begin,t,x.optLong("eventAt",t),"Reprise du service",place,"pause");
  add(out,Math.max(begin,t-p.getInt("pause",10)*60000L),t,"Fin de pause",false);
  voices(out,begin,t,t,p.getInt("pauseEvery",10),"pause",place);
 }else{
  long begin=t-x.optInt("lead",60)*60000L;
  addTimer(out,begin,t,t,"Rendez-vous personnel",x.optString("label",""),"personal");
  add(out,t,t,"Rendez-vous personnel",false);
  if(p.getBoolean("personalVoice",true))voices(out,begin,t,t,p.getInt("personalEvery",5),"personal","");
 }} 
 ReminderReceiver.replace(this,out);
 int count=0;long now=System.currentTimeMillis();for(int k=0;k<out.length();k++)if(out.getJSONObject(k).optLong("end")>now)count++;
 syncState=count+" rappels / minuteurs synchronisés";paintStatus();
 }catch(Exception ex){syncState="Erreur de synchronisation : "+ex.getClass().getSimpleName();paintStatus();}});
 }
 private void voices(JSONArray a,long first,long end,long until,int every,String kind,String place)throws JSONException{
  if(every<=0)return;
  long step=every*60000L,now=System.currentTimeMillis();
  // Skip past announcements, bound total scheduled events, preserve the configured phase.
  long at=first;
  for(int count=0;at<until&&at<end&&count<96;count++,at+=step){
   JSONObject o=new JSONObject();o.put("at",at);o.put("end",end);o.put("title","Annonce vocale");o.put("timer",false);o.put("voice",true);o.put("kind",kind);o.put("place",place.length()>80?place.substring(0,80):place);a.put(o);
  }
 }
 private void addTimer(JSONArray a,long at,long end,long eventAt,String title,String place,String kind)throws JSONException{
  if(end<=System.currentTimeMillis())return;
  JSONObject o=new JSONObject();o.put("at",at);o.put("end",end);o.put("eventAt",eventAt);o.put("title",title);o.put("timer",true);o.put("kind",kind);o.put("place",place.length()>120?place.substring(0,120):place);a.put(o);
 }
 private void add(JSONArray a,long at,long end,String title,boolean timer)throws JSONException{if(end<=System.currentTimeMillis())return;JSONObject o=new JSONObject();o.put("at",at);o.put("end",end);o.put("title",title);o.put("timer",timer);a.put(o);}
}
