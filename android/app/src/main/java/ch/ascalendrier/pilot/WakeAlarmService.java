package ch.ascalendrier.pilot;
import android.app.*;
import android.content.*;
import android.media.*;
import android.os.*;
public class WakeAlarmService extends Service {
 private MediaPlayer player;
 private Handler handler=new Handler(Looper.getMainLooper());
 private final Runnable timeout=()->stopSelf();
 private static final int ID=908234;
 @Override public IBinder onBind(Intent i){return null;}
 @Override public int onStartCommand(Intent i,int flags,int startId){
 if(i!=null&&"STOP".equals(i.getAction())){stopSelf();return START_NOT_STICKY;}
 NotificationManager n=getSystemService(NotificationManager.class);
 NotificationChannel ch=new NotificationChannel("wake_active","Réveil en cours",NotificationManager.IMPORTANCE_HIGH);
 ch.setSound(null,null);ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);n.createNotificationChannel(ch);
 PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,WakeAlarmService.class).setAction("STOP"),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
 Notification note=new Notification.Builder(this,"wake_active").setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setContentTitle("Réveil AS Calendrier").setContentText("Appuyez sur Arrêter").setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC).setOngoing(true).setContentIntent(ReminderReceiver.open(this)).addAction(new Notification.Action.Builder(null,"Arrêter",stop).build()).build();
 startForeground(ID,note);
 if(player==null){try{
 player=new MediaPlayer();player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
 player.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK);
 android.net.Uri u=RingtoneManager.getActualDefaultRingtoneUri(this,RingtoneManager.TYPE_ALARM);
 if(u==null)u=RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
 player.setDataSource(this,u);player.setLooping(true);player.prepare();player.start();
 }catch(Exception ex){stopSelf();return START_NOT_STICKY;}}
 handler.removeCallbacks(timeout);handler.postDelayed(timeout,20*60*1000L);return START_NOT_STICKY;
 }
 @Override public void onDestroy(){handler.removeCallbacks(timeout);if(player!=null){try{player.stop();}catch(Exception ignored){}player.release();player=null;}stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}
}
