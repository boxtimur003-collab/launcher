package timor;

import java.util.function.Supplier;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

/** Compact illustrated panel with vanilla widget input, keyboard narration and ESC. */
final class AppearanceScreen extends Screen {
    private final Screen parent;
    private static final String PREFIX = "timorcall.appearance.";
    private boolean saved = true;

    AppearanceScreen(Screen parent) {
        super(MenuLook.entryLabel());
        this.parent = parent;
    }

    private static Component tr(String key, Object... args) {
        return Component.translatable(PREFIX + key, args);
    }

    private static Component flag(String key, boolean value) {
        return tr(key, tr(value ? "on" : "off"));
    }

    private Button option(int x, int y, int width, String icon, Supplier<Component> label, Runnable change) {
        return addRenderableWidget(new ArtButton(x, y, width, row() - 3, label.get(), icon, false, b -> {
            change.run();
            saved = MenuLook.save();
            b.setMessage(label.get());
        }));
    }

    private int row() { return Math.max(16, Math.min(25, (height - 46) / 7)); }
    private int top() { return Math.max(27, (height - 7 * row()) / 2 + 5); }
    private int column() { return Math.max(66, Math.min(180, (width - 26) / 2)); }

    @Override
    protected void init() {
        int gap = 6, column = column();
        int left = width / 2 - column - gap / 2, right = width / 2 + gap / 2;
        int y = top();
        option(left, y, column, "theme", () -> tr("theme", tr("theme." + MenuLook.options().theme)), () -> MenuLook.options().theme = (MenuLook.options().theme + 1) % LookOptions.THEME_COUNT);
        option(right, y, column, "brush", () -> flag("enabled", MenuLook.options().enabled), () -> MenuLook.options().enabled = !MenuLook.options().enabled);
        y += row();
        option(left, y, column, "animation", () -> flag("animation", MenuLook.options().animated), () -> MenuLook.options().animated = !MenuLook.options().animated);
        option(right, y, column, "done", () -> flag("icons", MenuLook.options().icons), () -> MenuLook.options().icons = !MenuLook.options().icons);
        y += row();
        option(left, y, column, "home", () -> flag("title", MenuLook.options().title), () -> MenuLook.options().title = !MenuLook.options().title);
        option(right, y, column, "pause", () -> flag("pause", MenuLook.options().pause), () -> MenuLook.options().pause = !MenuLook.options().pause);
        y += row();
        option(left, y, column, "menus", () -> flag("menus", MenuLook.options().menus), () -> MenuLook.options().menus = !MenuLook.options().menus);
        option(right, y, column, "density", () -> tr("density", tr("density." + MenuLook.options().density)), () -> MenuLook.options().density = (MenuLook.options().density + 1) % 3);
        y += row();
        option(left, y, column, "particles", () -> tr("shape", tr("shape." + MenuLook.options().shape)), () -> MenuLook.options().shape = (MenuLook.options().shape + 1) % 3);
        option(right, y, column, "shade", () -> tr("shade", tr("shade." + MenuLook.options().shade)), () -> MenuLook.options().shade = (MenuLook.options().shade + 1) % 3);
        y += row();
        option(left, y, column * 2 + gap, "inventory", () -> flag("frames", MenuLook.options().frames), () -> MenuLook.options().frames = !MenuLook.options().frames);
        y += row();
        addRenderableWidget(new ArtButton(left, y, column, row() - 3, tr("reset"), "reset", false, b -> {
            MenuLook.reset();
            saved = MenuLook.save();
            rebuildWidgets();
        }));
        addRenderableWidget(new ArtButton(right, y, column, row() - 3, Component.translatable("gui.done"), "done", false, b -> onClose()));
    }

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        if (MenuLook.active(this) && MenuLook.options().enabled && Minecraft.getInstance().level == null) MenuLook.drawStatic(g);
        else super.extractBackground(g, mouseX, mouseY, delta);
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        int left = width / 2 - column() - 10, right = width / 2 + column() + 10;
        int panelY = Math.max(1, top() - 25), panelEnd = Math.min(height - 2, top() + 7 * row() + 5);
        g.fill(left + 3, panelY, right - 3, panelEnd, 0xD415202A);
        g.fill(left, panelY + 3, right, panelEnd - 3, 0xD415202A);
        g.fill(left + 4, panelY, right - 4, panelY + 1, 0xC5D6A679);
        g.fill(left + 4, panelEnd - 1, right - 4, panelEnd, 0x997B8A96);
        String titleText = getTitle().getString();
        int titleX = width / 2 - font.width(titleText) / 2;
        if (MenuLook.options().icons) MenuLook.drawIcon(g, "brush", titleX - 18, panelY + 3, 14, false);
        g.text(font, titleText, titleX, panelY + 5, 0xFFF9E5BB);
        String description = tr("hint").getString();
        if (font.width(description) < right - left - 12) {
            g.text(font, description, width / 2 - font.width(description) / 2, panelY + 15, 0xFFD4DCE4);
        }
        if (!saved) {
            String error = tr("save_error").getString();
            g.text(font, error, width / 2 - font.width(error) / 2, height - 10, 0xFFFFAAAA);
        }
        super.extractRenderState(g, mouseX, mouseY, delta);
    }

    @Override
    public void onClose() {
        Minecraft.getInstance().gui.setScreen(parent);
    }
}
