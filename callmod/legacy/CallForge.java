package timor;

import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.client.event.RegisterGuiOverlaysEvent;
import net.minecraftforge.client.event.RegisterKeyMappingsEvent;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.fml.ModLoadingContext;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.IExtensionPoint;
import net.minecraftforge.fml.javafmlmod.FMLJavaModLoadingContext;
import net.minecraftforge.fml.loading.FMLEnvironment;
import net.minecraftforge.network.NetworkConstants;

/** Forge 43.x, Minecraft 1.19.2. */
@Mod("timorcall")
public class CallForge {
    public CallForge() {
        // мод только клиентский: сервер без него не должен считать клиента «несовместимым»
        ModLoadingContext.get().registerExtensionPoint(IExtensionPoint.DisplayTest.class,
                () -> new IExtensionPoint.DisplayTest(() -> NetworkConstants.IGNORESERVERONLY, (a, b) -> true));
        if (FMLEnvironment.dist == Dist.CLIENT) Client.init();
    }

    /** Отдельный класс, чтобы на сервере классы Minecraft-клиента вообще не загружались. */
    private static final class Client {
        static void init() {
            Panel panel = new Panel();
            FMLJavaModLoadingContext.get().getModEventBus().addListener((RegisterKeyMappingsEvent e) -> {
                e.register(panel.key);
                e.register(panel.micKey);
                e.register(panel.camKey);
            });
            FMLJavaModLoadingContext.get().getModEventBus().addListener((RegisterGuiOverlaysEvent e) ->
                    e.registerAboveAll("panel", (gui, ps, partialTick, width, height) -> panel.draw(new Gfx(ps))));
            MinecraftForge.EVENT_BUS.addListener((TickEvent.ClientTickEvent e) -> {
                if (e.phase == TickEvent.Phase.END) panel.tick();
            });
        }
    }
}
