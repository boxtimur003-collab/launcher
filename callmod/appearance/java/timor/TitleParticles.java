package timor;

import java.util.Random;

/** Fixed-size state updated at most 15 Hz. No allocation while updating or drawing. */
final class TitleParticles {
    static final int MAX = 8;
    static final long SAMPLE_NS = 66_666_667L;
    private static final int[] DENSITY = {3, 5, 8};
    final int[] x = new int[MAX], y = new int[MAX], width = new int[MAX], height = new int[MAX], kind = new int[MAX];
    final float[] angle = new float[MAX];
    private final double[] nx = new double[MAX], phase = new double[MAX], speed = new double[MAX],
        wave = new double[MAX], sway = new double[MAX], baseAngle = new double[MAX],
        spin = new double[MAX], scale = new double[MAX];
    private long started = -1, last = -1;
    private int oldW = -1, oldH = -1, oldDensity = -1, oldTheme = -1, oldShape = -1;
    private int count;

    TitleParticles() {
        Random random = new Random(0x54494D4F52L);
        for (int i = 0; i < MAX; i++) {
            nx[i] = random.nextDouble() * 0.39 + ((i & 1) == 0 ? -0.02 : 0.63);
            phase[i] = random.nextDouble();
            speed[i] = .045 + random.nextDouble() * .055;
            wave[i] = .35 + random.nextDouble() * .8;
            sway[i] = .012 + random.nextDouble() * .022;
            baseAngle[i] = random.nextDouble() * Math.PI * 2;
            spin[i] = (random.nextDouble() - .5) * 1.0;
            scale[i] = .65 + random.nextDouble() * .6;
            kind[i] = i % 3;
        }
    }

    /** Return cached count; changes in viewport or settings trigger one immediate sample. */
    int sample(long now, int w, int h, int density, int theme, int shape) {
        if (w <= 0 || h <= 0) return 0;
        if (started == -1) started = now;
        boolean resized = w != oldW || h != oldH || density != oldDensity || theme != oldTheme || shape != oldShape;
        if (!resized && last != -1 && now - last < SAMPLE_NS) return count;
        last = now;
        oldW = w; oldH = h; oldDensity = density; oldTheme = theme; oldShape = shape;
        count = Math.min(DENSITY[Math.max(0, Math.min(2, density))], w < 420 || h < 240 ? 4 : MAX);
        double t = (now - started) * 1e-9;
        double span = h + 40.0;
        double baseSize = Math.max(6, Math.min(19, Math.min(w, h) * .034));
        for (int i = 0; i < count; i++) {
            double py = ((phase[i] + speed[i] * t) % 1) * span - 20;
            if (theme == 3 && shape == 0) py = span - py - 40;
            x[i] = (int)Math.round((nx[i] + Math.sin(t * wave[i] + baseAngle[i]) * sway[i]) * w);
            y[i] = (int)Math.round(py);
            angle[i] = (float)(baseAngle[i] + t * spin[i] + Math.sin(t * .6 + baseAngle[i]) * .35);
            height[i] = Math.max(6, (int)Math.round(baseSize * scale[i]));
            width[i] = Math.max(3, (int)(height[i] * (.55 + .45 * Math.abs(Math.cos(t * wave[i] + baseAngle[i])))));
        }
        return count;
    }

    void reset() {
        started = last = -1;
        oldW = oldH = -1;
        count = 0;
    }
}
