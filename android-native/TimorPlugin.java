package io.github.timorlauncher.app;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.media.projection.MediaProjectionManager;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.annotation.ActivityCallback;
import android.content.Intent;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.WindowManager;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.PermissionState;
import java.io.BufferedInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import io.github.timorlauncher.app.vpnqa.AndroidVpnLockedBoundary;

@CapacitorPlugin(name = "Timor", permissions = {
    @Permission(alias = "mic", strings = {Manifest.permission.RECORD_AUDIO}),
    @Permission(alias = "camera", strings = {Manifest.permission.CAMERA}),
    @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})
})
public class TimorPlugin extends Plugin {
    private ServerSocket server;
    private final Handler main = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock proximity;
    private AudioManager audio;
    private AudioDeviceCallback deviceCallback;
    private Object communicationListener;
    private volatile boolean wantsSpeaker = true;
    private final AndroidVpnLockedBoundary vpnAccountBoundary = new AndroidVpnLockedBoundary();

    /** Read-only availability, not renderer identity or OS permission. No credentials accepted. */
    @PluginMethod
    public void vpnAccountStatus(PluginCall call) {
        if (call.getData() == null || call.getData().length() != 0) { call.reject("VPN недоступен."); return; }
        JSObject result = new JSObject();
        result.put("available", vpnAccountBoundary.available());
        result.put("nativeReceiptAuthority", vpnAccountBoundary.receiptAuthorityPresent());
        call.resolve(result);
    }

    /** The only mutation is invalidation; no WebView message can open VPN access. */
    @PluginMethod
    public void cancelVpnAccountAccess(PluginCall call) {
        if (call.getData() == null || call.getData().length() != 0) { call.reject("VPN недоступен."); return; }
        JSObject result = new JSObject();
        result.put("closed", vpnAccountBoundary.cancelBeforeAccountTransition());
        result.put("available", false);
        call.resolve(result);
    }


    @PluginMethod
    public void getLauncherIcon(PluginCall call) {
        JSObject result = new JSObject();
        result.put("id", LauncherIcons.current(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void setLauncherIcon(PluginCall call) {
        try {
            String selected = LauncherIcons.select(getContext(), call.getString("id", ""));
            JSObject result = new JSObject();
            result.put("id", selected);
            call.resolve(result);
        } catch (RuntimeException error) {
            call.reject("Не удалось изменить значок приложения. Попробуйте ещё раз в настройках.");
        }
    }

    /** Демонстрация экрана: системное окно разрешения, затем служба шлёт кадры событиями screenFrame. */
    @PluginMethod
    public void startScreen(PluginCall call) {
        MediaProjectionManager mpm =
            (MediaProjectionManager) getContext().getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        startActivityForResult(call, mpm.createScreenCaptureIntent(), "screenResult");
    }

    @ActivityCallback
    private void screenResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("Демонстрация экрана отменена.");
            return;
        }
        ScreenService.resultCode = result.getResultCode();
        ScreenService.resultData = result.getData();
        ScreenService.listener = new ScreenService.Listener() {
            @Override
            public void onFrame(String jpegBase64, int width, int height) {
                JSObject o = new JSObject();
                o.put("data", jpegBase64);
                o.put("w", width);
                o.put("h", height);
                notifyListeners("screenFrame", o);
            }

            @Override
            public void onStop() {
                notifyListeners("screenStopped", new JSObject());
            }
        };
        ContextCompat.startForegroundService(getContext(), new Intent(getContext(), ScreenService.class));
        call.resolve();
    }

    @PluginMethod
    public void stopScreen(PluginCall call) {
        ScreenService.stop();
        call.resolve();
    }

    /** Запоминает вход для фоновой службы; пустой uid означает выход из аккаунта. */
    @PluginMethod
    public void setSession(PluginCall call) {
        String uid = call.getString("uid", "");
        CallService.prefs(getContext()).edit()
            .putString("uid", uid)
            .putString("refreshToken", call.getString("refreshToken", ""))
            .putString("apiKey", call.getString("apiKey", ""))
            .putString("dbUrl", call.getString("dbUrl", ""))
            .apply();
        if (uid.isEmpty()) {
            CallService.inCall = false;
            wantsSpeaker = true;
            main.post(() -> {
                stopWatchingAudioRoute();
                releaseProximity();
                keepScreenOn(false);
                route(false, true);
                updateLockScreen();
            });
            getContext().stopService(new Intent(getContext(), CallService.class));
        }
        else CallService.start(getContext());
        call.resolve();
    }

    @PluginMethod
    public void setInCall(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        CallService.inCall = on;
        main.post(() -> {
            keepScreenOn(on);
            if (on) {
                watchAudioRoute();
                updateProximity();
            } else {
                wantsSpeaker = true;
                stopWatchingAudioRoute();
                releaseProximity();
                route(false, true);
            }
            updateLockScreen();
        });
        if (!CallService.prefs(getContext()).getString("uid", "").isEmpty()) CallService.start(getContext());
        call.resolve();
    }

    /** Держим экран активным во время разговора. Системный proximity wakelock гасит его у уха. */
    private void keepScreenOn(boolean on) {
        if (getActivity() == null) return;
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
    }

    /** Кнопка «Динамик» на экране звонка: громкая связь или разговорный динамик у уха. */
    @PluginMethod
    public void setSpeaker(PluginCall call) {
        boolean speaker = Boolean.TRUE.equals(call.getBoolean("on", true));
        main.post(() -> {
            wantsSpeaker = speaker;
            if (speaker) releaseProximity();
            route(speaker, false);
            updateProximity();
        });
        call.resolve();
    }

    /**
     * Для разговорного динамика используем системный датчик приближения: экран действительно
     * гаснет и не воспринимает случайные касания. Никаких чёрных оверлеев или смены яркости.
     * На устройствах без датчика экран работает как раньше.
     */
    private void updateProximity() {
        try {
            if (!CallService.inCall || wantsSpeaker || !usingEarpiece()) {
                releaseProximity();
                return;
            }
            PowerManager pm = getContext().getSystemService(PowerManager.class);
            if (pm == null || !pm.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) return;
            if (proximity == null) {
                proximity = pm.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "Timor:CallProximity");
                proximity.setReferenceCounted(false);
            }
            if (!proximity.isHeld()) proximity.acquire();
        } catch (RuntimeException ignored) {
            // Например, ОС не поддерживает proximity wakelock. Разговор при этом продолжается.
            releaseProximity();
        }
    }

