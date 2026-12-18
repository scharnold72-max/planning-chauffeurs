package ch.ascalendrier.pilot;
import android.app.*;
import android.content.*;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.util.Locale;

public class FloatingTimerService extends Service {
 private static final int ID=908235;
 static volatile boolean settingsVisible=false;
 private Handler handler=new Handler(Looper.getMainLooper());
 private WindowManager wm;
 private LinearLayout bubble;
 private TextView value,heading,details;
 private WindowManager.LayoutParams params;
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
  notifiedEnd=item==null?0:item.optLong("end");notifiedTitle=item==null?"":bandTitle(item);notifiedDetails=item==null?"":bandDetails(item);notifiedPromoted=shouldPromote(item);
  wm=getSystemService(WindowManager.class);handler.removeCallbacks(tick);refresh();return START_NOT_STICKY;
 }
 private boolean shouldPromote(JSONObject item){
  if(Build.VERSION.SDK_INT<36||item==null||serviceBand(item))return false;
  long left=item.optLong("end")-System.currentTimeMillis();
  return left>0&&(testUntil>System.currentTimeMillis()||"pause".equals(item.optString("kind"))||"personal".equals(item.optString("kind"))||("work".equals(item.optString("kind"))&&left<=20*60000L));
 }
 private boolean serviceBand(JSONObject item){
  if(item==null)return false;
  String kind=item.optString("kind");return "work".equals(kind)||"pause".equals(kind);
 }
 static String formatVehicle(String raw){
  String s=raw==null?"":raw.trim();
  java.util.regex.Matcher m=java.util.regex.Pattern.compile("^(\\d+)\\s*[-:\\s]\\s*(\\d{1,2})$").matcher(s);
  if(m.matches())return m.group(1)+"-"+(m.group(2).length()==1?"0":"")+m.group(2);
  if(s.matches("\\d{3,5}"))return s.substring(0,s.length()-2)+"-"+s.substring(s.length()-2);
  return s;
 }
 static String shortPlace(String raw){
  String s=raw==null?"":raw.trim();
  String norm=java.text.Normalizer.normalize(s,java.text.Normalizer.Form.NFD).replaceAll("\\p{M}","").toUpperCase(Locale.ROOT).replaceAll("[\\s-]+"," ").trim();
  switch(norm){
   case "SAINT FRANCOIS SUD":return "SFS";
   case "SAINT FRANCOIS NORD":return "SFN";
   case "SAINT FRANCOIS POSTE":return "SFP";
   case "LA BORDE":case "DEPOT DE LA BORDE":return "BO";
   case "PERRELET":case "DEPOT DE PERRELET":return "DP";
   default:return s;
  }
 }
 private String bandTitle(JSONObject item){
  if(!serviceBand(item))return item.optString("title","Minuteur");
  String name=item.optString("driver","").trim();
  return ("pause".equals(item.optString("kind"))?"☕ ":"⏰ ")+(name.isEmpty()?item.optString("title","Minuteur"):name);
 }
 private String bandDetails(JSONObject item){
  if(!serviceBand(item))return ReminderReceiver.timerDetails(item);
  String bus=formatVehicle(item.optString("vehicle",""));
  String place=shortPlace(item.optString("displayPlace",item.optString("place","")));
  String time=new java.text.SimpleDateFormat("HH:mm",Locale.FRANCE).format(new java.util.Date(item.optLong("eventAt",item.optLong("end"))));
  return (bus.isEmpty()?"":"🚌 "+bus+" · ")+(place.isEmpty()?"":place+" · ")+time;
 }
 private Notification countdown(JSONObject item){
  long end=item==null?0:item.optLong("end");
  boolean band=serviceBand(item);
  String title=item==null?"Minuteur":bandTitle(item);
  String detail=item==null||"personal".equals(item.optString("kind"))?"Temps restant":bandDetails(item);
  Notification.Builder b=new Notification.Builder(this,CHANNEL).setSmallIcon(R.drawable.ic_as_notification).setContentTitle(title).setContentText(detail).setContentIntent(ReminderReceiver.open(this)).setVisibility(Notification.VISIBILITY_PUBLIC).setOnlyAlertOnce(true).setOngoing(true).setCategory(Notification.CATEGORY_STOPWATCH).addAction(new Notification.Action.Builder(null,"Masquer",stopAction).build());
  if(end>System.currentTimeMillis())b.setWhen(end).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true);
  if(band){
   RemoteViews view=new RemoteViews(getPackageName(),R.layout.as_timer_band);
   view.setTextViewText(R.id.as_timer_heading,title);
   view.setTextViewText(R.id.as_timer_details,detail);
   view.setChronometer(R.id.as_timer_value,SystemClock.elapsedRealtime()+Math.max(0,end-System.currentTimeMillis()),null,true);
   view.setChronometerCountDown(R.id.as_timer_value,true);
   b.setColor(0xff9c202d).setColorized(true).setCustomContentView(view).setCustomBigContentView(view).setStyle(new Notification.DecoratedCustomViewStyle());
  }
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
  String title=bandTitle(item),summary=bandDetails(item);
  boolean promote=shouldPromote(item);
  if(end!=notifiedEnd||!title.equals(notifiedTitle)||!summary.equals(notifiedDetails)||promote!=notifiedPromoted){NotificationManager n=getSystemService(NotificationManager.class);if(serviceBand(item)&&!item.optBoolean("test"))n.cancel(ReminderReceiver.id(item));n.notify(ID,countdown(item));notifiedEnd=end;notifiedTitle=title;notifiedDetails=summary;notifiedPromoted=promote;}
  if((settingsVisible&&testUntil<=now)||!Settings.canDrawOverlays(this)){removeBubble();handler.postDelayed(tick,1000);return;}
  if(getSystemService(KeyguardManager.class).isKeyguardLocked()){removeBubble();handler.postDelayed(tick,1000);return;}
  if(bubble==null){try{createBubble();}catch(Exception ex){stopSelf();return;}}
  heading.setText(title);details.setText(summary);
  long s=(end-now+999)/1000;value.setText(String.format(Locale.ROOT,"%02d:%02d:%02d",s/3600,(s%3600)/60,s%60));
  handler.postDelayed(tick,500);
 }
 private int dp(float n){return Math.round(n*getResources().getDisplayMetrics().density);}
 private void createBubble(){
  LinearLayout row=new LinearLayout(this);row.setOrientation(LinearLayout.HORIZONTAL);row.setGravity(Gravity.CENTER_VERTICAL);row.setPadding(dp(10),dp(5),dp(7),dp(5));
  GradientDrawable bg=new GradientDrawable();bg.setColor(Color.rgb(156,32,45));bg.setCornerRadius(dp(12));row.setBackground(bg);row.setElevation(dp(4));
  LinearLayout info=new LinearLayout(this);info.setOrientation(LinearLayout.VERTICAL);info.setGravity(Gravity.CENTER_VERTICAL);
  int maxInfo=Math.max(dp(100),Math.min(dp(220),getResources().getDisplayMetrics().widthPixels-dp(158)));
  row.addView(info,new LinearLayout.LayoutParams(-2,-2));
  heading=new TextView(this);heading.setTextColor(Color.WHITE);heading.setTextSize(14);heading.setTypeface(Typeface.DEFAULT,Typeface.BOLD);heading.setSingleLine(true);heading.setEllipsize(android.text.TextUtils.TruncateAt.END);heading.setMaxWidth(maxInfo);info.addView(heading);
  details=new TextView(this);details.setTextColor(Color.WHITE);details.setTextSize(14);details.setSingleLine(true);details.setEllipsize(android.text.TextUtils.TruncateAt.END);details.setMaxWidth(maxInfo);info.addView(details);
  value=new TextView(this);value.setTextColor(Color.WHITE);value.setTextSize(21);value.setTypeface(Typeface.MONOSPACE,Typeface.BOLD);value.setContentDescription("Temps restant");value.setGravity(Gravity.CENTER_VERTICAL);
  LinearLayout.LayoutParams clockParams=new LinearLayout.LayoutParams(-2,-1);clockParams.setMargins(dp(10),0,0,0);row.addView(value,clockParams);
  TextView close=new TextView(this);close.setText(" × ");close.setTextColor(Color.WHITE);close.setTextSize(18);close.setContentDescription("Masquer");row.addView(close);
  close.setOnClickListener(v->{if(testUntil<=System.currentTimeMillis())ReminderReceiver.prefs(this).edit().putLong("floatingDismissedUntil",currentEnd()).apply();stopSelf();});
  params=new WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT,WindowManager.LayoutParams.WRAP_CONTENT,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,PixelFormat.TRANSLUCENT);
  params.gravity=Gravity.TOP|Gravity.LEFT;params.x=dp(12);params.y=dp(100);
  value.setOnTouchListener(new View.OnTouchListener(){float sx,sy;int x,y;public boolean onTouch(View v,android.view.MotionEvent ev){switch(ev.getActionMasked()){case MotionEvent.ACTION_DOWN:sx=ev.getRawX();sy=ev.getRawY();x=params.x;y=params.y;return true;case MotionEvent.ACTION_MOVE:params.x=Math.max(0,Math.min(getResources().getDisplayMetrics().widthPixels-row.getWidth(),x+(int)(ev.getRawX()-sx)));params.y=Math.max(0,Math.min(getResources().getDisplayMetrics().heightPixels-row.getHeight(),y+(int)(ev.getRawY()-sy)));try{wm.updateViewLayout(row,params);}catch(Exception ignored){}return true;case MotionEvent.ACTION_UP:v.performClick();return true;default:return false;}}});
  wm.addView(row,params);bubble=row;
 }
 private void removeBubble(){if(bubble!=null){try{wm.removeView(bubble);}catch(Exception ignored){}bubble=null;}}
 @Override public void onDestroy(){handler.removeCallbacks(tick);removeBubble();stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}
}
