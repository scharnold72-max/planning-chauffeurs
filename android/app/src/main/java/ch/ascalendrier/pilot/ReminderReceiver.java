package ch.ascalendrier.pilot;
import android.app.*;
import android.content.*;
import android.os.*;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import org.json.*;
public class ReminderReceiver extends BroadcastReceiver {
 static android.content.SharedPreferences prefs(Context c){return c.getSharedPreferences("native_reminders",Context.MODE_PRIVATE);}
 static boolean floatingEnabled(Context c,JSONObject x){return "personal".equals(x.optString("kind"))?prefs(c).getBoolean("personalFloating",prefs(c).getBoolean("floating",false)):prefs(c).getBoolean("floating",false);}
 static void channels(Context c){
 WakeAlarmService.channel(c);
 NotificationManager n=c.getSystemService(NotificationManager.class);
 NotificationChannel timer=new NotificationChannel("timer_silent_v16","Minuteurs silencieux",NotificationManager.IMPORTANCE_LOW);timer.setSound(null,null);timer.enableVibration(false);timer.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);n.createNotificationChannel(timer);
 NotificationChannel alarm=new NotificationChannel("alarm","Sonneries",NotificationManager.IMPORTANCE_HIGH);alarm.enableVibration(true);alarm.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());alarm.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);n.createNotificationChannel(alarm);
 NotificationChannel alert=new NotificationChannel("short_alert_v16","Alertes de départ et de fin de pause",NotificationManager.IMPORTANCE_HIGH);alert.setSound(null,null);alert.enableVibration(false);alert.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);n.createNotificationChannel(alert);
 }
 static int id(JSONObject x){return x.toString().hashCode() & 0x7fffffff;}
 static PendingIntent pending(Context c,JSONObject x,int flags){return PendingIntent.getBroadcast(c,id(x),new Intent(c,ReminderReceiver.class).putExtra("item",x.toString()),flags|PendingIntent.FLAG_IMMUTABLE);}
 // Schedule only the next voice alarm per kind, then chain the remaining ones.
 static synchronized void replace(Context c,JSONArray next){
  String raw=next.toString(),old=prefs(c).getString("items","[]");
  boolean exact=Build.VERSION.SDK_INT<31||c.getSystemService(AlarmManager.class).canScheduleExactAlarms();
  boolean migrated=prefs(c).getBoolean("voiceChainedV15",false);
  boolean rearm=!migrated||(exact&&!prefs(c).getBoolean("voiceAlarmClockV14",false));
  if(!exact)prefs(c).edit().remove("voiceAlarmClockV14").apply();
  if(raw.equals(old)&&!rearm){try{long now=System.currentTimeMillis();for(int k=0;k<next.length();k++){JSONObject x=next.getJSONObject(k);if(x.optBoolean("timer")&&x.optLong("at")<=now&&x.optLong("end")>now)show(c,x);}}catch(Exception ignored){}return;}
  AlarmManager m=c.getSystemService(AlarmManager.class);NotificationManager n=c.getSystemService(NotificationManager.class);
  try{
   JSONArray prev=new JSONArray(old);java.util.HashSet<String> keep=new java.util.HashSet<>(),before=new java.util.HashSet<>();
   for(int k=0;k<next.length();k++)keep.add(next.getJSONObject(k).toString());
   for(int k=0;k<prev.length();k++){JSONObject x=prev.getJSONObject(k);before.add(x.toString());if(x.optBoolean("voice")||!keep.contains(x.toString())){PendingIntent p=pending(c,x,PendingIntent.FLAG_NO_CREATE);if(p!=null){m.cancel(p);p.cancel();}if(!keep.contains(x.toString()))n.cancel(id(x));}}
   prefs(c).edit().putString("items",raw).putBoolean("voiceChainedV15",true).putBoolean("voiceAlarmClockV14",exact).apply();
   for(int k=0;k<next.length();k++){JSONObject x=next.getJSONObject(k);if(!x.optBoolean("voice")&&(rearm||!before.contains(x.toString())))schedule(c,x);}
   for(String kind:new String[]{"work","pause","personal"})scheduleNextVoice(c,next,kind);
  }catch(Exception ignored){}
 }
 static void scheduleNextVoice(Context c,JSONArray items,String kind){
  long now=System.currentTimeMillis();JSONObject next=null;
  try{for(int k=0;k<items.length();k++){JSONObject x=items.getJSONObject(k);if(!x.optBoolean("voice")||!kind.equals(x.optString("kind"))||!voiceAllowed(c,x)||x.optLong("at")<=now||x.optLong("end")<=now)continue;if(next==null||x.optLong("at")<next.optLong("at"))next=x;}if(next!=null)schedule(c,next);}catch(Exception ignored){}
 }
 static boolean voiceAllowed(Context c,JSONObject x){
  String kind=x.optString("kind");
  return prefs(c).getBoolean("enabled",false)&&prefs(c).getBoolean("personal".equals(kind)?"personalVoice":"pause".equals(kind)?"pauseVoice":"workVoice",true);
 }
 static synchronized boolean claimVoice(Context c,JSONObject x){
  if(!voiceAllowed(c,x)||x.optLong("end")<=System.currentTimeMillis())return false;
  String key="lastVoice_"+x.optString("kind");String event=Long.toString(x.optLong("end"));long at=x.optLong("at");
  String old=prefs(c).getString(key,"");if(old.startsWith(event+":")){try{if(Long.parseLong(old.substring(event.length()+1))>=at)return false;}catch(Exception ignored){}}
  prefs(c).edit().putString(key,event+":"+at).apply();return true;
 }
 // Opening the calendar after the start of a reminder window must not silently miss every elapsed announcement.
 static void catchUpVoice(Context c,JSONArray items){
  long now=System.currentTimeMillis();JSONObject chosen=null;
  try{for(int i=0;i<items.length();i++){JSONObject x=items.getJSONObject(i);if(!x.optBoolean("voice")||!voiceAllowed(c,x)||x.optLong("end")<=now||x.optLong("at")>now||now-x.optLong("at")>20*60000L)continue;
   String key="lastVoice_"+x.optString("kind");String event=x.optLong("end")+":";String last=prefs(c).getString(key,"");if(last.startsWith(event)){try{if(Long.parseLong(last.substring(event.length()))>=x.optLong("at"))continue;}catch(Exception ignored){}if(now-x.optLong("at")>120000L)continue;}
   if(chosen==null||x.optLong("at")>chosen.optLong("at"))chosen=x;
  }}catch(Exception ignored){}
  if(chosen!=null&&claimVoice(c,chosen))VoiceAnnouncement.speak(c,chosen,null);
 }
 static void restore(Context c){if(!prefs(c).getBoolean("enabled",false))return;try{JSONArray a=new JSONArray(prefs(c).getString("items","[]"));for(int i=0;i<a.length();i++){JSONObject x=a.getJSONObject(i);if(!x.optBoolean("voice"))schedule(c,x);}for(String kind:new String[]{"work","pause","personal"})scheduleNextVoice(c,a,kind);}catch(Exception ignored){}}
 static void schedule(Context c,JSONObject x){long now=System.currentTimeMillis(),at=x.optLong("at"),end=x.optLong("end");boolean timer=x.optBoolean("timer");if(timer&&end<=now||!timer&&at<now)return;
 AlarmManager m=c.getSystemService(AlarmManager.class);if(timer&&at<=now){show(c,x);return;}PendingIntent p=pending(c,x,PendingIntent.FLAG_UPDATE_CURRENT);
 try{if(Build.VERSION.SDK_INT<31||m.canScheduleExactAlarms()){if(timer&&!x.optBoolean("voice"))m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,p);else m.setAlarmClock(new AlarmManager.AlarmClockInfo(at,open(c)),p);}else m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,p);}catch(RuntimeException ignored){}
 }
 static PendingIntent open(Context c){return PendingIntent.getActivity(c,0,new Intent(c,MainActivity.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
 static String timerDetails(JSONObject x){
  if(FloatingTimerService.serviceBand(x))return FloatingTimerService.notificationDetails(x);
  String time=new java.text.SimpleDateFormat("HH:mm",java.util.Locale.FRANCE).format(new java.util.Date(x.optLong("eventAt",x.optLong("end"))));
  String place=x.optString("place","").trim();
  if(!"personal".equals(x.optString("kind")))place=VoiceAnnouncement.fullPlace(place);
  return (place.isEmpty()?"":place+" · ")+time;
 }
 static void show(Context c,JSONObject x){if(!prefs(c).getBoolean("enabled",false))return;channels(c);boolean timer=x.optBoolean("timer");long left=x.optLong("end")-System.currentTimeMillis();if(timer&&left<=0)return;
 Notification.Builder b=new Notification.Builder(c,timer?"timer_silent_v16":"Réveil".equals(x.optString("title"))?"alarm":"short_alert_v16").setSmallIcon(R.drawable.ic_as_notification).setContentTitle(x.optString("title")).setContentIntent(open(c)).setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(!timer).setOnlyAlertOnce(true);
 if(timer&&FloatingTimerService.serviceBand(x))b.setContentTitle(FloatingTimerService.bandTitle(x));
 if(timer)b.setVisibility("personal".equals(x.optString("kind"))?Notification.VISIBILITY_PRIVATE:Notification.VISIBILITY_PUBLIC).setContentText(timerDetails(x)).setWhen(x.optLong("end")).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true).setTimeoutAfter(left).setOngoing(true);else b.setCategory(Notification.CATEGORY_ALARM).setContentText("Rappel AS Calendrier");
 if(timer)FloatingTimerService.addRouteMetadata(b,x);
 try{c.getSystemService(NotificationManager.class).notify(id(x),b.build());}catch(SecurityException ignored){}
 if(timer&&floatingEnabled(c,x)){try{c.startForegroundService(new Intent(c,FloatingTimerService.class));}catch(Exception ignored){}}
 }
 static void scheduleWakeTest(Context c){
  long at=System.currentTimeMillis()+15000L;
  AlarmManager m=c.getSystemService(AlarmManager.class);
  PendingIntent pi=PendingIntent.getBroadcast(c,902121,new Intent(c,ReminderReceiver.class).setAction("WAKE_TEST").putExtra("at",at),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  if(Build.VERSION.SDK_INT>=31&&!m.canScheduleExactAlarms())throw new IllegalStateException("Exact alarms permission");
  m.setAlarmClock(new AlarmManager.AlarmClockInfo(at,open(c)),pi);
 }
 @Override public void onReceive(Context c,Intent i){
 if("WAKE_TEST".equals(i.getAction())){
  long at=i.getLongExtra("at",0);
  if(at>0&&Math.abs(System.currentTimeMillis()-at)<120000L){try{c.startForegroundService(new Intent(c,WakeAlarmService.class).putExtra("at",at).putExtra("test",true));}catch(Exception ignored){}}
  return;
 }
 try{JSONObject x=new JSONObject(i.getStringExtra("item"));JSONArray a=new JSONArray(prefs(c).getString("items","[]"));for(int j=0;j<a.length();j++)if(a.getJSONObject(j).toString().equals(x.toString())){if(x.optBoolean("voice")){scheduleNextVoice(c,a,x.optString("kind"));if(System.currentTimeMillis()-x.optLong("at")<120000&&claimVoice(c,x))VoiceAnnouncement.speak(c,x,goAsync());}else if("Réveil".equals(x.optString("title"))&&prefs(c).getBoolean("enabled",false)&&System.currentTimeMillis()-x.optLong("at")<120000){try{c.startForegroundService(new Intent(c,WakeAlarmService.class).putExtra("at",x.optLong("at")).putExtra("serviceAt",x.optLong("end")));}catch(Exception ex){show(c,x);}}else {show(c,x);if(!x.optBoolean("timer")&&prefs(c).getBoolean("enabled",false)&&System.currentTimeMillis()-x.optLong("at")<120000L)VoiceAnnouncement.chime();}return;}}catch(Exception ignored){}}
}
