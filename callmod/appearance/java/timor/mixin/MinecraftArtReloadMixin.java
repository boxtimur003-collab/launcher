package timor.mixin;

import java.util.concurrent.CompletableFuture;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import timor.GameFrames;

@Mixin(Minecraft.class)
public abstract class MinecraftArtReloadMixin {
    @Inject(method = "reloadResourcePacks()Ljava/util/concurrent/CompletableFuture;", at = @At("RETURN"))
    private void timor$invalidateFrames(CallbackInfoReturnable<CompletableFuture<Void>> cir) {
        GameFrames.invalidate();
        if (cir.getReturnValue() != null) {
            cir.getReturnValue().whenComplete((value, error) -> GameFrames.invalidate());
        }
    }
}
