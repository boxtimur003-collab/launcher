package timor;

import com.google.gson.Gson;
import java.net.ServerSocket;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.LinkedHashMap;
import java.util.Map;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;

/** Local-only reporting of the real game state, not inferred from potentially stale log lines. */
final class WorldBridge {
    private static final Gson JSON = new Gson();
    private long lastReported;
    private String lastCommand = "";
    private Object lastIntegrated;
    private String session = "";

    /** Unique for the actual loaded integrated-server object, not just its display name. */
    String session(Minecraft mc) {
        Object current = mc.getSingleplayerServer();
        if (lastIntegrated != current) {
            lastIntegrated = current;
            session = current == null ? "" : java.util.UUID.randomUUID().toString();
        }
        return session;
    }

    String worldName(Minecraft mc) {
        var integrated = mc.getSingleplayerServer();
        if (integrated == null) return "";
        String name = integrated.getWorldData().getLevelName().trim();
        return name.length() > 40 ? name.substring(0, 40) : name;
    }

    String display(Minecraft mc) {
        var integrated = mc.getSingleplayerServer();
        if (integrated != null) return worldName(mc);
        var server = mc.getCurrentServer();
        return server != null ? server.ip : "Minecraft";
    }

    void report(Minecraft mc) {
        long now = System.currentTimeMillis();
        if (now - lastReported < 1000) return;
        lastReported = now;
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("at", now);
        var local = mc.getSingleplayerServer();
        var remote = mc.getCurrentServer();
        if (mc.level == null) { status.put("where", mc.gui.screen() instanceof JoinMultiplayerScreen ? "servers" : "menu"); session(mc); }
        else if (local != null) {
            status.put("where", local.isPublished() ? "lan" : "single");
            status.put("world", worldName(mc));
            status.put("session", session(mc));
            if (local.isPublished()) status.put("lanPort", local.getPort());
        } else if (remote != null) {
            status.put("where", "server");
            status.put("server", remote.ip);
        } else status.put("where", "menu");
        try {
            Path file = mc.gameDirectory.toPath().resolve("timor-activity.json");
            Path temp = file.resolveSibling("timor-activity.json.tmp");
            Files.writeString(temp, JSON.toJson(status));
            Files.move(temp, file, StandardCopyOption.REPLACE_EXISTING);
        } catch (Exception ignored) {
            // The launcher will retain log-based detection if the game folder is read-only.
        }
    }

    /** Called on the client tick, AFTER the owner clicks Open in Minecraft or the launcher. */
    String open(Minecraft mc, Panel.WorldRequest request) {
        if (request == null || !request.open || request.id == null || request.id.equals(lastCommand)) return null;
        long now = System.currentTimeMillis();
        if (request.at < now - 10000 || request.at > now + 1000) return null;
        if (mc.level == null || mc.getSingleplayerServer() == null || !worldName(mc).equals(request.world) || !session(mc).equals(request.session)) return null;
        lastCommand = request.id;
        return openLocal(mc, request.world, request.session) ? "ok" : "error";
    }

    /** Only an explicit button click in our screen can call this local publishing method.
     * Keeps the same native LAN API and world/session guard as accepted incoming requests. */
    boolean openLocal(Minecraft mc, String expectedWorld, String expectedSession) {
        if (mc.level == null || mc.getSingleplayerServer() == null ||
            expectedSession == null || expectedSession.isEmpty() ||
            !worldName(mc).equals(expectedWorld) || !session(mc).equals(expectedSession)) return false;
        try {
            var server = mc.getSingleplayerServer();
            if (server.isPublished()) return true;
            int port;
            try (ServerSocket socket = new ServerSocket(0)) {
                port = socket.getLocalPort();
            }
            // Native LAN only; never modify a router, expose a public IP, or grant cheats.
            if (server.publishServer(null, false, port)) {
                lastReported = 0;
                report(mc);
                return true;
            }
        } catch (Exception ignored) {
        }
        return false;
    }
}
