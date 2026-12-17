package timor;

import net.minecraft.resources.Identifier;
import net.minecraftforge.client.event.AddGuiOverlayLayersEvent;
import net.minecraftforge.client.event.RegisterKeyMappingsEvent;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.fml.common.Mod;

@Mod("timorcall")
public class CallForge {
    public CallForge() {
        Panel panel = new Panel();
        RegisterKeyMappingsEvent.BUS.addListener(event -> {
            event.register(panel.key);
            event.register(panel.micKey);
            event.register(panel.camKey);
        });
        TickEvent.ClientTickEvent.Post.BUS.addListener(event -> {
            panel.tick();
        });
        AddGuiOverlayLayersEvent.BUS.addListener(event -> {
            event.getLayeredDraw().add(Identifier.fromNamespaceAndPath("timorcall", "panel"), (g, delta) -> panel.draw(g));
        });
    }
}
