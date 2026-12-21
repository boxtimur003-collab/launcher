package io.github.timorlauncher.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.util.Base64;
import android.util.DisplayMetrics;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;

/**
 * Демонстрация экрана на Android: WebView не умеет getDisplayMedia, поэтому экран снимается
 * через MediaProjection, кадры (JPEG) уходят в страницу, а та рисует их на canvas и отдаёт в звонок.
 */
public class ScreenService extends Service {
    interface Listener {
        void onFrame(String jpegBase64, int width, int height);

        void onStop();
    }

    static volatile Listener listener;
    static int resultCode;
    static Intent resultData;
    private static ScreenService current;

    private MediaProjection projection;
    private VirtualDisplay display;
    private ImageReader reader;
    private HandlerThread thread;
    private long last;

    static void stop() {
        ScreenService s = current;
        if (s != null) s.stopSelf();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        current = this;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        nm.createNotificationChannel(
            new NotificationChannel("screen", "Демонстрация экрана", NotificationManager.IMPORTANCE_LOW));
        Notification n = new Notification.Builder(this, "screen")
            .setSmallIcon(android.R.drawable.ic_menu_share)
            .setContentTitle("Идёт демонстрация экрана")
            .build();
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(2, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        } else {
            startForeground(2, n);
        }
        if (resultData == null || !begin()) stopSelf();
        return START_NOT_STICKY;
    }

    private boolean begin() {
        try {
            MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            projection = mpm.getMediaProjection(resultCode, resultData);
            resultData = null;
            if (projection == null) return false;
            thread = new HandlerThread("timor-screen");
            thread.start();
            Handler handler = new Handler(thread.getLooper());
            projection.registerCallback(new MediaProjection.Callback() {
                @Override
                public void onStop() {
                    stopSelf();
                }
            }, handler);
            DisplayMetrics m = getResources().getDisplayMetrics();
            float k = Math.min(1f, 720f / Math.min(m.widthPixels, m.heightPixels));
            final int w = Math.max(2, Math.round(m.widthPixels * k) / 2 * 2);
            final int h = Math.max(2, Math.round(m.heightPixels * k) / 2 * 2);
            reader = ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 2);
            reader.setOnImageAvailableListener(r -> frame(r, w, h), handler);
            display = projection.createVirtualDisplay("timor-screen", w, h, m.densityDpi,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, reader.getSurface(), null, handler);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void frame(ImageReader r, int w, int h) {
        Image image = null;
        try {
            image = r.acquireLatestImage();
            if (image == null) return;
            long now = System.nanoTime();
            if (now - last < 110_000_000L) return; // около 9 кадров в секунду
            last = now;
            Image.Plane plane = image.getPlanes()[0];
            ByteBuffer buf = plane.getBuffer();
            int pixel = plane.getPixelStride();
            int rowPad = plane.getRowStride() - pixel * w;
            Bitmap full = Bitmap.createBitmap(w + rowPad / pixel, h, Bitmap.Config.ARGB_8888);
            full.copyPixelsFromBuffer(buf);
            Bitmap bmp = Bitmap.createBitmap(full, 0, 0, w, h);
            ByteArrayOutputStream out = new ByteArrayOutputStream(40_000);
            bmp.compress(Bitmap.CompressFormat.JPEG, 55, out);
            if (bmp != full) full.recycle();
            bmp.recycle();
            Listener l = listener;
            if (l != null) l.onFrame(Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP), w, h);
        } catch (Exception ignored) {
            // пропущенный кадр не страшен
        } finally {
            if (image != null) image.close();
        }
    }

    @Override
    public void onDestroy() {
        try {
            if (display != null) display.release();
            if (reader != null) reader.close();
            if (projection != null) projection.stop();
            if (thread != null) thread.quitSafely();
        } catch (Exception ignored) {
            // уже остановлено
        }
        current = null;
        Listener l = listener;
        if (l != null) l.onStop();
        super.onDestroy();
    }
}
