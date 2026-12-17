package ch.ascalendrier.pilot;
import android.content.*;
import android.os.*;
import android.speech.tts.*;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import java.util.Locale;
import org.json.*;
public final class VoiceAnnouncement {
 static String fullPlace(String code){
  String s=code.trim();
  switch(s.toUpperCase(Locale.ROOT)){
   case "BO":return "Dépôt de la Borde";
   case "DP":return "Dépôt de Perrelet";
   case "SFN":return "Saint-François Nord";
   case "SFS":return "Saint-François Sud";
   case "SFP":return "Saint-François Poste";
   default:return s;
  }
 }
 static String place(String code){
  String s=fullPlace(code);
  if(s.matches("[A-Z0-9]{2,6}"))return String.join(" ",s.split(""));
  return s;
 }
 static void chime(){
  try{
   final int rate=16000, note=3200, gap=960; double[] hz={784,587.33,784};short[] pcm=new short[3*note+2*gap];
   for(int k=0;k<hz.length;k++)for(int j=0;j<note;j++){double t=(double)j/rate, envelope=Math.min(1,j/160.0)*Math.exp(-5*t)*Math.min(1,(note-j)/320.0);double wave=Math.sin(2*Math.PI*hz[k]*t)+.23*Math.sin(4*Math.PI*hz[k]*t);pcm[k*(note+gap)+j]=(short)(6500*envelope*wave);}
   AudioTrack a=new AudioTrack.Builder().setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()).setAudioFormat(new AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build()).setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(pcm.length*2).build();
   if(a.write(pcm,0,pcm.length)!=pcm.length){a.release();return;}a.play();new Handler(Looper.getMainLooper()).postDelayed(()->{try{a.stop();}catch(Exception ignored){}a.release();},900);
  }catch(Exception ignored){}
 }
 static void speak(Context c,JSONObject x,BroadcastReceiver.PendingResult pending){speak(c,x,pending,null);}
 static void test(Context c){
  JSONObject x=new JSONObject();
  try{x.put("end",System.currentTimeMillis()+15*60000L);x.put("kind","work");x.put("place","Saint-François Sud");}catch(JSONException ignored){}
  speak(c,x,null,message->android.widget.Toast.makeText(c,message,android.widget.Toast.LENGTH_LONG).show());
 }
 private static void speak(Context c,JSONObject x,BroadcastReceiver.PendingResult pending,java.util.function.Consumer<String> feedback){
  Handler h=new Handler(Looper.getMainLooper());
  h.post(()->{
   final TextToSpeech[] engine=new TextToSpeech[1];final boolean[] finished={false};final String[] result={"Voix indisponible ou délai dépassé"};
   Runnable done=()->{if(finished[0])return;finished[0]=true;if(engine[0]!=null){engine[0].stop();engine[0].shutdown();}if(pending!=null)pending.finish();if(feedback!=null)feedback.accept(result[0]);};
   h.postDelayed(done,8500);
   try{
    engine[0]=new TextToSpeech(c.getApplicationContext(),status->h.post(()->{
     if(finished[0])return;TextToSpeech t=engine[0];
     if(status!=TextToSpeech.SUCCESS||t==null){done.run();return;}
     if(t.setLanguage(Locale.FRANCE)<0){result[0]="Voix française manquante : installez les données vocales Android.";done.run();return;}
     for(Voice voice:t.getVoices()==null?java.util.Collections.<Voice>emptySet():t.getVoices()){
      if(Locale.FRANCE.getLanguage().equals(voice.getLocale().getLanguage())&&!voice.isNetworkConnectionRequired()){t.setVoice(voice);break;}
     }
     t.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
     t.setOnUtteranceProgressListener(new UtteranceProgressListener(){
      public void onStart(String id){}
      public void onDone(String id){h.post(()->{result[0]="Test vocal terminé";done.run();});}
      public void onError(String id){h.post(()->{result[0]="Erreur de synthèse vocale Android";done.run();});}
     });
     long left=x.optLong("end")-System.currentTimeMillis();if(left<=0){done.run();return;}
     long min=(left+59999)/60000;String kind=x.optString("kind"),where=place(x.optString("place"));
     String duration=min==60?"une heure":min==1?"une minute":min+" minutes";
     String msg="Il vous reste "+duration+(kind.equals("pause")?" avant la reprise du service":kind.equals("personal")?" avant votre rendez-vous":" avant votre prise de service");
     if(!where.isEmpty())msg+=where.startsWith("Dépôt ")? " au "+Character.toLowerCase(where.charAt(0))+where.substring(1):" à "+where;
     final String phrase=msg;chime();h.postDelayed(()->{if(!finished[0]&&t.speak(phrase,TextToSpeech.QUEUE_FLUSH,null,"as-reminder")==TextToSpeech.ERROR)done.run();},800);
    }));
   }catch(Exception e){done.run();}
  });
 }
}
