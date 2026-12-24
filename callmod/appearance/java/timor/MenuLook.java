package timor;

import java.io.IOException;
import java.nio.file.Path;
import java.util.Map;
import net.minecraft.network.chat.contents.TranslatableContents;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.gui.screens.worldselection.SelectWorldScreen;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;

/** Draw the optional art below vanilla content. No simulation or texture upload per frame. */
public final class MenuLook {
    private static final String PREFIX = "textures/gui/appearance/";
    private static final String[] ART_NAMES = {"autumn", "sakura_valley", "winter", "underwater", "night"};
    private static final Identifier[] ART = java.util.Arrays.stream(ART_NAMES)
        .map(name -> Identifier.fromNamespaceAndPath("timorcall", PREFIX + name + ".png"))
        .toArray(Identifier[]::new);
    private static final Map<String, Identifier> ICONS = java.util.stream.Stream.of(
        "brush", "singleplayer", "multiplayer", "realms", "theme", "animation", "home", "pause",
        "inventory", "menus", "density", "particles", "shade", "reset", "done", "snow",
        "back", "add_server", "refresh", "direct_connect", "mods", "server_list", "edit", "delete", "bubble"
    ).collect(java.util.stream.Collectors.toUnmodifiableMap(name -> name,
        name -> Identifier.fromNamespaceAndPath("timorcall", PREFIX + "icons/" + name + ".png")));
    private static final Identifier MAPLE = Identifier.fromNamespaceAndPath("timorcall", PREFIX + "maple.png");
    private static final Identifier GOLD = Identifier.fromNamespaceAndPath("timorcall", PREFIX + "gold.png");
    private static final Identifier SAKURA = Identifier.fromNamespaceAndPath("timorcall", PREFIX + "sakura.png");
    private static final Path FILE = Path.of(System.getProperty("user.home"), ".timorlauncher", "appearance.properties");
    private static LookOptions options = LookOptions.load(FILE);
    private static final int[] SHADE = {0x350D1620, 0x680D1620, 0x970D1620};
    private static final TitleParticles PARTICLES = new TitleParticles();

    private MenuLook() {}

    static LookOptions options() { return options; }
    static void reset() { options = new LookOptions(); }
    static boolean save() {
        try { options.save(FILE); return true; }
        catch (IOException | SecurityException e) { return false; }
    }

    public static boolean active(Screen s) {
        Minecraft mc = Minecraft.getInstance();
        return mc != null && mc.gui.screen() == s && mc.gui.overlay() == null;
    }

    public static boolean titleAnimation() {
        Minecraft mc = Minecraft.getInstance();
        return mc != null && mc.level == null && mc.gui.overlay() == null
            && mc.gui.screen() instanceof TitleScreen
            && options.enabled && options.title && options.animated;
    }

    public static boolean title(Screen s) {
        return active(s) && Minecraft.getInstance().level == null && options.enabled && options.title && s instanceof TitleScreen;
    }

    public static boolean base(Screen s) {
        if (!active(s) || !options.enabled || s instanceof AppearanceScreen || s instanceof TitleScreen || s instanceof PauseScreen) {
            return false;
        }
        if (s instanceof AbstractContainerScreen) return false;
        return options.menus && (s instanceof SelectWorldScreen || s instanceof JoinMultiplayerScreen);
    }

    public static boolean hasEntry(Screen s) {
        return s instanceof TitleScreen || (s instanceof PauseScreen && !s.children().isEmpty());
    }

    public static Component entryLabel() {
        return Component.translatable("timorcall.appearance");
    }

    public static Button entry(Screen screen) {
        // Keep vanilla's central button stack, logo, narration, and keyboard navigation intact.
        return new ArtButton(4, 4, 22, 22, entryLabel(), "brush", true,
            b -> Minecraft.getInstance().gui.setScreen(new AppearanceScreen(screen)));
    }

