package timor;

import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

/** Пустой экран, который освобождает мышь (версия для 1.19.x). Всё рисует и обрабатывает Panel. */
class PhoneScreen extends Screen {
    private final Panel panel;
    private final Screen parent;

    PhoneScreen(Panel panel, Screen parent) {
        super(Component.literal("Timor · Связь"));
        this.panel = panel;
        this.parent = parent;
    }

    @Override
    public void render(PoseStack ps, int mouseX, int mouseY, float delta) {
        super.render(ps, mouseX, mouseY, delta);
        // в мире окно уже рисует HUD
        if (Minecraft.getInstance().level == null) panel.draw(new Gfx(ps));
    }

    // без этого игра затемняет всё под экраном, включая окно звонка в мире
    @Override
    public void renderBackground(PoseStack ps) {
        if (Minecraft.getInstance().level == null) super.renderBackground(ps);
    }

    @Override
    public void onClose() {
        Minecraft.getInstance().setScreen(parent);
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }
}
