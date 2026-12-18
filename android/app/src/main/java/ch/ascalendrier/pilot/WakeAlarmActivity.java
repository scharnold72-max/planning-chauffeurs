package ch.ascalendrier.pilot;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.*;
import android.view.*;
import android.widget.*;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Dedicated alarm surface: no calendar, account or lock-screen unlock required. */
public class WakeAlarmActivity extends Activity {
 private final Handler handler=new Handler(Looper.getMainLooper());
 private TextView clock;
 private final Runnable refresh=new Runnable(){public void run(){
  if(!WakeAlarmService.ringing){finishAndRemoveTask();return;}
  if(clock!=null)clock.setText(format(System.currentTimeMillis(),"HH:mm"));
  handler.postDelayed(this,500);
 }};
 private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
 private String format(long value,String pattern){return new SimpleDateFormat(pattern,Locale.FRANCE).format(new Date(value));}
 private TextView label(String text,int size,int color,boolean bold){
  TextView v=new TextView(this);v.setText(text);v.setTextSize(size);v.setTextColor(color);v.setGravity(Gravity.CENTER);
  if(bold)v.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return v;
 }
 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  if(!WakeAlarmService.ringing){finishAndRemoveTask();return;}
  if(Build.VERSION.SDK_INT>=27){setShowWhenLocked(true);setTurnScreenOn(true);}
  else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED|WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
  getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  getWindow().setStatusBarColor(0xff172638);getWindow().setNavigationBarColor(0xff172638);
  getWindow().getDecorView().setSystemUiVisibility(0);
  LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setGravity(Gravity.CENTER_HORIZONTAL);
  root.setBackgroundColor(0xff172638);root.setPadding(dp(24),dp(22),dp(24),dp(24));
  root.setOnApplyWindowInsetsListener((v,insets)->{v.setPadding(dp(24)+insets.getSystemWindowInsetLeft(),dp(22)+insets.getSystemWindowInsetTop(),dp(24)+insets.getSystemWindowInsetRight(),dp(24)+insets.getSystemWindowInsetBottom());return insets;});
  root.addView(new View(this),new LinearLayout.LayoutParams(1,0,1));
  root.addView(label("AS Calendrier",21,0xffbacee4,true));
  root.addView(label(WakeAlarmService.test?"Test du réveil":"Réveil",28,Color.WHITE,true));
  clock=label(format(System.currentTimeMillis(),"HH:mm"),72,Color.WHITE,true);root.addView(clock);
  root.addView(label(format(System.currentTimeMillis(),"EEEE d MMMM"),16,0xffbacee4,false));
  if(WakeAlarmService.serviceTime>0)root.addView(label("Début du service · "+format(WakeAlarmService.serviceTime,"HH:mm"),18,0xffbacee4,false));
  root.addView(new View(this),new LinearLayout.LayoutParams(1,0,1));
  Button stop=new Button(this);stop.setText("Arrêter");stop.setAllCaps(false);stop.setTextSize(24);stop.setTextColor(0xff172638);stop.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
  GradientDrawable bg=new GradientDrawable();bg.setColor(0xffd9f5e8);bg.setCornerRadius(dp(25));stop.setBackground(bg);
  stop.setOnClickListener(v->{stopService(new Intent(this,WakeAlarmService.class));finishAndRemoveTask();});
  root.addView(stop,new LinearLayout.LayoutParams(-1,dp(68)));
  setContentView(root);root.requestApplyInsets();handler.post(refresh);
 }
 @Override protected void onDestroy(){handler.removeCallbacks(refresh);super.onDestroy();}
}
