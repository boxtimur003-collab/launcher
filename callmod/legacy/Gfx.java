package timor;

import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiComponent;

/**
 * Для Minecraft 1.19.x: там ещё нет GuiGraphics, рисуют через PoseStack.
 * Класс повторяет те вызовы GuiGraphics, которыми пользуется Panel, поэтому сам Panel почти не меняется.
 */
final class Gfx {
    private final PoseStack ps;

    Gfx(PoseStack ps) {
        this.ps = ps;
    }

    Gfx pose() {
        return this;
    }

    void pushMatrix() {
        ps.pushPose();
    }

    void popMatrix() {
        ps.popPose();
    }

    void scale(float x, float y) {
        ps.scale(x, y, 1f);
    }

    void fill(int x1, int y1, int x2, int y2, int color) {
        GuiComponent.fill(ps, x1, y1, x2, y2, color);
    }

    void text(Font font, String s, int x, int y, int color) {
        font.drawShadow(ps, s, (float) x, (float) y, color);
    }

    int guiWidth() {
        return Minecraft.getInstance().getWindow().getGuiScaledWidth();
    }

    int guiHeight() {
        return Minecraft.getInstance().getWindow().getGuiScaledHeight();
    }
}
