package io.github.timorlauncher.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** После перезагрузки и обновления снова ждём звонки. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!CallService.prefs(context).getString("uid", "").isEmpty()) CallService.start(context);
    }
}
