package timor;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.minecraft.resources.Identifier;

public class CallHud implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        Panel panel = new Panel();
        HudElementRegistry.addLast(Identifier.fromNamespaceAndPath("timorcall", "panel"), (g/*DELTA*/) -> panel.draw(g));
    }
}
