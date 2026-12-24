package timor;

import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;
import net.minecraft.server.packs.resources.ResourceManager;

/** Static native slots only; no extra rendering, animations, or full-screen inventory art. */
public final class GameFrames {
    private static final String[] NAMES = {"hud/hotbar", "hud/hotbar_selection", "container/slot"};
    private static final String[] THEMES = {"autumn", "sakura_valley", "winter", "underwater", "night"};
    private static final Identifier[] VANILLA = new Identifier[NAMES.length];
    private static final Identifier INVENTORY = Identifier.fromNamespaceAndPath("minecraft", "textures/gui/container/inventory.png");
    private static final Identifier[] RESOURCES = new Identifier[NAMES.length + 1];
    private static final Identifier[] INVENTORY_ART = new Identifier[THEMES.length];
    private static final Identifier[][] REPLACEMENT = new Identifier[THEMES.length][NAMES.length];
    private static final boolean[] ALLOWED = new boolean[RESOURCES.length];
    private static volatile ResourceManager lastManager;
    private static int lastSelection;
    private static volatile long checkedAt;

    static {
        RESOURCES[NAMES.length] = INVENTORY;
        for (int theme = 0; theme < THEMES.length; theme++) {
            INVENTORY_ART[theme] = Identifier.fromNamespaceAndPath("timorcall", "textures/gui/appearance/frames/" + THEMES[theme] + "/inventory.png");
        }
        for (int i = 0; i < NAMES.length; i++) {
            VANILLA[i] = Identifier.fromNamespaceAndPath("minecraft", NAMES[i]);
            RESOURCES[i] = Identifier.fromNamespaceAndPath("minecraft", "textures/gui/sprites/" + NAMES[i] + ".png");
            for (int theme = 0; theme < THEMES.length; theme++) {
                REPLACEMENT[theme][i] = Identifier.fromNamespaceAndPath("timorcall",
                    "appearance/frames/" + THEMES[theme] + "/" + NAMES[i]);
            }
        }
    }

    private GameFrames() {}

    public static Identifier choose(Identifier original) {
        int index = -1;
        for (int i = 0; i < VANILLA.length; i++) {
            if (VANILLA[i].equals(original)) { index = i; break; }
        }
        if (index < 0 || !enabled()) return original;
        refresh();
        return ALLOWED[index] ? REPLACEMENT[MenuLook.options().theme][index] : original;
    }

    public static Identifier chooseTexture(Identifier original) {
        if (!INVENTORY.equals(original) || !enabled()) return original;
        refresh();
        return ALLOWED[NAMES.length] ? INVENTORY_ART[MenuLook.options().theme] : original;
    }

    private static boolean enabled() {
        return MenuLook.options().enabled && MenuLook.options().frames && Minecraft.getInstance().level != null;
    }

    private static void refresh() {
        Minecraft mc = Minecraft.getInstance();
        ResourceManager manager = mc.getResourceManager();
        int selection = mc.options.resourcePacks.hashCode();
        long now = System.nanoTime();
        if (lastManager != manager || lastSelection != selection || now - checkedAt > 1_000_000_000L) {
            lastManager = manager;
            lastSelection = selection;
            checkedAt = now;
            // Do not touch sprites supplied by a user, mod or server resource pack.
            for (int i = 0; i < RESOURCES.length; i++) {
                try {
                    ALLOWED[i] = manager.getResource(RESOURCES[i])
                        .map(r -> "vanilla".equals(r.sourcePackId())).orElse(false);
                } catch (RuntimeException e) {
                    ALLOWED[i] = false;
                }
            }
        }
    }

    public static void invalidate() {
        checkedAt = 0;
        lastManager = null;
    }
}
