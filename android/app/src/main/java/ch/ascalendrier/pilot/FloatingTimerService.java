package ch.ascalendrier.pilot;
import android.app.*;
import android.content.*;
import android.os.*;
import android.widget.*;
import org.json.*;
import java.util.Locale;

public class FloatingTimerService extends Service {
 private static final int ID=908235;
 private Handler handler=new Handler(Looper.getMainLooper());
 private long testUntil=0, notifiedEnd=0;
 private String notifiedTitle="",notifiedDetails="";
 private boolean notifiedPromoted=false;
 private PendingIntent stopAction;
 private static final String CHANNEL="lockscreen_countdown_v7";
 private final Runnable tick=new Runnable(){public void run(){refresh();}};
 @Override public IBinder onBind(Intent i){return null;}
 @Override public int onStartCommand(Intent i,int flags,int startId){
  if(i!=null&&"STOP".equals(i.getAction())){
   if(testUntil<=System.currentTimeMillis())ReminderReceiver.prefs(this).edit().putLong("floatingDismissedUntil",currentEnd()).apply();
   stopSelf();return START_NOT_STICKY;
  }
  NotificationManager n=getSystemService(NotificationManager.class);
  NotificationChannel ch=new NotificationChannel(CHANNEL,"Minuteur · écran verrouillé",NotificationManager.IMPORTANCE_DEFAULT);ch.setSound(null,null);ch.enableVibration(false);ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);n.createNotificationChannel(ch);
  stopAction=PendingIntent.getService(this,2,new Intent(this,FloatingTimerService.class).setAction("STOP"),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  if(i!=null)testUntil=Math.max(testUntil,i.getLongExtra("testUntil",0));
  JSONObject item=currentTimer();
  startForeground(ID,countdown(item));
  if(serviceBand(item)&&!item.optBoolean("test"))n.cancel(ReminderReceiver.id(item)); // avoid a second, differently styled timer after the foreground strip is active
  notifiedEnd=item==null?0:item.optLong("end");notifiedTitle=item==null?"":bandTitle(item);notifiedDetails=item==null?"":notificationDetails(item);notifiedPromoted=shouldPromote(item);
  handler.removeCallbacks(tick);refresh();return START_NOT_STICKY;
 }
 private boolean shouldPromote(JSONObject item){
  if(Build.VERSION.SDK_INT<36||item==null||serviceBand(item))return false;
  long left=item.optLong("end")-System.currentTimeMillis();
  return left>0&&(testUntil>System.currentTimeMillis()||"pause".equals(item.optString("kind"))||"personal".equals(item.optString("kind"))||("work".equals(item.optString("kind"))&&left<=20*60000L));
 }
 static boolean serviceBand(JSONObject item){
  if(item==null)return false;
  String kind=item.optString("kind");return "work".equals(kind)||"pause".equals(kind);
 }
 static String formatVehicle(String raw){
  String s=raw==null?"":raw.trim();
  java.util.regex.Matcher m=java.util.regex.Pattern.compile("^(\\d+)\\s*[-–—:\\s]\\s*(\\d{1,2})$").matcher(s);
  if(m.matches())return m.group(1)+"-"+(m.group(2).length()==1?"0":"")+m.group(2);
  if(s.matches("\\d{3,5}"))return s.substring(0,s.length()-2)+"-"+s.substring(s.length()-2);
  return s.matches("[\\p{Pd}—–-]+")?"":s;
 }
 static String eventPlace(JSONObject item){
  String shortCode=item.optString("displayPlace","").trim().toUpperCase(Locale.ROOT);
  if(shortCode.matches("[A-Z0-9_.-]{1,12}"))return shortCode;
  String previous=item.optString("place","").trim();
  if(previous.isEmpty())previous=item.optString("displayPlace","").trim();
  return compactPlace(previous);
 }
 static String eventDirection(JSONObject item){
  String dir=item.optString("displayDirection","").trim();
  if(dir.isEmpty()){String[] parts=item.optString("place","").split("\\s*·\\s*Direction\\s+",2);if(parts.length==2)dir=parts[1].trim();}
  return dir;
 }
 static String normalized(String s){
  return java.text.Normalizer.normalize(s,java.text.Normalizer.Form.NFD).replaceAll("\\p{M}","").toUpperCase(Locale.ROOT).replaceAll("[\\s\\p{Pd}]+"," ").trim();
 }
 static boolean depot(String raw){
  String p=normalized(raw);
  return p.startsWith("DEPOT ")||p.equals("BO")||p.equals("DP")||p.equals("DPO")||p.equals("DD")||p.equals("BORDE")||p.equals("LA BORDE")||p.equals("PERRELET")||p.equals("PERRELET OUEST")||p.equals("DENGES");
 }
 static String eventTime(JSONObject item){
  return new java.text.SimpleDateFormat("HH:mm",Locale.FRANCE).format(new java.util.Date(item.optLong("eventAt",item.optLong("end"))));
 }
 static String bandTitle(JSONObject item){
  if(!serviceBand(item))return item.optString("title","Minuteur");
  String name=item.optString("driver","").trim();
  String title=("pause".equals(item.optString("kind"))?"☕ ":"⏰ ")+(name.isEmpty()?item.optString("title","Minuteur"):name);
  if(!formatVehicle(item.optString("vehicle","")).isEmpty()&&!eventPlace(item).isEmpty()&&!depot(eventPlace(item)))title+=" · Passage prévu";
  return title;
 }
 static String bandDetails(JSONObject item){
  if(!serviceBand(item))return ReminderReceiver.timerDetails(item);
  String bus=formatVehicle(item.optString("vehicle",""));
  String place=eventPlace(item);
  return (bus.isEmpty()?"":"🚌 "+bus+" · ")+(place.isEmpty()?"":place+" · ")+eventTime(item);
 }
 // Never produce a joined-up place name. Retain existing TL codes, or known aliases.
 static String compactPlace(String s){
  String source=s.trim().split("\\s*·\\s*",2)[0].trim();
  String n=normalized(source);
  if(n.contains("BORDE")&&depot(source))return "BO";
  if(n.contains("PERRELET")&&depot(source))return n.contains("OUEST")?"DPO":"DP";
  if(n.contains("DENGES")&&depot(source))return "DD";
  if(n.equals("SAINT FRANCOIS SUD"))return "SFS";
  if(n.equals("SAINT FRANCOIS NORD"))return "SFN";
  if(n.equals("SAINT FRANCOIS POSTE"))return "SFP";
  if(n.equals("PONT CHAUDRON"))return "PTD";
  if(n.equals("VIEUX MOULIN MONTE"))return "VMM";
  if(n.equals("PULLY VAL VERT")||n.equals("VAL VERT"))return "VVU";
  String upper=source.toUpperCase(Locale.ROOT);
  return upper.matches("[A-Z0-9_.-]{1,12}")?upper:"";
 }
 static String notificationDetails(JSONObject item){
  if(!serviceBand(item))return ReminderReceiver.timerDetails(item);
  String bus=formatVehicle(item.optString("vehicle","")),place=eventPlace(item),dir=eventDirection(item);
  return (bus.isEmpty()?"":"🚌 "+bus+" · ")+(place.isEmpty()?"":place+(dir.isEmpty()?"":" / direction "+dir)+" · ")+eventTime(item);
 }
 static String compactRoute(JSONObject item){
  if(!serviceBand(item))return "";
  String bus=formatVehicle(item.optString("vehicle","")),place=eventPlace(item);
  if(bus.isEmpty()||place.isEmpty())return "";
  return bus+" · "+place+" · "+eventTime(item);
 }
 static void addRouteMetadata(Notification.Builder b,JSONObject item){
  String route=compactRoute(item);
  if(!route.isEmpty()){Bundle extras=new Bundle();extras.putCharSequence(Notification.EXTRA_BIG_TEXT,route);b.addExtras(extras);}
 }
 private Notification countdown(JSONObject item){
  long end=item==null?0:item.optLong("end");
  boolean band=serviceBand(item);
  String title=item==null?"Minuteur":bandTitle(item);
  String detail=item==null||"personal".equals(item.optString("kind"))?"Temps restant":bandDetails(item);
  Notification.Builder b=new Notification.Builder(this,CHANNEL).setSmallIcon(R.drawable.ic_as_notification).setContentTitle(title).setContentText(band?notificationDetails(item):detail).setContentIntent(ReminderReceiver.open(this)).setVisibility(Notification.VISIBILITY_PUBLIC).setOnlyAlertOnce(true).setOngoing(true).setCategory(Notification.CATEGORY_STOPWATCH).addAction(new Notification.Action.Builder(null,"Masquer",stopAction).build());
  if(end>System.currentTimeMillis())b.setWhen(end).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true);
  if(band){
   RemoteViews view=new RemoteViews(getPackageName(),R.layout.as_timer_band);
   view.setTextViewText(R.id.as_timer_heading,title);
   String dir=eventDirection(item),code=eventPlace(item),bus=formatVehicle(item.optString("vehicle",""));
   view.setTextViewText(R.id.as_timer_details,dir.isEmpty()?detail:(bus.isEmpty()?"":"🚌 "+bus+" · ")+eventTime(item));
   view.setTextViewText(R.id.as_timer_direction,dir.isEmpty()?"":(code.isEmpty()?"":code+" / ")+"direction "+dir);
   view.setViewVisibility(R.id.as_timer_direction,dir.isEmpty()?android.view.View.GONE:android.view.View.VISIBLE);
   view.setChronometer(R.id.as_timer_value,SystemClock.elapsedRealtime()+Math.max(0,end-System.currentTimeMillis()),null,true);
   view.setChronometerCountDown(R.id.as_timer_value,true);
   b.setColor(0xff9c202d).setColorized(true).setCustomContentView(view).setCustomBigContentView(view).setStyle(new Notification.DecoratedCustomViewStyle());
  }
  addRouteMetadata(b,item);
  if(shouldPromote(item)){Bundle extras=new Bundle();extras.putBoolean("android.requestPromotedOngoing",true);b.addExtras(extras);}
  return b.build();
 }
 private long currentEnd(){JSONObject x=currentTimer();return x==null?0:x.optLong("end");}
 private JSONObject currentTimer(){
  long now=System.currentTimeMillis(),best=Long.MAX_VALUE;
  if(testUntil>now){JSONObject test=new JSONObject();try{test.put("end",testUntil);test.put("eventAt",testUntil);test.put("title","Test du minuteur");test.put("kind","pause");test.put("test",true);test.put("driver","Test · Conducteur");test.put("vehicle","201");test.put("displayPlace","SFS");}catch(JSONException ignored){}return test;}
  if(!ReminderReceiver.prefs(this).getBoolean("enabled",false))return null;
  JSONObject chosen=null;try{JSONArray items=new JSONArray(ReminderReceiver.prefs(this).getString("items","[]"));for(int j=0;j<items.length();j++){JSONObject x=items.getJSONObject(j);long end=x.optLong("end");if(x.optBoolean("timer")&&ReminderReceiver.floatingEnabled(this,x)&&x.optLong("at")<=now&&end>now&&end<best){best=end;chosen=x;}}}catch(Exception ignored){}
  return chosen;
 }
 private void refresh(){
  long now=System.currentTimeMillis();JSONObject item=currentTimer();long end=item==null?0:item.optLong("end");
  if(end<=now||(testUntil<=now&&end<=ReminderReceiver.prefs(this).getLong("floatingDismissedUntil",0))){stopSelf();return;}
  String title=bandTitle(item),summary=notificationDetails(item);
  boolean promote=shouldPromote(item);
  if(end!=notifiedEnd||!title.equals(notifiedTitle)||!summary.equals(notifiedDetails)||promote!=notifiedPromoted){NotificationManager n=getSystemService(NotificationManager.class);if(serviceBand(item)&&!item.optBoolean("test"))n.cancel(ReminderReceiver.id(item));n.notify(ID,countdown(item));notifiedEnd=end;notifiedTitle=title;notifiedDetails=summary;notifiedPromoted=promote;}
  // Notification chronometers continue to run on the lock screen; never create an application overlay.
  handler.postDelayed(tick,1000);
 }
 @Override public void onDestroy(){handler.removeCallbacks(tick);stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}
}
