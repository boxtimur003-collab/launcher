package timor.mixin;

import timor.MenuLook;

import java.util.List;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Renderable;
import net.minecraft.client.gui.components.events.GuiEventListener;
import net.minecraft.client.gui.narration.NarratableEntry;
import net.minecraft.client.gui.screens.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Replace/draw only a background stratum; items, tooltips, clicks and vanilla widgets are untouched. */
@Mixin(Screen.class)
public abstract class ScreenLookMixin {
    @Shadow public abstract List<? extends GuiEventListener> children();
    @Shadow protected abstract <T extends GuiEventListener & Renderable & NarratableEntry> T addRenderableWidget(T widget);

    // Vanilla title draws its panorama from extractRenderState, not extractBackground.
    @Inject(method = "extractPanorama", at = @At("HEAD"), cancellable = true)
    private void timor$panorama(GuiGraphicsExtractor g, float delta, CallbackInfo ci) {
        if (MenuLook.title((Screen)(Object)this)) {
            MenuLook.drawTitle(g);
            ci.cancel();
        }
    }

    // Only explicit world and server selection screens, never inventory or loading.
    @Inject(method = "extractBackground", at = @At("RETURN"))
    private void timor$background(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta, CallbackInfo ci) {
        if (MenuLook.base((Screen)(Object)this)) MenuLook.drawStatic(g);
    }

    @Inject(method = "extractRenderState", at = @At("RETURN"))
    private void timor$icons(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta, CallbackInfo ci) {
        MenuLook.decorate((Screen)(Object)this, g);
    }

    @Inject(method = "init(II)V", at = @At("RETURN"))
    private void timor$init(int width, int height, CallbackInfo ci) {
        timor$addEntry();
    }

    @Inject(method = "rebuildWidgets", at = @At("RETURN"))
    private void timor$rebuilt(CallbackInfo ci) {
        timor$addEntry();
    }

    @Unique
    private void timor$addEntry() {
        Screen screen = (Screen)(Object)this;
        if (!MenuLook.hasEntry(screen)) return;
        for (GuiEventListener widget : children()) {
            if (widget instanceof AbstractWidget w && w.getMessage().equals(MenuLook.entryLabel())) return;
        }
        addRenderableWidget(MenuLook.entry(screen));
    }
}