    public static void decorate(Screen screen, GuiGraphicsExtractor g) {
        if (!active(screen) || !options.enabled || !options.icons) return;
        boolean relevant = title(screen) || (options.pause && screen instanceof PauseScreen)
            || (options.menus && (screen instanceof SelectWorldScreen || screen instanceof JoinMultiplayerScreen));
        if (!relevant) return;
        var font = Minecraft.getInstance().font;
        for (var child : screen.children()) {
            if (!(child instanceof Button w) || !w.visible || w instanceof ArtButton) continue;
            if (!(w.getMessage().getContents() instanceof TranslatableContents contents)) continue;
            String name = switch (contents.getKey()) {
                case "menu.singleplayer" -> "singleplayer";
                case "menu.multiplayer" -> "multiplayer";
                case "menu.online", "menu.realms", "mco.title" -> "realms";
                case "menu.mods", "fml.menu.mods", "modmenu.title", "menu.options" -> "mods";
                case "menu.returnToGame", "gui.back", "gui.cancel", "gui.done" -> "back";
                case "gui.advancements", "gui.stats" -> "menus";
                case "selectServer.add" -> "add_server";
                case "selectServer.refresh" -> "refresh";
                case "selectServer.direct" -> "direct_connect";
                case "selectServer.select", "selectWorld.select" -> "server_list";
                case "selectServer.edit", "selectWorld.edit" -> "edit";
                case "selectServer.delete", "selectWorld.delete" -> "delete";
                default -> null;
            };
            int size = Math.min(15, w.getHeight() - 3);
            int spare = (w.getWidth() - font.width(w.getMessage())) / 2;
            if (name == null || size < 8 || spare < size + 5) continue;
            drawIcon(g, name, w.getX() + 3, w.getY() + (w.getHeight() - size) / 2, size,
                !(screen instanceof PauseScreen) && w.active && (w.isHovered() || w.isFocused()));
        }
    }

    static void drawIcon(GuiGraphicsExtractor g, String name, int x, int y, int size, boolean highlighted) {
        Identifier art = ICONS.get(name);
        if (art == null || size < 1) return;
        g.blit(art, x, y, x + size, y + size, 0, 1, 0, 1);
        if (highlighted && titleAnimation()) {
            int color = 0xFFF7D89C;
            g.fill(x + size - 3, y + 1, x + size - 1, y + 2, color);
            g.fill(x + size - 2, y, x + size - 1, y + 3, color);
            g.fill(x + 1, y + size - 2, x + 3, y + size - 1, 0xA7F7D89C);
        }
    }

    public static void drawStatic(GuiGraphicsExtractor g) {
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
        g.blit(ART[options.theme], 0, 0, w, h, u0, u1, v0, v1);
        g.fill(0, 0, w, h, SHADE[options.shade]);
        g.fillGradient(0, 0, w, h, 0x08060C12, 0x66060C12);
    }

    /** Called exclusively from the active title-screen panorama hook. */
    public static void drawTitle(GuiGraphicsExtractor g) {
        drawStatic(g);
        if (!titleAnimation()) { PARTICLES.reset(); return; }
        int count = PARTICLES.sample(System.nanoTime(), g.guiWidth(), g.guiHeight(),
            options.density, options.theme, options.shape);
        for (int i = 0; i < count; i++) {
            int kind = PARTICLES.kind[i];
            Identifier texture = switch (options.shape) {
                case 1 -> kind == 0 ? GOLD : MAPLE;
                case 2 -> SAKURA;
                default -> switch (options.theme) {
                    case 1 -> SAKURA;
                    case 2 -> ICONS.get("snow");
                    case 3 -> ICONS.get("bubble");
                    case 4 -> ICONS.get("density");
                    default -> kind == 0 ? MAPLE : kind == 1 ? GOLD : SAKURA;
                };
            };
            int w = PARTICLES.width[i], h = PARTICLES.height[i];
            var pose = g.pose();
            pose.pushMatrix();
            try {
                pose.translate(PARTICLES.x[i], PARTICLES.y[i]);
                pose.rotate(PARTICLES.angle[i]);
                g.blit(texture, -w / 2, -h / 2, w - w / 2, h - h / 2, 0, 1, 0, 1);
            } finally { pose.popMatrix(); }
        }
    }
}
