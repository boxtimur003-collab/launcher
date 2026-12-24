package timor;

import java.io.IOException;
import java.io.Reader;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Properties;

/** Independent of the launcher/call configuration and of any Minecraft version. */
final class LookOptions {
    boolean enabled = true, animated = true, title = true, pause = true, inventory = false, menus = true, icons = true, frames = true;
    int density = 1, shape = 0, shade = 1, theme = 0;
    static final int THEME_COUNT = 5;

    static LookOptions load(Path path) {
        LookOptions options = new LookOptions();
        try (Reader reader = Files.newBufferedReader(path, StandardCharsets.UTF_8)) {
            Properties p = new Properties();
            p.load(reader);
            options.enabled = flag(p, "enabled", options.enabled);
            options.animated = flag(p, "animated", options.animated);
            options.title = flag(p, "title", options.title);
            options.pause = flag(p, "pause", options.pause);
            // Old inventory backdrop setting is ignored; always vanilla.
            options.menus = flag(p, "menus", options.menus);
            options.icons = flag(p, "icons", options.icons);
            options.frames = flag(p, "frames", options.frames);
            options.theme = choice(p, "theme", options.theme, THEME_COUNT);
            options.density = choice(p, "density", options.density);
            options.shape = choice(p, "shape", options.shape);
            options.shade = choice(p, "shade", options.shade);
        } catch (IOException | IllegalArgumentException ignored) {
            // Missing or malformed preferences must never prevent Minecraft starting.
        }
        return options;
    }

    private static boolean flag(Properties p, String key, boolean fallback) {
        String value = p.getProperty(key);
        if ("true".equalsIgnoreCase(value)) return true;
        if ("false".equalsIgnoreCase(value)) return false;
        return fallback;
    }

    private static int choice(Properties p, String key, int fallback) {
        return choice(p, key, fallback, 3);
    }

    private static int choice(Properties p, String key, int fallback, int count) {
        try {
            int value = Integer.parseInt(p.getProperty(key, ""));
            return value >= 0 && value < count ? value : fallback;
        } catch (NumberFormatException ignored) {
            return fallback;
        }
    }

    void save(Path path) throws IOException {
        Properties p = new Properties();
        p.setProperty("enabled", Boolean.toString(enabled));
        p.setProperty("animated", Boolean.toString(animated));
        p.setProperty("title", Boolean.toString(title));
        p.setProperty("pause", Boolean.toString(pause));
        p.setProperty("inventory", "false");
        p.setProperty("menus", Boolean.toString(menus));
        p.setProperty("icons", Boolean.toString(icons));
        p.setProperty("frames", Boolean.toString(frames));
        p.setProperty("theme", Integer.toString(theme));
        p.setProperty("density", Integer.toString(density));
        p.setProperty("shape", Integer.toString(shape));
        p.setProperty("shade", Integer.toString(shade));
        Files.createDirectories(path.getParent());
        Path temp = Files.createTempFile(path.getParent(), "appearance-", ".tmp");
        try {
            try (Writer out = Files.newBufferedWriter(temp, StandardCharsets.UTF_8)) {
                p.store(out, "Timor Minecraft menu appearance");
            }
            try {
                Files.move(temp, path, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(temp, path, StandardCopyOption.REPLACE_EXISTING);
            }
        } finally {
            Files.deleteIfExists(temp);
        }
    }
}
