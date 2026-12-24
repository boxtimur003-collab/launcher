package timor;

import net.minecraft.resources.ResourceLocation;
import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.client.event.AddGuiOverlayLayersEvent;
import net.minecraftforge.client.event.RegisterKeyMappingsEvent;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.javafmlmod.FMLJavaModLoadingContext;
import net.minecraftforge.fml.loading.FMLEnvironment;

/** Forge 1.21.8: typed event buses. */
@Mod("timorcall")
public class CallForge {
    public CallForge() {
        if(FMLEnvironment.dist==Dist.CLIENT)Client.init();
    }
    private static final class Client {
        static void init(){
            Panel panel=new Panel();
            var group=FMLJavaModLoadingContext.get().getModBusGroup();
            RegisterKeyMappingsEvent.getBus(group).addListener(event->{
                event.register(panel.key);event.register(panel.micKey);event.register(panel.camKey);
            });
            TickEvent.ClientTickEvent.Post.BUS.addListener(event->panel.tick());
            AddGuiOverlayLayersEvent.getBus(group).addListener(event->event.getLayeredDraw().add(ResourceLocation.fromNamespaceAndPath("timorcall","panel"),(g,delta)->panel.draw(g)));
        }
    }
}
