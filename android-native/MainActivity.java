package io.github.timorlauncher.app;

import android.Manifest;
import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.graphics.Color;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import java.lang.ref.WeakReference;

public class MainActivity extends BridgeActivity {
    static volatile boolean visible = false;
    private static WeakReference<MainActivity> current = new WeakReference<>(null);
    private boolean openedForCall;
    private boolean incomingUi;
    private boolean ongoingUi;
    private TextView lockCover;
    private int webAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_AUTO;

    static void callStateChanged() {
        MainActivity activity = current.get();
        if (activity != null) activity.runOnUiThread(activity::updateCallLockScreen);
    }

    @Override
    public void onCreate(Bundle state) {
        registerPlugin(TimorPlugin.class);
        super.onCreate(state);
        current = new WeakReference<>(this);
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
        setIntent(intent);
        overLockScreen(intent);
    }

    /** Поверх блокировки открываемся только через собственное уведомление актуального звонка. */
    private void overLockScreen(Intent intent) {
        openedForCall = CallService.isCallIntent(intent);
        if (Build.VERSION.SDK_INT >= 27) {
            setTurnScreenOn(openedForCall);
        } else if (openedForCall) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        updateCallLockScreen();
    }

    void setCallUiVisible(boolean incoming, boolean shown) {
        if (incoming) incomingUi = shown;
        else ongoingUi = shown;
        updateCallLockScreen();
    }

    void updateCallLockScreen() {
        boolean call = openedForCall && (CallService.hasIncomingCall() || CallService.inCall);
        KeyguardManager keyguard = getSystemService(KeyguardManager.class);
        boolean locked = keyguard != null && keyguard.isKeyguardLocked();
        // Пока загружается WebView или свёрнут звонок, не показываем содержимое чатов
        // поверх блокировки. Открытый React-экран звонка снимет этот нейтральный экран.
        if (locked && (openedForCall || lockCover != null) && (!call || !(incomingUi || ongoingUi))) {
            showLockCover();
        } else {
            hideLockCover();
        }
        if (!call) openedForCall = false;
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(call);
            if (!call) setTurnScreenOn(false);
        } else if (call) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
    }

    private void showLockCover() {
        if (lockCover != null) return;
        lockCover = new TextView(this);
        lockCover.setBackgroundColor(Color.rgb(15, 23, 42));
        lockCover.setTextColor(Color.WHITE);
        lockCover.setTextSize(20);
        lockCover.setGravity(Gravity.CENTER);
        lockCover.setText("Timor Launcher\n\nЗвонок\nНажмите, чтобы разблокировать телефон");
        lockCover.setClickable(true);
        lockCover.setOnClickListener(v -> {
            // Скрытый экран чата доступен только после обычной разблокировки.
            if (Build.VERSION.SDK_INT >= 26) {
                KeyguardManager keyguard = getSystemService(KeyguardManager.class);
                if (keyguard != null) keyguard.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                    @Override public void onDismissSucceeded() { updateCallLockScreen(); }
                });
            }
        });
        View web = getBridge().getWebView();
        webAccessibility = web.getImportantForAccessibility();
        web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        getWindow().addContentView(lockCover, new ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void hideLockCover() {
        if (lockCover == null) return;
        if (lockCover.getParent() instanceof ViewGroup) {
            ((ViewGroup) lockCover.getParent()).removeView(lockCover);
        }
        getBridge().getWebView().setImportantForAccessibility(webAccessibility);
        lockCover = null;
    }

    @Override
    public void onResume() {
        super.onResume();
        visible = true;
        getSystemService(NotificationManager.class).cancel(CallService.RINGING);
        updateCallLockScreen();
        CallService.activityVisibilityChanged();
    }

    @Override
    public void onPause() {
        visible = false;
        super.onPause();
        CallService.activityVisibilityChanged();
    }

    @Override
    public void onDestroy() {
        if (current.get() == this) {
            current.clear();
            visible = false;
        }
        super.onDestroy();
    }
}
