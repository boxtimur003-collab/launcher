package timor.mixin;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.Renderable;
import net.minecraft.client.gui.components.events.GuiEventListener;
import net.minecraft.client.gui.narration.NarratableEntry;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import timor.LanScreen;

/** Replace only the local vanilla pause-menu LAN action, leaving other mod controls intact. */
@Mixin(Screen.class)
public abstract class LanPauseMixin {
    @Shadow public abstract List<? extends GuiEventListener> children();
    @Shadow protected abstract <T extends GuiEventListener & Renderable & NarratableEntry> T addRenderableWidget(T widget);
    @Shadow protected abstract void removeWidget(GuiEventListener widget);
    @Inject(method="init(II)V",at=@At("RETURN"))
    private void timor$lanEntry(int width,int height,CallbackInfo ci){timor$replaceLan();}
    @Inject(method="rebuildWidgets",at=@At("RETURN"))
    private void timor$lanRebuilt(CallbackInfo ci){timor$replaceLan();}
    @Unique private void timor$replaceLan(){
        Screen screen=(Screen)(Object)this;
        if(!(screen instanceof PauseScreen)||!LanScreen.available())return;
        for(GuiEventListener child:new ArrayList<>(children())){
            if(!(child instanceof AbstractWidget button) || button.getClass()!=Button.class)continue;
            Component label=button.getMessage();
            if(!label.equals(Component.translatable("menu.shareToLan")) &&
               !label.equals(Component.translatable("menu.multiplayerOptions.button")) &&
               !label.equals(Component.translatable("menu.multiplayer")))continue;
            int x=button.getX(), y=button.getY(), w=button.getWidth(),h=button.getHeight();
            removeWidget(button);
            addRenderableWidget(Button.builder(Component.translatable("menu.shareToLan"),b->LanScreen.openFromPause(screen)).bounds(x,y,w,h).build());
            return;
        }
    }
}
