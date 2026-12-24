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
            check(before.enabled && before.animated && !before.inventory && before.density == 1, "defaults");
            before.enabled = false;
            before.animated = false;
            before.inventory = false;
            before.density = 2;
            before.shape = 2;
            before.shade = 0;
            before.theme = 4;
            before.frames = false;
            before.icons = false;
            before.save(prefs);

            LookOptions restored = LookOptions.load(prefs);
            check(!restored.enabled && !restored.animated && !restored.inventory, "saved switches");
            check(restored.title && restored.pause && restored.menus, "preserved defaults");
            check(restored.density == 2 && restored.shape == 2 && restored.shade == 0 && restored.theme == 4, "saved choices");
            check(!restored.icons && !restored.frames, "saved artwork and static frames toggles");
            Files.writeString(prefs, "density=-1\nshape=2147483648\nshade=3\nanimated=broken\ninventory=true\ntheme=999\n");
            LookOptions malformed = LookOptions.load(prefs);
            check(malformed.density == 1 && malformed.shape == 0 && malformed.shade == 1 && malformed.theme == 0, "range guards");
            check(malformed.animated && !malformed.inventory, "old inventory=true cannot restore animated backdrop");
            System.out.println("LookOptions test passed");
        } finally {
            Files.deleteIfExists(prefs);
            Files.deleteIfExists(dir);
        }
    }
}
