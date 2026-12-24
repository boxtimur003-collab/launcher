package timor;

import java.io.IOException;
import java.nio.file.Path;
import java.util.Random;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;

/** Draw the optional art below vanilla content. No simulation or texture upload per frame. */
public final class MenuLook {
    private static final String PREFIX = "textures/gui/appearance/";
    private static final Identifier ART = Identifier.fromNamespaceAndPath("timorcall", PREFIX + "autumn.png");
    private static final Identifier MAPLE = Identifier.fromNamespaceAndPath("timorcall", PREFIX + "maple.png");
    private static final Identifier GOLD = Identifier.fromNamespaceAndPath("timorcall", PREFIX + "gold.png");
    private static final Identifier SAKURA = Identifier.fromNamespaceAndPath("timorcall", PREFIX + "sakura.png");
    private static final Path FILE = Path.of(System.getProperty("user.home"), ".timorlauncher", "appearance.properties");
    private static LookOptions options = LookOptions.load(FILE);
    private static final int[] DENSITY = {8, 16, 26};
    private static final int[] SHADE = {0x350D1620, 0x680D1620, 0x970D1620};
    private static final int MAX_PARTICLES = 26;
    // Fixed seed for repeatability; positions are normalized and never mutated during rendering.
    private static final Particle[] PARTICLES = particles();
    private static final long START = System.nanoTime();

    record Particle(double x, double phase, double speed, double wave, double sway,
                    double angle, double spin, double scale, int kind) {}

    private MenuLook() {}

    static LookOptions options() { return options; }
    static void reset() { options = new LookOptions(); }
    static boolean save() {
        try { options.save(FILE); return true; }
        catch (IOException | SecurityException e) { return false; }
    }

    private static Particle[] particles() {
        Random random = new Random(0x54494D4F52L);
        Particle[] particles = new Particle[MAX_PARTICLES];
        for (int i = 0; i < particles.length; i++) {
            // Prefer the two sides, leaving the center behind game controls quiet.
            boolean left = (i & 1) == 0;
            double x = random.nextDouble() * 0.39 + (left ? -0.02 : 0.63);
            particles[i] = new Particle(
                x, random.nextDouble(), 0.055 + random.nextDouble() * 0.075,
                0.35 + random.nextDouble() * 0.8, 0.012 + random.nextDouble() * 0.027,
                random.nextDouble() * Math.PI * 2, (random.nextDouble() - .5) * 1.4,
                0.65 + random.nextDouble() * .75, i % 3
            );
        }
        return particles;
    }

    public static boolean title(Screen s) {
        return options.enabled && options.title && s instanceof TitleScreen;
    }

    public static boolean pause(Screen s) {
        return options.enabled && options.pause && s instanceof PauseScreen;
    }

    public static boolean base(Screen s) {
        if (!options.enabled || s instanceof AppearanceScreen || s instanceof TitleScreen || s instanceof PauseScreen) {
            return false;
        }
        if (s instanceof AbstractContainerScreen) return options.inventory;
        return options.menus && Minecraft.getInstance().level == null;
    }

    public static boolean hasEntry(Screen s) {
        return s instanceof TitleScreen || (s instanceof PauseScreen && !s.children().isEmpty());
    }

    public static Component entryLabel() {
        return Component.translatable("timorcall.appearance");
    }

    public static Button entry(Screen screen) {
        // Keep vanilla's central button stack, logo, narration, and keyboard navigation intact.
        int width = Math.min(115, Math.max(80, screen.width / 3 - 10));
        return Button.builder(entryLabel(), b -> Minecraft.getInstance().gui.setScreen(new AppearanceScreen(screen)))
            .bounds(7, 7, width, 20).build();
    }

    public static void draw(GuiGraphicsExtractor g) {
        int w = g.guiWidth(), h = g.guiHeight();
        if (w <= 0 || h <= 0) return;
        // Aspect-cover, centered; no stretched landscape on ultrawide or portrait displays.
        float aspect = w / (float)h;
        float artAspect = 3840f / 2160f;
        float u0 = 0f, u1 = 1f, v0 = 0f, v1 = 1f;
        if (aspect < artAspect) {
            float visible = aspect / artAspect;
            u0 = (1f - visible) * .5f; u1 = 1f - u0;
        } else {
            float visible = artAspect / aspect;
            v0 = (1f - visible) * .5f; v1 = 1f - v0;
        }
        g.blit(ART, 0, 0, w, h, u0, u1, v0, v1);
        g.fill(0, 0, w, h, SHADE[options.shade]);
        g.fillGradient(0, 0, w, h, 0x08060C12, 0x66060C12);
        if (!options.animated) return;
        // The real-time clock makes navigation and low FPS independent from particle speed.
        double t = (System.nanoTime() - START) * 1e-9;
        double height = h + 40.0;
        double baseSize = Math.max(8, Math.min(25, Math.min(w, h) * .042));
        for (int i = 0; i < DENSITY[options.density]; i++) {
            Particle p = PARTICLES[i];
            double y = ((p.phase + p.speed * t) % 1) * height - 20;
            double x = (p.x + Math.sin(t * p.wave + p.angle) * p.sway) * w;
            float rotation = (float)(p.angle + t * p.spin + Math.sin(t * .6 + p.angle) * .45);
            int size = Math.max(6, (int)Math.round(baseSize * p.scale));
            float flutter = .48f + .52f * (float)Math.abs(Math.cos(t * p.wave + p.angle));
            int pixelW = Math.max(3, (int)(size * flutter));
            Identifier texture = switch (options.shape) {
                case 1 -> p.kind == 0 ? GOLD : MAPLE;
                case 2 -> SAKURA;
                default -> p.kind == 0 ? MAPLE : p.kind == 1 ? GOLD : SAKURA;
            };
            var pose = g.pose();
            pose.pushMatrix();
            try {
                pose.translate((float)x, (float)y);
                pose.rotate(rotation);
                g.blit(texture, -pixelW / 2, -size / 2, pixelW - pixelW / 2, size - size / 2, 0, 1, 0, 1);
            } finally { pose.popMatrix(); }
        }
    }
}
