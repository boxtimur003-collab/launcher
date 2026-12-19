package io.github.timorlauncher.app;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    static volatile boolean visible = false;

    @Override
    public void onCreate(Bundle state) {
        registerPlugin(TimorPlugin.class);
        super.onCreate(state);
        overLockScreen(getIntent());
        liftAboveKeyboard();
        // кнопка и системный жест «назад» сначала закрывают открытый чат
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                getBridge().getWebView().evaluateJavascript(
                    "!window.dispatchEvent(new Event('timor-back',{cancelable:true}))",
                    handled -> { if (!"true".equals(handled)) moveTaskToBack(true); });
            }
        });
        requestPermissions(Build.VERSION.SDK_INT >= 33
            ? new String[] {Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS}
            : new String[] {Manifest.permission.RECORD_AUDIO}, 1);
        // без этого Android в спящем режиме отключает сеть, и звонок не дойдёт
        if (!getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName())
            && !CallService.prefs(this).getBoolean("askedBattery", false)) {
            CallService.prefs(this).edit().putBoolean("askedBattery", true).apply();
            startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                Uri.parse("package:" + getPackageName())));
        }
    }

    /**
     * Android 15+ рисует приложение под системными панелями, а Capacitor учитывает в отступах
     * только их, без клавиатуры: она закрывала поле ввода. Поднимаем страницу над клавиатурой,
     * как в Telegram. На старых версиях окно само уменьшается (adjustResize в манифесте).
     */
    private void liftAboveKeyboard() {
        if (Build.VERSION.SDK_INT < 35) return;
        View web = getBridge().getWebView();
        ViewCompat.setOnApplyWindowInsetsListener(web, (v, all) -> {
            Insets bars = all.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets keyboard = all.getInsets(WindowInsetsCompat.Type.ime());
            ViewGroup.MarginLayoutParams lp = (ViewGroup.MarginLayoutParams) v.getLayoutParams();
            lp.leftMargin = bars.left;
            lp.topMargin = bars.top;
            lp.rightMargin = bars.right;
            lp.bottomMargin = Math.max(bars.bottom, keyboard.bottom);
            v.setLayoutParams(lp);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(web);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        overLockScreen(intent);
    }

    /** Поверх блокировки экрана приложение открывается только по звонку. */
    private void overLockScreen(Intent intent) {
        if (Build.VERSION.SDK_INT >= 27) {
            boolean call = intent != null && intent.getBooleanExtra("call", false);
            setShowWhenLocked(call);
            setTurnScreenOn(call);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        visible = true;
        getSystemService(NotificationManager.class).cancel(CallService.RINGING);
    }

    @Override
    public void onPause() {
        visible = false;
        super.onPause();
    }
}
