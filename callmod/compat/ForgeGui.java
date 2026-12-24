package timor;

import net.minecraft.resources.ResourceLocation;
import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.client.event.AddGuiOverlayLayersEvent;
import net.minecraftforge.client.event.RegisterKeyMappingsEvent;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.javafmlmod.FMLJavaModLoadingContext;
import net.minecraftforge.fml.loading.FMLEnvironment;

/** Forge 1.20.6–1.21.4: layered HUD and conventional mod event bus. */
@Mod("timorcall")
public class CallForge {
    public CallForge() {
        if(FMLEnvironment.dist==Dist.CLIENT)Client.init();
    }
    private static final class Client {
        static void init(){
            Panel panel=new Panel();
            var bus=FMLJavaModLoadingContext.get().getModEventBus();
            bus.addListener((RegisterKeyMappingsEvent event)->{
                event.register(panel.key);event.register(panel.micKey);event.register(panel.camKey);
            });
            MinecraftForge.EVENT_BUS.addListener((TickEvent.ClientTickEvent.Post event)->panel.tick());
            bus.addListener((AddGuiOverlayLayersEvent event)->event.getLayeredDraw().add(ResourceLocation.fromNamespaceAndPath("timorcall","panel"),(g,delta)->panel.draw(g)));
        }
    }
}
