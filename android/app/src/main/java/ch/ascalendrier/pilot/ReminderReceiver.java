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
 NotificationManager n=c.getSystemService(NotificationManager.class);
 NotificationChannel timer=new NotificationChannel("timer_details","Minuteurs · heure et lieu",NotificationManager.IMPORTANCE_LOW);timer.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);n.createNotificationChannel(timer);
 NotificationChannel alarm=new NotificationChannel("alarm","Sonneries",NotificationManager.IMPORTANCE_HIGH);alarm.enableVibration(true);alarm.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());alarm.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);n.createNotificationChannel(alarm);
 }
 static int id(JSONObject x){return x.toString().hashCode() & 0x7fffffff;}
 static PendingIntent pending(Context c,JSONObject x,int flags){return PendingIntent.getBroadcast(c,id(x),new Intent(c,ReminderReceiver.class).putExtra("item",x.toString()),flags|PendingIntent.FLAG_IMMUTABLE);}
 static synchronized void replace(Context c,JSONArray next){String raw=next.toString(),old=prefs(c).getString("items","[]");boolean exact=Build.VERSION.SDK_INT<31||c.getSystemService(AlarmManager.class).canScheduleExactAlarms();boolean reschedule=exact&&!prefs(c).getBoolean("voiceAlarmClockV14",false);if(!exact)prefs(c).edit().remove("voiceAlarmClockV14").apply();if(raw.equals(old)&&!reschedule){try{long now=System.currentTimeMillis();for(int k=0;k<next.length();k++){JSONObject item=next.getJSONObject(k);if(item.optBoolean("timer")&&item.optLong("at")<=now&&item.optLong("end")>now)show(c,item);}}catch(Exception ignored){}return;}
 AlarmManager m=c.getSystemService(AlarmManager.class);NotificationManager n=c.getSystemService(NotificationManager.class);
 try{JSONArray prev=new JSONArray(old);java.util.HashSet<String> keep=new java.util.HashSet<>();for(int i=0;i<next.length();i++)keep.add(next.getJSONObject(i).toString());for(int i=0;i<prev.length();i++){JSONObject x=prev.getJSONObject(i);if(!keep.contains(x.toString())){PendingIntent p=pending(c,x,PendingIntent.FLAG_NO_CREATE);if(p!=null){m.cancel(p);p.cancel();}n.cancel(id(x));}}prefs(c).edit().putString("items",raw).apply();java.util.HashSet<String> before=new java.util.HashSet<>();for(int i=0;i<prev.length();i++)before.add(prev.getJSONObject(i).toString());for(int i=0;i<next.length();i++){JSONObject x=next.getJSONObject(i);if(reschedule||!before.contains(x.toString()))schedule(c,x);}if(reschedule)prefs(c).edit().putBoolean("voiceAlarmClockV14",true).apply();}catch(Exception ignored){}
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
   String key="lastVoice_"+x.optString("kind");if(prefs(c).getString(key,"").startsWith(x.optLong("end")+":"))continue;
   if(chosen==null||x.optLong("at")>chosen.optLong("at"))chosen=x;
  }}catch(Exception ignored){}
  if(chosen!=null&&claimVoice(c,chosen))VoiceAnnouncement.speak(c,chosen,null);
 }
 static void restore(Context c){if(!prefs(c).getBoolean("enabled",false))return;try{JSONArray a=new JSONArray(prefs(c).getString("items","[]"));for(int i=0;i<a.length();i++)schedule(c,a.getJSONObject(i));}catch(Exception ignored){}}
 static void schedule(Context c,JSONObject x){long now=System.currentTimeMillis(),at=x.optLong("at"),end=x.optLong("end");boolean timer=x.optBoolean("timer");if(timer&&end<=now||!timer&&at<now)return;
 AlarmManager m=c.getSystemService(AlarmManager.class);if(timer&&at<=now){show(c,x);return;}PendingIntent p=pending(c,x,PendingIntent.FLAG_UPDATE_CURRENT);
 try{if(Build.VERSION.SDK_INT<31||m.canScheduleExactAlarms()){if(timer&&!x.optBoolean("voice"))m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,p);else m.setAlarmClock(new AlarmManager.AlarmClockInfo(at,open(c)),p);}else m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,p);}catch(SecurityException ignored){}
 }
 static PendingIntent open(Context c){return PendingIntent.getActivity(c,0,new Intent(c,MainActivity.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
 static String timerDetails(JSONObject x){
  String time=new java.text.SimpleDateFormat("HH:mm",java.util.Locale.FRANCE).format(new java.util.Date(x.optLong("eventAt",x.optLong("end"))));
  String place=x.optString("place","").trim();
  if(!"personal".equals(x.optString("kind")))place=VoiceAnnouncement.fullPlace(place);
  return (place.isEmpty()?"":place+" · ")+time;
 }
 static void show(Context c,JSONObject x){if(!prefs(c).getBoolean("enabled",false))return;channels(c);boolean timer=x.optBoolean("timer");long left=x.optLong("end")-System.currentTimeMillis();if(timer&&left<=0)return;
 Notification.Builder b=new Notification.Builder(c,timer?"timer_details":"alarm").setSmallIcon(R.drawable.ic_as_notification).setContentTitle(x.optString("title")).setContentIntent(open(c)).setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(!timer);
 if(timer)b.setVisibility("personal".equals(x.optString("kind"))?Notification.VISIBILITY_PRIVATE:Notification.VISIBILITY_PUBLIC).setContentText(timerDetails(x)).setWhen(x.optLong("end")).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true).setTimeoutAfter(left).setOngoing(true);else b.setCategory(Notification.CATEGORY_ALARM).setContentText("Rappel AS Calendrier");
 try{c.getSystemService(NotificationManager.class).notify(id(x),b.build());}catch(SecurityException ignored){}
 if(timer&&floatingEnabled(c,x)){try{c.startForegroundService(new Intent(c,FloatingTimerService.class));}catch(Exception ignored){}}
 }
 @Override public void onReceive(Context c,Intent i){try{JSONObject x=new JSONObject(i.getStringExtra("item"));JSONArray a=new JSONArray(prefs(c).getString("items","[]"));for(int j=0;j<a.length();j++)if(a.getJSONObject(j).toString().equals(x.toString())){if(x.optBoolean("voice")){if(System.currentTimeMillis()-x.optLong("at")<120000&&claimVoice(c,x))VoiceAnnouncement.speak(c,x,goAsync());}else if("Réveil".equals(x.optString("title"))&&prefs(c).getBoolean("enabled",false)&&System.currentTimeMillis()-x.optLong("at")<120000){try{c.startForegroundService(new Intent(c,WakeAlarmService.class));}catch(Exception ex){show(c,x);}}else show(c,x);return;}}catch(Exception ignored){}}
}
