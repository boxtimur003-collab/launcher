package timor;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.Tooltip;
import net.minecraft.network.chat.Component;

/** Input, focus and narration remain native; only our own button contents are styled. */
final class ArtButton extends Button {
    private final String icon;
    private final boolean square;

    ArtButton(int x, int y, int w, int h, Component text, String icon, boolean square, OnPress action) {
        super(x, y, w, h, text, action, DEFAULT_NARRATION);
        this.icon = icon;
        this.square = square;
        setTooltip(Tooltip.create(text));
    }

    @Override
    public void setMessage(Component message) {
        super.setMessage(message);
        setTooltip(Tooltip.create(message));
    }

    @Override
    protected void extractContents(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        int x = getX(), y = getY(), w = getWidth(), h = getHeight();
        boolean highlighted = isHovered() || isFocused();
        int fill = highlighted ? 0xD43B4656 : 0xDB192731;
        int line = highlighted ? 0xFFDCB785 : 0x886E8291;
        if (!active) { fill = 0xAA202A34; line = 0x666E8291; }
        g.fill(x + 2, y, x + w - 2, y + h, fill);
        g.fill(x, y + 2, x + w, y + h - 2, fill);
        g.fill(x + 2, y, x + w - 2, y + 1, line);
        g.fill(x + 2, y + h - 1, x + w - 2, y + h, line);
        g.fill(x, y + 2, x + 1, y + h - 2, line);
        g.fill(x + w - 1, y + 2, x + w, y + h - 2, line);
        if (square) {
            MenuLook.drawIcon(g, icon, x + 2, y + 2, Math.min(w, h) - 4, highlighted && Minecraft.getInstance().level == null);
            return;
        }
        int size = Math.min(20, h - 5);
        var font = Minecraft.getInstance().font;
        int textX = x + 6;
        if (MenuLook.options().icons && w >= 76) {
            MenuLook.drawIcon(g, icon, x + 4, y + (h - size) / 2, size, highlighted && Minecraft.getInstance().level == null);
            textX = x + size + 8;
        }
        String text = getMessage().getString();
        int available = Math.max(0, x + w - textX - 4);
        if (font.width(text) > available && available > font.width("…")) {
            int end = text.length();
            while (end > 0 && font.width(text.substring(0, end) + "…") > available) end--;
            text = text.substring(0, end) + "…";
        }
        if (available > 0) g.text(font, text, textX, y + (h - 8) / 2, active ? 0xFFF7F5E9 : 0xFFB4B7BF);
    }
}
