package timor;

import net.minecraft.resources.Identifier;
import net.minecraftforge.client.event.AddGuiOverlayLayersEvent;
import net.minecraftforge.fml.common.Mod;

@Mod("timorcall")
public class CallForge {
    public CallForge() {
        Panel panel = new Panel();
        AddGuiOverlayLayersEvent.BUS.addListener(event -> {
            event.getLayeredDraw().add(Identifier.fromNamespaceAndPath("timorcall", "panel"), (g, delta) -> panel.draw(g));
        });
    }
}
