package timor;

import java.util.Arrays;

public final class AlertSoundTest {
    public static void main(String[] args) {
        check(CallAlertSound.interfaceVolume(.5f,.5f) == .25f);
        check(CallAlertSound.interfaceVolume(0f,1f) == 0f);
        check(CallAlertSound.interfaceVolume(1f,0f) == 0f);
        check(CallAlertSound.interfaceVolume(4f,.5f) == .5f);
        check(CallAlertSound.interfaceVolume(Float.NaN,1f) == 0f);
        check(CallAlertSound.select(true, true, false, false) == CallAlertSound.Mode.INCOMING);
        check(CallAlertSound.select(true, false, true, false) == CallAlertSound.Mode.OUTGOING);
        check(CallAlertSound.select(true, true, true, true) == CallAlertSound.Mode.NONE);
        check(CallAlertSound.select(false, true, true, false) == CallAlertSound.Mode.NONE);
        byte[] incoming = CallAlertSound.waveform(CallAlertSound.Mode.INCOMING);
        byte[] outgoing = CallAlertSound.waveform(CallAlertSound.Mode.OUTGOING);
        check(incoming.length == 132300 && outgoing.length == 132300 && !Arrays.equals(incoming, outgoing));
        for (byte[] pcm : new byte[][]{incoming, outgoing}) {
            int peak = 0;
            for (int i = 0; i < pcm.length; i += 2) {
                int sample = (short) ((pcm[i] & 255) | (pcm[i + 1] << 8));
                peak = Math.max(peak, Math.abs(sample));
            }
            check(peak > 1000 && peak < 28000);
            for (int i = pcm.length - 22050; i < pcm.length; i++) check(pcm[i] == 0);
        }
        System.out.println("Call alert tests PASS");
    }
    private static void check(boolean value) {
        if (!value) throw new AssertionError("Call alert test failed");
    }
}
