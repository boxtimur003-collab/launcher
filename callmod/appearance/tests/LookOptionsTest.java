package timor;

import java.nio.file.Files;
import java.nio.file.Path;

public final class LookOptionsTest {
    private static void check(boolean value, String message) {
        if (!value) throw new AssertionError(message);
    }

    public static void main(String[] args) throws Exception {
        Path dir = Files.createTempDirectory("timor-look-test");
        Path prefs = dir.resolve("appearance.properties");
        try {
            LookOptions before = LookOptions.load(prefs);
            check(before.enabled && before.animated && before.inventory && before.density == 1, "defaults");
            before.enabled = false;
            before.animated = false;
            before.inventory = false;
            before.density = 2;
            before.shape = 2;
            before.shade = 0;
            before.save(prefs);

            LookOptions restored = LookOptions.load(prefs);
            check(!restored.enabled && !restored.animated && !restored.inventory, "saved switches");
            check(restored.title && restored.pause && restored.menus, "preserved defaults");
            check(restored.density == 2 && restored.shape == 2 && restored.shade == 0, "saved choices");
            Files.writeString(prefs, "density=-1\nshape=2147483648\nshade=3\nanimated=broken\ninventory=false\n");
            LookOptions malformed = LookOptions.load(prefs);
            check(malformed.density == 1 && malformed.shape == 0 && malformed.shade == 1, "range guards");
            check(malformed.animated && !malformed.inventory, "invalid and valid boolean");
            System.out.println("LookOptions test passed");
        } finally {
            Files.deleteIfExists(prefs);
            Files.deleteIfExists(dir);
        }
    }
}
