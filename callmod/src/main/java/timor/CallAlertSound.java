package timor;

import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import javax.sound.sampled.AudioFormat;
import javax.sound.sampled.AudioSystem;
import javax.sound.sampled.Clip;
import javax.sound.sampled.FloatControl;

/** Independent of Minecraft mappings: the same alert engine works in Fabric, Quilt and Forge. */
final class CallAlertSound {
    enum Mode { NONE, INCOMING, OUTGOING }
    private static final AudioFormat FORMAT = new AudioFormat(22050, 16, 1, true, false);
    private final Path folder;
    private final ScheduledExecutorService worker;
    private volatile Mode desired = Mode.NONE;
    private volatile long lastTick;
    private volatile boolean enabled;
    private volatile float volume = 1f;
    private float appliedVolume = -1f;
    private Clip incoming, outgoing, playing;
    private FileChannel lockChannel;
    private FileLock lock;
    private long retryAt, heartbeatAt;

    CallAlertSound(Path folder) {
        this.folder = folder;
        worker = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "TimorCall-alert");
            t.setDaemon(true);
            return t;
        });
        worker.scheduleWithFixedDelay(this::runSafely, 0, 100, TimeUnit.MILLISECONDS);
    }

    /** Old launchers still send an outgoing label; new ones publish the typed fields. */
    static Mode select(boolean fresh, boolean incoming, boolean outgoing, boolean connected) {
        if (!fresh) return Mode.NONE;
        if (incoming && !connected) return Mode.INCOMING;
        if (outgoing && !connected) return Mode.OUTGOING;
        return Mode.NONE;
    }

    static float interfaceVolume(float master,float ui) {
        return level(master)*level(ui);
    }

    private static float level(float value) {
        return Float.isFinite(value)?Math.max(0f,Math.min(1f,value)):0f;
    }

    void update(Mode next, boolean on, float requestedVolume) {
        volume = level(requestedVolume);
        enabled = on;
        desired = next;
        lastTick = System.nanoTime();
    }

    private void runSafely() {
        try {
            long now = System.currentTimeMillis();
            boolean freshTick = System.nanoTime() - lastTick < TimeUnit.SECONDS.toNanos(3);
            // Do not ring when Minecraft is paused/stopped or its bridge has vanished.
            if (!enabled || !freshTick) {
                release();
                return;
            }
            if (lock == null) {
                if (now < retryAt) return;
                retryAt = now + 2000;
                Files.createDirectories(folder);
                lockChannel = FileChannel.open(folder.resolve("mod-sound.lock"), StandardOpenOption.CREATE, StandardOpenOption.WRITE);
                lock = lockChannel.tryLock();
                if (lock == null) { lockChannel.close(); lockChannel = null; return; }
                heartbeatAt = 0;
            }
            // Deliberate Minecraft mute still owns the lease: desktop must not ring over it.
            float gain = volume;
            if (gain > 0 && incoming == null) {
                incoming = open(Mode.INCOMING);
                outgoing = open(Mode.OUTGOING);
            }
            // Unmuted: advertise only a working mixer; muted: advertise intentional silence.
            if (now - heartbeatAt >= 1000) {
                Files.writeString(folder.resolve("mod-sound.alive"), "ready");
                heartbeatAt = now;
            }
            Clip target = gain <= 0f ? null : desired == Mode.INCOMING ? incoming : desired == Mode.OUTGOING ? outgoing : null;
            if(target != null && (target != playing || gain != appliedVolume)){
                if(target.isControlSupported(FloatControl.Type.MASTER_GAIN)){
                    FloatControl control=(FloatControl)target.getControl(FloatControl.Type.MASTER_GAIN);
                    float db=(float)(20*Math.log10(gain));
                    // Some mixers cannot attenuate enough. Silence rather than exceed user volume.
                    if(db < control.getMinimum())target=null;
                    else control.setValue(Math.min(control.getMaximum(),db));
                }else if(gain<1f)target=null;
            }
            appliedVolume = gain;
            if (target != playing) {
                if (playing != null) { playing.stop(); playing.setFramePosition(0); }
                playing = target;
                if (playing != null) { playing.setFramePosition(0); playing.loop(Clip.LOOP_CONTINUOUSLY); }
            }
        } catch (Exception | LinkageError ignored) {
            // A missing/unavailable audio mixer must never crash Minecraft. Desktop fallback continues.
            release();
            retryAt = System.currentTimeMillis() + 5000;
        }
    }

    private Clip open(Mode mode) throws Exception {
        Clip clip = AudioSystem.getClip();
        try {
            byte[] pcm = waveform(mode);
            clip.open(FORMAT, pcm, 0, pcm.length);
            return clip;
        } catch (Exception e) {
            clip.close();
            throw e;
        }
    }

    private void release() {
        boolean owned = lock != null;
        playing = null;
        appliedVolume = -1f;
        for (Clip c : new Clip[]{incoming, outgoing}) if (c != null) {
            try { c.stop(); c.close(); } catch (Exception ignored) {}
        }
        incoming = outgoing = null;
        if (owned) {
            try { Files.deleteIfExists(folder.resolve("mod-sound.alive")); } catch (Exception ignored) {}
        }
        try { if (lock != null) lock.release(); } catch (Exception ignored) {}
        try { if (lockChannel != null) lockChannel.close(); } catch (Exception ignored) {}
        lock = null; lockChannel = null;
    }

    /**
     * Original melodic chime: bright ascending notes, a short break, then a soft answer.
     * Ringback is intentionally lower and slower, with a different rhythm.
     * A fade at each note end and a silent tail avoid clicks when looping.
     */
    static byte[] waveform(Mode mode) {
        final int hz = 22050;
        int length = hz * 3;
        byte[] pcm = new byte[length * 2];
        double[] times = mode == Mode.INCOMING ? new double[]{0, .17, .34, .58, 1.12, 1.34}
                : new double[]{0, .38, 1.3, 1.68};
        double[] notes = mode == Mode.INCOMING ? new double[]{783.99, 987.77, 1174.66, 1318.51, 1174.66, 987.77}
                : new double[]{523.25, 659.25, 523.25, 659.25};
        double[] lengths = mode == Mode.INCOMING ? new double[]{.24, .24, .24, .38, .28, .36}
                : new double[]{.27, .3, .27, .3};
        if (mode == Mode.NONE) return pcm;
        for (int i = 0; i < length; i++) {
            double t = i / (double) hz, mix = 0;
            for (int n = 0; n < notes.length; n++) {
                double d = t - times[n], duration = lengths[n];
                if (d < 0 || d >= duration) continue;
                double env = Math.min(1, d / .025) * Math.pow(Math.max(0, 1 - d / duration), 1.8);
                double phase = 2 * Math.PI * notes[n] * d;
                mix += env * (Math.sin(phase) + .28 * Math.sin(2 * phase) + .09 * Math.sin(3 * phase));
            }
            int v = (int) Math.round(Math.max(-.8, Math.min(.8, mix * (mode == Mode.INCOMING ? .22 : .14))) * 32767);
            pcm[i * 2] = (byte) v;
            pcm[i * 2 + 1] = (byte) (v >> 8);
        }
        return pcm;
    }
}
