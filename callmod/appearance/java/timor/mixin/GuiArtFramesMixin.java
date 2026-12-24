package timor.mixin;

import timor.GameFrames;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/** Substitute static native sprite IDs only, preserving item renderers and interactions. */
@Mixin(GuiGraphicsExtractor.class)
public abstract class GuiArtFramesMixin {
    @ModifyVariable(method = "blitSprite(Lcom/mojang/blaze3d/pipeline/RenderPipeline;Lnet/minecraft/resources/Identifier;IIIII)V",
        at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private Identifier timor$themeSprite(Identifier id) {
        return GameFrames.choose(id);
    }
    @ModifyVariable(method = "blit(Lcom/mojang/blaze3d/pipeline/RenderPipeline;Lnet/minecraft/resources/Identifier;IIFFIIII)V",
        at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private Identifier timor$themeInventory(Identifier id) {
        return GameFrames.chooseTexture(id);
    }
}
