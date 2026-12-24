package timor.mixin;

import com.mojang.blaze3d.platform.FramerateLimitTracker;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import timor.MenuLook;

/** Cap only the animated title menu, respecting lower native/AFK limits. Never changes game settings. */
@Mixin(FramerateLimitTracker.class)
public abstract class TitleFpsMixin {
    @Inject(method = "getFramerateLimit()I", at = @At("RETURN"), cancellable = true)
    private void timor$capTitle(CallbackInfoReturnable<Integer> cir) {
        if (MenuLook.titleAnimation()) cir.setReturnValue(Math.min(cir.getReturnValueI(), 30));
    }
}