    private void releaseProximity() {
        try {
            if (proximity != null && proximity.isHeld()) {
                // При завершении звонка или включении громкой связи экран должен включиться сразу.
                proximity.release();
            }
        } catch (RuntimeException ignored) {
            // Не мешаем завершить сам звонок при системной ошибке.
        }
    }

    private boolean usingEarpiece() {
        AudioManager am = getContext().getSystemService(AudioManager.class);
        if (am == null) return false;
        if (Build.VERSION.SDK_INT >= 31) {
            AudioDeviceInfo device = am.getCommunicationDevice();
            return device != null && device.getType() == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE;
        }
        // На старом Android прямого запроса communication device нет. Не гасим экран,
        // если аудио на спикере/гарнитуре, а при наличии разговорного динамика используем датчик.
        if (am.isSpeakerphoneOn() || am.isBluetoothScoOn() || am.isWiredHeadsetOn()) return false;
        boolean earpiece = false;
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            switch (d.getType()) {
                case AudioDeviceInfo.TYPE_BUILTIN_EARPIECE: earpiece = true; break;
                case AudioDeviceInfo.TYPE_WIRED_HEADSET:
                case AudioDeviceInfo.TYPE_WIRED_HEADPHONES:
                case AudioDeviceInfo.TYPE_USB_HEADSET:
                case AudioDeviceInfo.TYPE_USB_DEVICE:
                case AudioDeviceInfo.TYPE_BLUETOOTH_SCO: return false;
            }
        }
        return earpiece;
    }

    private void watchAudioRoute() {
        if (audio != null) return;
        audio = getContext().getSystemService(AudioManager.class);
        if (audio == null) return;
        // При подключении гарнитуры/смене аудиомаршрута не оставляем датчик включённым.
        deviceCallback = new AudioDeviceCallback() {
            @Override public void onAudioDevicesAdded(AudioDeviceInfo[] devices) { updateProximity(); }
            @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] devices) { updateProximity(); }
        };
        try {
            audio.registerAudioDeviceCallback(deviceCallback, main);
            if (Build.VERSION.SDK_INT >= 31) {
                communicationListener = Api31.watch(audio, main, this::updateProximity);
            }
        } catch (RuntimeException ignored) {
            // На нестандартных прошивках останется проверка маршрута при переключении вручную.
            stopWatchingAudioRoute();
        }
    }

    private void stopWatchingAudioRoute() {
        if (audio == null) return;
        try {
            if (deviceCallback != null) audio.unregisterAudioDeviceCallback(deviceCallback);
        } catch (RuntimeException ignored) {}
        try {
            if (Build.VERSION.SDK_INT >= 31 && communicationListener != null) {
                Api31.unwatch(audio, communicationListener);
            }
        } catch (RuntimeException ignored) {
            // ОС могла уже удалить слушатель при закрытии Activity.
        }
        deviceCallback = null;
        communicationListener = null;
        audio = null;
    }

    @androidx.annotation.RequiresApi(31)
    private static class Api31 {
        static Object watch(AudioManager am, Handler handler, Runnable changed) {
            AudioManager.OnCommunicationDeviceChangedListener listener = d -> changed.run();
            am.addOnCommunicationDeviceChangedListener(handler::post, listener);
            return listener;
        }

        static void unwatch(AudioManager am, Object listener) {
            am.removeOnCommunicationDeviceChangedListener((AudioManager.OnCommunicationDeviceChangedListener) listener);
        }
    }

    private void updateLockScreen() {
        Activity activity = getActivity();
        if (activity instanceof MainActivity) ((MainActivity) activity).updateCallLockScreen();
    }

    @PluginMethod
    public void setCallUiVisible(PluginCall call) {
        boolean incoming = Boolean.TRUE.equals(call.getBoolean("incoming", false));
        boolean shown = Boolean.TRUE.equals(call.getBoolean("shown", false));
        main.post(() -> {
            Activity activity = getActivity();
            if (activity instanceof MainActivity) {
                ((MainActivity) activity).setCallUiVisible(incoming, shown);
            }
        });
        call.resolve();
    }

    /** Status only: opening settings or the app never starts recording or requests permission. */
    @PluginMethod
    public void permissionOverview(PluginCall call) {
        NotificationManager nm = getContext().getSystemService(NotificationManager.class);
        NotificationChannel calls = nm == null ? null : nm.getNotificationChannel("calls");
        JSObject result = new JSObject();
        result.put("mic", getPermissionState("mic") == PermissionState.GRANTED);
        result.put("camera", getPermissionState("camera") == PermissionState.GRANTED);
        result.put("notifications", nm != null && nm.areNotificationsEnabled());
        result.put("fullscreen", nm != null && nm.areNotificationsEnabled()
            && (calls == null || calls.getImportance() >= NotificationManager.IMPORTANCE_HIGH)
            && (Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent()));
        result.put("fullscreenRequired", Build.VERSION.SDK_INT >= 34
            || (calls != null && calls.getImportance() < NotificationManager.IMPORTANCE_HIGH));
        call.resolve(result);
    }

    /** User taps a particular permission; no blanket requests. */
    @PluginMethod
    public void requestFeaturePermission(PluginCall call) {
        String feature = call.getString("feature", "");
        if (!feature.equals("mic") && !feature.equals("camera") && !feature.equals("notifications")) {
            call.reject("Неизвестное разрешение."); return;
        }
        if (feature.equals("notifications") && Build.VERSION.SDK_INT < 33) {
            openFeatureSettings(call, feature); return;
        }
        PermissionState state = getPermissionState(feature);
        if (state == PermissionState.GRANTED && !feature.equals("notifications")) {
            permissionOverview(call); return;
        }
        if (state == PermissionState.DENIED || state == PermissionState.GRANTED) {
            openFeatureSettings(call, feature); return;
        }
        requestPermissionForAlias(feature, call, "featurePermissionResult");
    }

    @PermissionCallback
    private void featurePermissionResult(PluginCall call) {
        if (call != null) permissionOverview(call);
    }

    private void openFeatureSettings(PluginCall call, String feature) {
        Intent settings = feature.equals("notifications")
            ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName())
            : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
        try {
            getActivity().startActivity(settings);
            permissionOverview(call);
        } catch (Exception e) {
            call.reject("Откройте настройки приложения вручную.");
        }
    }

    /** Android 14+ даёт пользователю отдельное управление полноэкранными входящими. */
    @PluginMethod
    public void canUseIncomingCallFullscreen(PluginCall call) {
        NotificationManager nm = getContext().getSystemService(NotificationManager.class);
        NotificationChannel calls = nm == null ? null : nm.getNotificationChannel("calls");
        boolean allowed = nm != null && nm.areNotificationsEnabled()
            && (calls == null || calls.getImportance() >= NotificationManager.IMPORTANCE_HIGH)
            && (Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent());
        JSObject result = new JSObject();
        result.put("allowed", allowed);
        call.resolve(result);
    }

    @PluginMethod
    public void showIncomingCallPermissionSettings(PluginCall call) {
        NotificationManager nm = getContext().getSystemService(NotificationManager.class);
        NotificationChannel calls = nm == null ? null : nm.getNotificationChannel("calls");
        Intent settings;
        if (nm == null || !nm.areNotificationsEnabled()) {
            settings = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        } else if (calls != null && calls.getImportance() < NotificationManager.IMPORTANCE_HIGH) {
            settings = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName())
                .putExtra(Settings.EXTRA_CHANNEL_ID, "calls");
        } else if (Build.VERSION.SDK_INT >= 34) {
            settings = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                Uri.parse("package:" + getContext().getPackageName()));
        } else {
            settings = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        }
        try {
            Activity activity = getActivity();
            if (activity == null) throw new IllegalStateException();
            activity.startActivity(settings);
            call.resolve();
        } catch (Exception e) {
            call.reject("Откройте настройки уведомлений приложения вручную.");
        }
    }

    @Override
    protected void handleOnDestroy() {
        vpnAccountBoundary.destroy();
        main.removeCallbacksAndMessages(null);
        stopWatchingAudioRoute();
        releaseProximity();
        // WebView/его WebRTC-сессии больше нет, поэтому фоновая служба снова ждёт вызовы.
        if (CallService.inCall) {
            CallService.webCallDestroyed();
            route(false, true);
        }
        super.handleOnDestroy();
    }

    /** reset = после звонка вернуть выбор звука системе. */
    private void route(boolean speaker, boolean reset) {
        try {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            if (Build.VERSION.SDK_INT >= 31) {
                if (reset) {
                    am.clearCommunicationDevice();
                    return;
                }
                int want = speaker ? AudioDeviceInfo.TYPE_BUILTIN_SPEAKER : AudioDeviceInfo.TYPE_BUILTIN_EARPIECE;
                for (AudioDeviceInfo d : am.getAvailableCommunicationDevices()) {
                    if (d.getType() == want) {
                        am.setCommunicationDevice(d);
                        return;
                    }
                }
            } else {
                am.setSpeakerphoneOn(!reset && speaker);
            }
        } catch (Exception ignored) {
            // звук просто останется там, куда его направила система
        }
    }

    /** Удаляет скачанный установщик обновления, остальное не трогает. */
    @PluginMethod
    public void cleanup(PluginCall call) {
        File apk = new File(getContext().getCacheDir(), "update.apk");
        long size = apk.length();
        JSObject result = new JSObject();
        result.put("freed", apk.delete() ? size : 0);
        call.resolve(result);
    }

    /** Скачивает APK обновления и открывает системное окно установки. */
    @PluginMethod
    public void install(PluginCall call) {
        String url = call.getString("url", "");
        // New package accepts only the new release channel; old packages remain on legacy.
        if (!url.startsWith("https://github.com/") || (isNextPackage() &&
            !url.matches("https://github\\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/releases/download/android-next-v(\\d+\\.\\d+\\.\\d+)/TimorLauncher-AndroidNext-\\1\\.apk"))) {
            call.reject("Недопустимый адрес обновления.");
            return;
        }
        if (!getContext().getPackageManager().canRequestPackageInstalls()) {
            getContext().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName()))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.reject("Разрешите установку из этого приложения и нажмите на обновление ещё раз.");
            return;
        }
        new Thread(() -> {
            File apk = new File(getContext().getCacheDir(), "update.apk");
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(15000);
                c.setReadTimeout(30000);
                if (c.getResponseCode() != 200) throw new Exception();
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(apk)) {
                    byte[] buffer = new byte[65536];
                    for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
                }
                verifyUpdateIdentity(apk);
                Uri uri = FileProvider.getUriForFile(
                    getContext(), getContext().getPackageName() + ".fileprovider", apk);
                getContext().startActivity(new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK));
                call.resolve();
            } catch (SecurityException e) {
                apk.delete();
                call.reject("Обновление не подходит этой версии приложения: неверный пакет, подпись или номер версии.");
            } catch (Exception e) {
                apk.delete();
                call.reject("Не удалось скачать обновление. Проверьте интернет.");
            }
        }).start();
    }

    private boolean isNextPackage() {
        return "io.github.timorlauncher.app.next".equals(getContext().getPackageName());
    }

    private static long versionCode(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    private static Signature[] signers(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= 28) {
            return info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners();
        }
        return info.signatures;
    }

    /** Installer also verifies signatures; this prevents opening a wrong/co-installed package. */
    private void verifyUpdateIdentity(File apk) throws Exception {
        PackageManager pm = getContext().getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo downloaded = pm.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        PackageInfo installed = pm.getPackageInfo(getContext().getPackageName(), flags);
        if (downloaded == null || !installed.packageName.equals(downloaded.packageName)
            || versionCode(downloaded) <= versionCode(installed)) throw new SecurityException();
        // Next has a dedicated pinned single signing identity. Legacy still supports a
        // deliberate Android rotation if it is ever configured in its separate channel.
        if (isNextPackage()) {
            Signature[] old = signers(installed), incoming = signers(downloaded);
            if (old == null || incoming == null || old.length != 1 || incoming.length != 1
                || !old[0].equals(incoming[0])) throw new SecurityException();
        }
    }

    /** Opens the official account settings page; no tokens or account records leave the app. */
    @PluginMethod
    public void openAccountsWebsite(PluginCall call) {
        try {
            getContext().startActivity(new Intent(Intent.ACTION_VIEW,
                Uri.parse("https://timurcall.web.app/?settings=accounts"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (Exception e) {
            call.reject("Не удалось открыть браузер.");
        }
    }

    /**
     * Вход через Google той же страницей, что и на компьютере: она открывается в браузере
     * и присылает токены формой на локальный адрес телефона.
     */
    @PluginMethod
    public void google(PluginCall call) {
        String page = call.getString("url", "");
        new Thread(() -> {
            try {
                if (server != null) server.close();
                byte[] random = new byte[24];
                new SecureRandom().nextBytes(random);
                StringBuilder state = new StringBuilder();
                for (byte b : random) state.append(String.format("%02x", b));
                try (ServerSocket s = new ServerSocket(0, 5, InetAddress.getByName("127.0.0.1"))) {
                    server = s;
                    s.setSoTimeout(180000);
                    getContext().startActivity(new Intent(Intent.ACTION_VIEW,
                        Uri.parse(page + "?port=" + s.getLocalPort() + "&state=" + state))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                    while (true) {
                        try (Socket socket = s.accept()) {
                            JSObject tokens = read(socket, state.toString(), getContext().getPackageName(), isNextPackage() ? "timorlauncher-next" : "timorlauncher");
                            if (tokens != null) {
                                call.resolve(tokens);
                                return;
                            }
                        }
                    }
                }
            } catch (Exception e) {
                call.reject("Вход через Google не завершён. Попробуйте ещё раз.");
            }
        }).start();
    }

    private static String line(InputStream in) throws Exception {
        StringBuilder b = new StringBuilder();
        for (int c; (c = in.read()) != -1 && c != '\n' && b.length() < 8192; ) {
            if (c != '\r') b.append((char) c);
        }
        return b.toString();
    }

    private static JSObject read(Socket socket, String state, String packageId, String scheme) throws Exception {
        socket.setSoTimeout(10000);
        InputStream in = new BufferedInputStream(socket.getInputStream());
        boolean post = line(in).startsWith("POST / ");
        int length = 0;
        for (String h; !(h = line(in)).isEmpty(); ) {
            if (h.toLowerCase().startsWith("content-length:")) length = Integer.parseInt(h.substring(15).trim());
        }
        JSObject tokens = new JSObject();
        boolean stateOk = false;
        if (post && length > 0 && length <= 65536) {
            byte[] body = new byte[length];
            for (int n = 0, r; n < length && (r = in.read(body, n, length - n)) > 0; ) n += r;
            for (String pair : new String(body, StandardCharsets.UTF_8).split("&")) {
                String[] kv = pair.split("=", 2);
                if (kv.length < 2) continue;
                String value = URLDecoder.decode(kv[1], "UTF-8");
                if (kv[0].equals("state")) stateOk = value.equals(state);
                else if (!value.isEmpty()) tokens.put(kv[0], value);
            }
        }
        boolean ok = stateOk && tokens.has("idToken");
        String html = "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
            + "<body style='font:20px sans-serif;text-align:center;padding:48px'>"
            + (ok ? "<p>Готово</p><a href='intent://open#Intent;scheme=" + scheme + ";package=" + packageId + ";end'>Вернуться в приложение</a>"
                  : "<p>Не удалось войти</p>");
        byte[] out = html.getBytes(StandardCharsets.UTF_8);
        OutputStream o = socket.getOutputStream();
        o.write(("HTTP/1.1 " + (ok ? "200 OK" : "400 Bad Request")
            + "\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: " + out.length
            + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        o.write(out);
        o.flush();
        return ok ? tokens : null;
    }
}
