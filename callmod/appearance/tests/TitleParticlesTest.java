package timor;

import java.util.Arrays;

public final class TitleParticlesTest {
    private static void check(boolean value, String message) {
        if (!value) throw new AssertionError(message);
    }

    public static void main(String[] args) {
        TitleParticles p = new TitleParticles();
        long t = 500_000_000L;
        check(p.sample(t, 900, 600, 2, 1, 0) == 8, "hard sprite cap");
        int[] y = p.y.clone();
        float[] angle = p.angle.clone();
        check(p.sample(t + 20_000_000L, 900, 600, 2, 1, 0) == 8, "cached sample");
        check(Arrays.equals(y,p.y) && Arrays.equals(angle,p.angle), "no update inside 15 Hz sample window");
        p.sample(t + TitleParticles.SAMPLE_NS, 900,600,2,1,0);
        check(!Arrays.equals(angle,p.angle), "sample updated after interval");
        check(p.sample(t + TitleParticles.SAMPLE_NS, 350,200,2,1,0) <= 4, "small GUI budget");
        check(p.sample(t + TitleParticles.SAMPLE_NS, 900,600,0,1,0) == 3, "low density");
        for (int i=0;i<3;i++) check(p.height[i]<=24 && p.width[i]<=24, "sprite size bound");
        p.reset();
        check(p.sample(t+2*TitleParticles.SAMPLE_NS,0,0,2,1,0)==0, "zero viewport");
        System.out.println("TitleParticles tests passed");
    }
}
