package timor;

import java.util.function.Supplier;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

/** Native widgets preserve narration, keyboard focus, controller/mod accessibility and ESC. */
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

    private Button option(int x, int y, int width, Supplier<Component> label, Runnable change) {
        return addRenderableWidget(Button.builder(label.get(), b -> {
            change.run();
            saved = MenuLook.save();
            b.setMessage(label.get());
        }).bounds(x, y, width, 20).build());
    }

    @Override
    protected void init() {
        int gap = 6, column = Math.max(70, Math.min(175, (width - 22 - gap) / 2));
        int left = width / 2 - column - gap / 2, right = width / 2 + gap / 2;
        int y = top();
        option(left, y, column, () -> flag("enabled", MenuLook.options().enabled), () -> MenuLook.options().enabled = !MenuLook.options().enabled);
        option(right, y, column, () -> flag("animation", MenuLook.options().animated), () -> MenuLook.options().animated = !MenuLook.options().animated);
        y += 24;
        option(left, y, column, () -> flag("title", MenuLook.options().title), () -> MenuLook.options().title = !MenuLook.options().title);
        option(right, y, column, () -> flag("pause", MenuLook.options().pause), () -> MenuLook.options().pause = !MenuLook.options().pause);
        y += 24;
        option(left, y, column, () -> flag("inventory", MenuLook.options().inventory), () -> MenuLook.options().inventory = !MenuLook.options().inventory);
        option(right, y, column, () -> flag("menus", MenuLook.options().menus), () -> MenuLook.options().menus = !MenuLook.options().menus);
        y += 24;
        option(left, y, column, () -> tr("density", tr("density." + MenuLook.options().density)), () -> MenuLook.options().density = (MenuLook.options().density + 1) % 3);
        option(right, y, column, () -> tr("shape", tr("shape." + MenuLook.options().shape)), () -> MenuLook.options().shape = (MenuLook.options().shape + 1) % 3);
        y += 24;
        option(left, y, column, () -> tr("shade", tr("shade." + MenuLook.options().shade)), () -> MenuLook.options().shade = (MenuLook.options().shade + 1) % 3);
        addRenderableWidget(Button.builder(tr("reset"), b -> {
            MenuLook.reset();
            saved = MenuLook.save();
            // The screen rebuild will refresh every label without replacing the active screen.
            rebuildWidgets();
        }).bounds(right, y, column, 20).build());
        y += 28;
        addRenderableWidget(Button.builder(Component.translatable("gui.done"), b -> onClose())
            .bounds(left, y, column * 2 + gap, 20).build());
    }

    private int top() {
        return Math.max(31, (height - 150) / 2);
    }

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        if (MenuLook.options().enabled) MenuLook.draw(g);
        else super.extractBackground(g, mouseX, mouseY, delta);
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        String titleText = getTitle().getString();
        g.text(font, titleText, width / 2 - font.width(titleText) / 2, top() - 23, 0xFFFFFFFF);
        String description = tr("hint").getString();
        if (font.width(description) < width - 12) {
            g.text(font, description, width / 2 - font.width(description) / 2, top() - 11, 0xFFC7D0DC);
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
