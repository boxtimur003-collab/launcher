package timor;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

/** Пустой экран, который освобождает мышь. Всё рисует и обрабатывает Panel. */
class PhoneScreen extends Screen {
    private final Panel panel;
    private final Screen parent;

    PhoneScreen(Panel panel, Screen parent) {
        super(Component.literal("Timor · Связь"));
        this.panel = panel;
        this.parent = parent;
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        super.extractRenderState(g, mouseX, mouseY, delta);
        // в мире окно уже рисует HUD
        if (Minecraft.getInstance().level == null) panel.draw(g);
    }

    // без этого игра размывает и затемняет всё под экраном, включая окно звонка в мире
    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        if (Minecraft.getInstance().level == null) super.extractBackground(g, mouseX, mouseY, delta);
    }

    @Override
    public void onClose() {
        Minecraft mc = Minecraft.getInstance();
        mc.gui.setScreen(parent);
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }
}
