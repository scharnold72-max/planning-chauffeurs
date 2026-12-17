package ch.ascalendrier.pilot;
import android.content.*;
public class RestoreReceiver extends BroadcastReceiver {
 @Override public void onReceive(Context c,Intent i){ReminderReceiver.restore(c);}
}
