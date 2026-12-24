package timor;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback;

/** Minecraft 1.20–1.21.8: GuiGraphics HUD callback; second parameter changed to DeltaTracker. */
public class CallHud implements ClientModInitializer {
    @Override public void onInitializeClient() {
        Panel panel = new Panel();
        KeyBindingHelper.registerKeyBinding(panel.key);
        KeyBindingHelper.registerKeyBinding(panel.micKey);
        KeyBindingHelper.registerKeyBinding(panel.camKey);
        ClientTickEvents.END_CLIENT_TICK.register(client -> panel.tick());
        HudRenderCallback.EVENT.register((graphics, delta) -> panel.draw(graphics));
    }
}
