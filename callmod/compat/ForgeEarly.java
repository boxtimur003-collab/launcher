package timor;

import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.client.ClientRegistry;
import net.minecraftforge.client.event.RenderGameOverlayEvent;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.fml.ModLoadingContext;
import net.minecraftforge.fml.IExtensionPoint;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.event.lifecycle.FMLClientSetupEvent;
import net.minecraftforge.fml.javafmlmod.FMLJavaModLoadingContext;
import net.minecraftforge.fml.loading.FMLEnvironment;
import net.minecraftforge.network.NetworkConstants;

/** Forge 1.17/1.18: register the physical keyboard binding and one HUD draw per frame. */
@Mod("timorcall")
public class CallForge {
    public CallForge() {
        ModLoadingContext.get().registerExtensionPoint(IExtensionPoint.DisplayTest.class,
            () -> new IExtensionPoint.DisplayTest(() -> NetworkConstants.IGNORESERVERONLY, (a,b) -> true));
        if(FMLEnvironment.dist==Dist.CLIENT)Client.init();
    }
    private static final class Client {
        static void init() {
            Panel panel=new Panel();
            FMLJavaModLoadingContext.get().getModEventBus().addListener((FMLClientSetupEvent event)->event.enqueueWork(()->{
                ClientRegistry.registerKeyBinding(panel.key);
                ClientRegistry.registerKeyBinding(panel.micKey);
                ClientRegistry.registerKeyBinding(panel.camKey);
            }));
            MinecraftForge.EVENT_BUS.addListener((TickEvent.ClientTickEvent event)->{
                if(event.phase==TickEvent.Phase.END)panel.tick();
            });
            MinecraftForge.EVENT_BUS.addListener((RenderGameOverlayEvent.Post event)->{
                if(event.getType()==RenderGameOverlayEvent.ElementType.ALL)panel.draw(new Gfx(event.getMatrixStack()));
            });
        }
    }
}
