package ch.ascalendrier.pilot;
import android.app.*;
import android.content.*;
import android.media.*;
import android.os.*;

public class WakeAlarmService extends Service {
 private MediaPlayer player;
 private final Handler handler=new Handler(Looper.getMainLooper());
 private final Runnable timeout=()->stopSelf();
 static final int ID=908234;
 static final String CHANNEL="wake_fullscreen_v21";
 static volatile boolean ringing=false;
 static volatile long alarmTime=0;
 static volatile long serviceTime=0;
 static volatile boolean test=false;
 @Override public IBinder onBind(Intent i){return null;}

 static boolean fullScreenAllowed(Context c){
  NotificationManager n=c.getSystemService(NotificationManager.class);
  return Build.VERSION.SDK_INT<34||n.canUseFullScreenIntent();
 }
 static void channel(Context c){
  NotificationManager n=c.getSystemService(NotificationManager.class);
  NotificationChannel ch=new NotificationChannel(CHANNEL,"Réveil · écran verrouillé",NotificationManager.IMPORTANCE_HIGH);
  // MediaPlayer controls the actual ringtone; no double notification sound.
  ch.setSound(null,null);ch.enableVibration(false);ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
  n.createNotificationChannel(ch);
 }
 @Override public int onStartCommand(Intent i,int flags,int startId){
  if(i!=null&&"STOP".equals(i.getAction())){stopSelf();return START_NOT_STICKY;}
  if(ringing)return START_NOT_STICKY;
  alarmTime=i==null?System.currentTimeMillis():i.getLongExtra("at",System.currentTimeMillis());
  serviceTime=i==null?0:i.getLongExtra("serviceAt",0);
  test=i!=null&&i.getBooleanExtra("test",false);
  channel(this);
  PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,WakeAlarmService.class).setAction("STOP"),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  Intent screen=new Intent(this,WakeAlarmActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
  PendingIntent open=PendingIntent.getActivity(this,21,screen,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  Notification note=new Notification.Builder(this,CHANNEL)
   .setSmallIcon(R.drawable.ic_as_notification)
   .setContentTitle(test?"Test du réveil · AS Calendrier":"Réveil AS Calendrier")
   .setContentText("Arrêter la sonnerie")
   .setCategory(Notification.CATEGORY_ALARM)
   .setVisibility(Notification.VISIBILITY_PUBLIC)
   .setOngoing(true).setAutoCancel(false).setOnlyAlertOnce(true)
   .setContentIntent(open).setFullScreenIntent(open,true)
   .addAction(new Notification.Action.Builder(null,"Arrêter",stop).build())
   .build();
  ringing=true;
  startForeground(ID,note);
  try{
   player=new MediaPlayer();
   player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
   player.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK);
   android.net.Uri u=RingtoneManager.getActualDefaultRingtoneUri(this,RingtoneManager.TYPE_ALARM);
   if(u==null)u=RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
   if(u==null)u=RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
   player.setDataSource(this,u);player.setLooping(true);player.prepare();player.start();
  }catch(Exception ex){if(player!=null){player.release();player=null;} // retain the screen so a failed ringtone is visible
  }
  handler.removeCallbacks(timeout);handler.postDelayed(timeout,20*60*1000L);
  return START_NOT_STICKY;
 }
 @Override public void onDestroy(){
  ringing=false;
  handler.removeCallbacks(timeout);
  if(player!=null){try{player.stop();}catch(Exception ignored){}player.release();player=null;}
  stopForeground(STOP_FOREGROUND_REMOVE);
  super.onDestroy();
 }
}
