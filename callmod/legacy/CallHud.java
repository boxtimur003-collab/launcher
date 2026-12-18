package timor;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback;

/** Fabric, Minecraft 1.19.x. */
public class CallHud implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        Panel panel = new Panel();
        KeyBindingHelper.registerKeyBinding(panel.key);
        KeyBindingHelper.registerKeyBinding(panel.micKey);
        KeyBindingHelper.registerKeyBinding(panel.camKey);
        // тик идёт и в главном меню, а не только в мире
        ClientTickEvents.END_CLIENT_TICK.register(client -> panel.tick());
        HudRenderCallback.EVENT.register((ps, delta) -> panel.draw(new Gfx(ps)));
    }
}
