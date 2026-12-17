package timor;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.minecraft.resources.Identifier;

public class CallHud implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        Panel panel = new Panel();
        KeyMappingHelper.registerKeyMapping(panel.key);
        KeyMappingHelper.registerKeyMapping(panel.micKey);
        KeyMappingHelper.registerKeyMapping(panel.camKey);
        // тик идёт и в главном меню, а не только в мире
        ClientTickEvents.END_CLIENT_TICK.register(client -> panel.tick());
        HudElementRegistry.addLast(Identifier.fromNamespaceAndPath("timorcall", "panel"), (g/*DELTA*/) -> panel.draw(g));
    }
}
