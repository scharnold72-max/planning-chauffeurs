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
 private Handler handler=new Handler(Looper.getMainLooper());
 private WindowManager wm;
 private LinearLayout bubble;
 private TextView value,details;
 private WindowManager.LayoutParams params;
 private long testUntil=0;
 private final Runnable tick=new Runnable(){public void run(){refresh();}};
 @Override public IBinder onBind(Intent i){return null;}
 @Override public int onStartCommand(Intent i,int flags,int startId){
  if(i!=null&&"STOP".equals(i.getAction())){
   ReminderReceiver.prefs(this).edit().putLong("floatingDismissedUntil",currentEnd()).apply();
   stopSelf();return START_NOT_STICKY;
  }
  NotificationManager n=getSystemService(NotificationManager.class);
  NotificationChannel ch=new NotificationChannel("floating_active","Minuteur flottant",NotificationManager.IMPORTANCE_LOW);n.createNotificationChannel(ch);
  PendingIntent stop=PendingIntent.getService(this,2,new Intent(this,FloatingTimerService.class).setAction("STOP"),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  Notification note=new Notification.Builder(this,"floating_active").setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setContentTitle("AS Calendrier · Minuteur flottant").setContentText("Masquer le minuteur").setContentIntent(ReminderReceiver.open(this)).setVisibility(Notification.VISIBILITY_PRIVATE).setOngoing(true).addAction(new Notification.Action.Builder(null,"Masquer",stop).build()).build();
  startForeground(ID,note);
  if(i!=null)testUntil=Math.max(testUntil,i.getLongExtra("testUntil",0));
  wm=getSystemService(WindowManager.class);handler.removeCallbacks(tick);refresh();return START_NOT_STICKY;
 }
 private long currentEnd(){JSONObject x=currentTimer();return x==null?0:x.optLong("end");}
 private JSONObject currentTimer(){
  long now=System.currentTimeMillis(),best=Long.MAX_VALUE;
  if(testUntil>now){JSONObject test=new JSONObject();try{test.put("end",testUntil);test.put("title","Test du minuteur");}catch(JSONException ignored){}return test;}
  if(!ReminderReceiver.prefs(this).getBoolean("enabled",false)||!ReminderReceiver.prefs(this).getBoolean("floating",false))return null;
  JSONObject chosen=null;try{JSONArray items=new JSONArray(ReminderReceiver.prefs(this).getString("items","[]"));for(int j=0;j<items.length();j++){JSONObject x=items.getJSONObject(j);long end=x.optLong("end");if(x.optBoolean("timer")&&x.optLong("at")<=now&&end>now&&end<best){best=end;chosen=x;}}}catch(Exception ignored){}
  return chosen;
 }
 private void refresh(){
  long now=System.currentTimeMillis();JSONObject item=currentTimer();long end=item==null?0:item.optLong("end");
  if(!Settings.canDrawOverlays(this)||end<=now||(testUntil<=now&&end<=ReminderReceiver.prefs(this).getLong("floatingDismissedUntil",0))){stopSelf();return;}
  if(getSystemService(KeyguardManager.class).isKeyguardLocked()){removeBubble();handler.postDelayed(tick,1000);return;}
  if(bubble==null){try{createBubble();}catch(Exception ex){stopSelf();return;}}
  details.setText(item.optString("title")+"\n"+ReminderReceiver.timerDetails(item));
  long s=(end-now+999)/1000;value.setText(String.format(Locale.ROOT,"%02d:%02d:%02d",s/3600,(s%3600)/60,s%60));
  handler.postDelayed(tick,500);
 }
 private int dp(float n){return Math.round(n*getResources().getDisplayMetrics().density);}
 private void createBubble(){
  LinearLayout row=new LinearLayout(this);row.setOrientation(LinearLayout.HORIZONTAL);row.setGravity(Gravity.CENTER_VERTICAL);row.setPadding(dp(10),dp(5),dp(7),dp(5));
  GradientDrawable bg=new GradientDrawable();bg.setColor(Color.rgb(156,32,45));bg.setCornerRadius(dp(12));row.setBackground(bg);row.setElevation(dp(4));
  LinearLayout info=new LinearLayout(this);info.setOrientation(LinearLayout.VERTICAL);row.addView(info);
  details=new TextView(this);details.setTextColor(Color.WHITE);details.setTextSize(12);details.setMaxWidth(dp(220));info.addView(details);
  value=new TextView(this);value.setTextColor(Color.WHITE);value.setTextSize(19);value.setTypeface(Typeface.MONOSPACE,Typeface.BOLD);value.setContentDescription("Temps restant");info.addView(value);
  TextView close=new TextView(this);close.setText(" × ");close.setTextColor(Color.WHITE);close.setTextSize(24);close.setContentDescription("Masquer");row.addView(close);
  close.setOnClickListener(v->{ReminderReceiver.prefs(this).edit().putLong("floatingDismissedUntil",currentEnd()).apply();stopSelf();});
  params=new WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT,WindowManager.LayoutParams.WRAP_CONTENT,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,PixelFormat.TRANSLUCENT);
  params.gravity=Gravity.TOP|Gravity.LEFT;params.x=dp(12);params.y=dp(100);
  value.setOnTouchListener(new View.OnTouchListener(){float sx,sy;int x,y;public boolean onTouch(View v,android.view.MotionEvent ev){switch(ev.getActionMasked()){case MotionEvent.ACTION_DOWN:sx=ev.getRawX();sy=ev.getRawY();x=params.x;y=params.y;return true;case MotionEvent.ACTION_MOVE:params.x=Math.max(0,Math.min(getResources().getDisplayMetrics().widthPixels-row.getWidth(),x+(int)(ev.getRawX()-sx)));params.y=Math.max(0,Math.min(getResources().getDisplayMetrics().heightPixels-row.getHeight(),y+(int)(ev.getRawY()-sy)));try{wm.updateViewLayout(row,params);}catch(Exception ignored){}return true;case MotionEvent.ACTION_UP:v.performClick();return true;default:return false;}}});
  wm.addView(row,params);bubble=row;
 }
 private void removeBubble(){if(bubble!=null){try{wm.removeView(bubble);}catch(Exception ignored){}bubble=null;}}
 @Override public void onDestroy(){handler.removeCallbacks(tick);removeBubble();stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}
}
