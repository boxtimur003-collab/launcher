package io.github.timorlauncher.app;

import android.app.Activity;
import android.content.Context;
import android.media.projection.MediaProjectionManager;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.annotation.ActivityCallback;
import android.content.Intent;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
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
import java.io.BufferedInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;

@CapacitorPlugin(name = "Timor")
public class TimorPlugin extends Plugin {
    private ServerSocket server;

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
        if (uid.isEmpty()) getContext().stopService(new Intent(getContext(), CallService.class));
        else CallService.start(getContext());
        call.resolve();
    }

    @PluginMethod
    public void setInCall(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        CallService.inCall = on;
        keepScreenOn(on);
        if (!on) route(false, true);
        if (!CallService.prefs(getContext()).getString("uid", "").isEmpty()) CallService.start(getContext());
        call.resolve();
    }

    /** Пока идёт звонок, экран не гаснет (как в Telegram); после звонка возвращается обычный таймаут. */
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
        route(Boolean.TRUE.equals(call.getBoolean("on", true)), false);
        call.resolve();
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
        // обновления берём только из релизов на GitHub
        if (!url.startsWith("https://github.com/")) {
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
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(15000);
                c.setReadTimeout(30000);
                if (c.getResponseCode() != 200) throw new Exception();
                File apk = new File(getContext().getCacheDir(), "update.apk");
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(apk)) {
                    byte[] buffer = new byte[65536];
                    for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
                }
                Uri uri = FileProvider.getUriForFile(
                    getContext(), getContext().getPackageName() + ".fileprovider", apk);
                getContext().startActivity(new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK));
                call.resolve();
            } catch (Exception e) {
                call.reject("Не удалось скачать обновление. Проверьте интернет.");
            }
        }).start();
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
                            JSObject tokens = read(socket, state.toString());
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

    private static JSObject read(Socket socket, String state) throws Exception {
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
            + (ok ? "<p>Готово</p><a href='intent://open#Intent;scheme=timorlauncher;package=io.github.timorlauncher.app;end'>Вернуться в приложение</a>"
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
