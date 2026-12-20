package io.github.timorlauncher.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.IBinder;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;
import org.json.JSONObject;

/**
 * Слушает calls/{uid} в Realtime Database, пока приложение свёрнуто или закрыто, и показывает
 * входящий звонок. Своего сервера и push-сервиса не нужно. Во время разговора держит микрофон.
 */
public class CallService extends Service {
    static final int ONGOING = 1;
    static final int RINGING = 2;
    static volatile boolean inCall = false;

    private Thread worker;
    private volatile HttpURLConnection stream;
    private volatile int generation = 0;
    private String session = "";

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("timor", Context.MODE_PRIVATE);
    }

    static void start(Context c) {
        c.startForegroundService(new Intent(c, CallService.class));
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(
            new NotificationChannel("service", "Работа в фоне", NotificationManager.IMPORTANCE_MIN));
        NotificationChannel calls =
            new NotificationChannel("calls", "Звонки", NotificationManager.IMPORTANCE_HIGH);
        calls.setSound(
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
            new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
        calls.enableVibration(true);
        nm.createNotificationChannel(calls);

        Notification n = new Notification.Builder(this, "service")
            .setSmallIcon(android.R.drawable.sym_action_call)
            .setContentTitle(inCall ? "Идёт разговор" : "Тимор лаунчер ждёт звонки")
            .setContentIntent(open(false))
            .build();
        int type = Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0;
        if (inCall && Build.VERSION.SDK_INT >= 30
            && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
        }
        if (Build.VERSION.SDK_INT >= 29) startForeground(ONGOING, n, type);
        else startForeground(ONGOING, n);

        SharedPreferences p = prefs(this);
        String now = p.getString("uid", "") + "|" + p.getString("refreshToken", "");
        if (!now.equals(session)) {
            session = now;
            restart();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        session = "";
        generation++;
        disconnect();
        super.onDestroy();
    }

    private PendingIntent open(boolean call) {
        Intent i = new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("call", call);
        return PendingIntent.getActivity(
            this, call ? 1 : 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private void disconnect() {
        HttpURLConnection c = stream;
        if (c != null) new Thread(c::disconnect).start();
        if (worker != null) worker.interrupt();
    }

    private void restart() {
        final int mine = ++generation;
        disconnect();
        worker = new Thread(() -> {
            long wait = 2000;
            while (mine == generation) {
                try {
                    listen(mine);
                    wait = 2000;
                } catch (Exception e) {
                    wait = Math.min(wait * 2, 60000);
                }
                try {
                    Thread.sleep(wait);
                } catch (InterruptedException e) {
                    return;
                }
            }
        });
        worker.start();
    }

    /** Одно подключение: свежий токен и поток событий. Токен живёт час, потом сервер рвёт поток. */
    private void listen(int mine) throws Exception {
        SharedPreferences p = prefs(this);
        String uid = p.getString("uid", "");
        String refresh = p.getString("refreshToken", "");
        if (uid.isEmpty() || refresh.isEmpty()) return;

        HttpURLConnection t = (HttpURLConnection) new URL(
            "https://securetoken.googleapis.com/v1/token?key=" + p.getString("apiKey", "")).openConnection();
        t.setDoOutput(true);
        t.setConnectTimeout(20000);
        t.setReadTimeout(20000);
        try (OutputStream o = t.getOutputStream()) {
            o.write(("grant_type=refresh_token&refresh_token=" + URLEncoder.encode(refresh, "UTF-8"))
                .getBytes(StandardCharsets.UTF_8));
        }
        StringBuilder body = new StringBuilder();
        try (BufferedReader r = reader(t)) {
            for (String line; (line = r.readLine()) != null; ) body.append(line);
        }
        String token = new JSONObject(body.toString()).getString("id_token");

        HttpURLConnection c = (HttpURLConnection) new URL(
            p.getString("dbUrl", "") + "/calls/" + uid + ".json?auth=" + token).openConnection();
        c.setRequestProperty("Accept", "text/event-stream");
        c.setConnectTimeout(20000);
        c.setReadTimeout(90000); // сервер шлёт keep-alive каждые 30 секунд
        stream = c;
        JSONObject calls = new JSONObject();
        Set<String> known = new HashSet<>();
        try (BufferedReader r = reader(c)) {
            String event = "";
            for (String line; mine == generation && (line = r.readLine()) != null; ) {
                if (line.startsWith("event:")) {
                    event = line.substring(6).trim();
                    if (event.equals("auth_revoked") || event.equals("cancel")) return;
                } else if (line.startsWith("data:") && (event.equals("put") || event.equals("patch"))) {
                    apply(calls, new JSONObject(line.substring(5).trim()), event.equals("patch"));
                    show(calls, known);
                }
            }
        } finally {
            c.disconnect();
        }
    }

    private static BufferedReader reader(HttpURLConnection c) throws Exception {
        return new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8));
    }

    private static void apply(JSONObject calls, JSONObject msg, boolean patch) throws Exception {
        String path = msg.getString("path").replaceFirst("^/", "");
        Object data = msg.opt("data");
        if (path.contains("/")) return; // изменения внутри записи о звонке не важны
        if (!path.isEmpty()) {
            if (data instanceof JSONObject) calls.put(path, data);
            else calls.remove(path);
            return;
        }
        if (!patch) {
            for (Iterator<String> it = calls.keys(); it.hasNext(); ) {
                it.next();
                it.remove();
            }
        }
        if (data instanceof JSONObject) {
            JSONObject o = (JSONObject) data;
            for (Iterator<String> it = o.keys(); it.hasNext(); ) {
                String key = it.next();
                if (o.isNull(key)) calls.remove(key);
                else calls.put(key, o.get(key));
            }
        }
    }

    private void show(JSONObject calls, Set<String> known) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        for (Iterator<String> it = calls.keys(); it.hasNext(); ) {
            String from = it.next();
            if (!known.add(from) || MainActivity.visible) continue;
            JSONObject call = calls.optJSONObject(from);
            Notification n = new Notification.Builder(this, "calls")
                .setSmallIcon(android.R.drawable.sym_action_call)
                .setContentTitle(call == null ? "Входящий звонок" : call.optString("name", "?"))
                .setContentText("Входящий звонок. Нажмите, чтобы ответить")
                .setCategory(Notification.CATEGORY_CALL)
                .setContentIntent(open(true))
                .setFullScreenIntent(open(true), true)
                .setAutoCancel(true)
                .setTimeoutAfter(45000)
                .build();
            n.flags |= Notification.FLAG_INSISTENT;
            nm.notify(RINGING, n);
        }
        known.removeIf(from -> !calls.has(from));
        if (calls.length() == 0) nm.cancel(RINGING);
    }
}
