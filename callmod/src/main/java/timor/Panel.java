package timor;

import com.google.gson.Gson;
import com.mojang.blaze3d.platform.InputConstants;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.ChatScreen;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.resources.Identifier;
import net.minecraft.sounds.SoundSource;

/** Плавающее окно голосового чата. Мышь опрашиваем сами, поэтому оно кликается и поверх чата. */
class Panel {
    static class Person { String name, av; boolean speaking; }
    static class Friend { String id, name, av; boolean online, desktop; }
    static class Room { String id, name; int count; }
    static class WorldRequest { String id, friendId, name, world, session; long at; boolean open; }
    static class HostState { String world, session; boolean ready; String[] selectedIds; }
    static class HostFeedback { String session, friendId, message; long at; }
    static class Call { WorldRequest worldRequest; HostState worldHost; HostFeedback worldHostFeedback; long at; String size, incoming, incomingKey, outgoing, label, videoGeneration, videoKind; double x, y; boolean muted, deafened, camera, video, videoRemote, ringing, connected; Person[] people; Friend[] friends; Room[] rooms; }

    private static Panel singleton;
    Panel() { singleton = this; }
    static Panel current() { return singleton; }

    private static final Path DIR = Path.of(System.getProperty("user.home"), ".timorlauncher");
    private static final int BG = 0xEE1C2030, CARD = 0xFF2A2F42, ACCENT = 0xFF6C5CE7, GREEN = 0xFF2EBD6B, RED = 0xFFE5484D, WHITE = 0xFFFFFFFF, GRAY = 0xFF9AA0B4;
    private static final int[] COLORS = {0xFF5B7CFA, 0xFFE0705A, 0xFF3BA776, 0xFFB565C9, 0xFFD89A2B, 0xFF2FA4B8};
    private static final int W = SocialLook.WIDTH, H = SocialLook.HEIGHT;
    private static final KeyMapping.Category GROUP = KeyMapping.Category.register(Identifier.fromNamespaceAndPath("timorcall", "main"));

    final KeyMapping key = new KeyMapping("key.timorcall.menu", InputConstants.Type.KEYSYM, InputConstants.KEY_M, GROUP);
    final KeyMapping micKey = new KeyMapping("key.timorcall.mic", InputConstants.Type.KEYSYM, InputConstants.KEY_N, GROUP);
    final KeyMapping camKey = new KeyMapping("key.timorcall.camera", InputConstants.Type.KEYSYM, InputConstants.KEY_B, GROUP);

    /** Настройки мода: хранятся рядом с остальными файлами лаунчера. */
    static class Cfg { boolean on = true, bar = true, ring = true, showCameraPreview = true, showScreenPreview = true; int theme = 0, scale = 100; float barX = -1, barY = -1, miniX = -1, miniY = -1; }
    private static final int[] BGS = {0xEE1C2030, 0xEE302054, 0xEE132A45, 0xEE1D3320};
    private static final int[] ENDS = {0xEE38445A, 0xEE72387B, 0xEE136B82, 0xEE427044};
    private static final int[] ACCENTS = {0xFF3D63F0, 0xFF8B4FE0, 0xFF2387C9, 0xFF4C9A3B};
    private final Cfg cfg = load();
    private final WorldBridge world = new WorldBridge();
    private String answeredWorld = "";
    private static final SoundSource INTERFACE_SOUND = java.util.Arrays.stream(SoundSource.values())
        .filter(source -> "ui".equals(source.getName())).findFirst().orElse(null);
    private String answeredCall = "";
    private long answeredAt;
    private final CallAlertSound alerts = new CallAlertSound(DIR);
    private Room ask;

    private static Cfg load() {
        try {
            Cfg c = new Gson().fromJson(Files.readString(DIR.resolve("mod.json")), Cfg.class);
            if (c != null) {
                c.theme = Math.floorMod(c.theme, BGS.length);
                c.scale = Math.max(50, Math.min(150, c.scale));
                if (c.barX > 1 || c.barY > 1 || c.miniX > 1 || c.miniY > 1) c.barX = c.barY = c.miniX = c.miniY = -1;
                return c;
            }
        } catch (Exception ignored) {
        }
        return new Cfg();
    }

    private void save() {
        try {
            Files.createDirectories(DIR);
            Files.writeString(DIR.resolve("mod.json"), new Gson().toJson(cfg));
        } catch (Exception ignored) {
        }
    }

    private Call call;
    private long readAt, since;
    private int tab, page, wx = -1, wy, grabX, grabY, mx, my, drag, dragDX, dragDY;
    private boolean wasDown, click, live, dragging;
    private boolean mediaSettings;
    private boolean focusPanel, activateFocus;
    private int focusIndex, focusCount, focusCursor, sliderDelta;
    private final boolean[] navHeld = new boolean[7];

    private boolean keyDown(int code) {
        return code > 0 && InputConstants.isKeyDown(Minecraft.getInstance().getWindow(), code);
    }

    private boolean navTap(int code, int i) {
        boolean down = keyDown(code), tap = down && !navHeld[i];
        navHeld[i] = down;
        return tap;
    }

    private void navigation(boolean phone) {
        boolean tabbed=navTap(InputConstants.KEY_TAB,0);
        boolean up=navTap(InputConstants.KEY_UP,1);
        boolean down=navTap(InputConstants.KEY_DOWN,2);
        boolean enter=navTap(InputConstants.KEY_RETURN,3);
        boolean space=navTap(InputConstants.KEY_SPACE,4);
        boolean left=navTap(InputConstants.KEY_LEFT,5);
        boolean right=navTap(InputConstants.KEY_RIGHT,6);
        if (!phone) { activateFocus=false; sliderDelta=0; return; }
        boolean shift=keyDown(InputConstants.KEY_LSHIFT)||keyDown(InputConstants.KEY_RSHIFT);
        if (up || (tabbed && shift)) focusIndex=SocialLook.wrapFocus(focusIndex-1,focusCount);
        if (down || (tabbed && !shift)) focusIndex=SocialLook.wrapFocus(focusIndex+1,focusCount);
        if (enter || space) activateFocus=true;
        if(left)sliderDelta=-5;
        if(right)sliderDelta=5;
    }

    private String menuKeyLabel() {
        // Existing custom mappings stay in Minecraft options; show the actual current binding.
        String binding=key.saveString();
        if (binding.equals("key.keyboard.m")) return "M / Ь";
        return key.getTranslatedKeyMessage().getString();
    }

    private boolean send(String action, String arg) {
        try {
            Path temp = Files.createTempFile(DIR, "cmd-", ".tmp");
            try {
                Files.writeString(temp, new Gson().toJson(Map.of("action", action, "arg", arg)));
                Files.move(temp, DIR.resolve("cmd.json"), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            } finally { Files.deleteIfExists(temp); }
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private void toggleCamera() {
        read();
        if (call != null && call.people != null) send("camera", call.at + ":" + (call.camera ? "off" : "on"));
    }

    private void openLauncher() {
        read();
        // An explicit button, never hovering, dragging, joining or remote media arrival.
        if (call != null && call.people != null) send("open-call", Long.toString(call.at));
    }

    String lanWorld(Minecraft mc) { return world.worldName(mc); }
    String lanSession(Minecraft mc) { return world.session(mc); }
    boolean openLan(Minecraft mc, String name, String session) { return world.openLocal(mc, name, session); }

    /** Friend roster is already restricted to accepted friendships by the local launcher. */
    Friend[] lanFriends() {
        read();
        return call == null || call.friends == null ? new Friend[0] : call.friends.clone();
    }

    boolean lanInviteReady(Minecraft mc) {
        read();
        HostState state = call == null ? null : call.worldHost;
        return mc.level != null && mc.getSingleplayerServer() != null &&
            state != null && state.ready && world.worldName(mc).equals(state.world) && world.session(mc).equals(state.session);
    }

    String[] lanSelected() {
        read();
        HostState state = call == null ? null : call.worldHost;
        return state == null || state.selectedIds == null ? new String[0] : state.selectedIds.clone();
    }

    boolean setLanAccess(Minecraft mc, java.util.Set<String> ids, String name, String session) {
        if (!lanInviteReady(mc) || ids.size() > 100 || !world.worldName(mc).equals(name) ||
            !world.session(mc).equals(session)) return false;
        java.util.Set<String> eligible = new java.util.HashSet<>();
        for (Friend friend : lanFriends()) if (friend != null && friend.desktop && friend.id != null) eligible.add(friend.id);
        if (!eligible.containsAll(ids)) return false;
        return send("world-set-access", new Gson().toJson(Map.of("friendIds", ids, "world", name, "session", session)));
    }

    String lanInviteFeedback(String session) {
        read();
        HostFeedback feedback = call == null ? null : call.worldHostFeedback;
        if (feedback == null || !session.equals(feedback.session) ||
            Math.abs(System.currentTimeMillis() - feedback.at) > 15000) return "";
        return feedback.message == null ? "" : feedback.message;
    }

    private void read() {
        if (System.currentTimeMillis() - readAt < 250) return;
        readAt = System.currentTimeMillis();
        try {
            call = new Gson().fromJson(Files.readString(DIR.resolve("call.json")), Call.class);
        } catch (Exception e) {
            // A partial bridge write is retried; stale data must still expire.
        }
        if (call != null && (System.currentTimeMillis() - call.at > 5000 || call.at - System.currentTimeMillis() > 5000)) call = null;
        if (call == null || call.incoming == null || !incomingIdentity().equals(answeredCall)) {
            answeredCall = ""; answeredAt = 0;
        }
        if (call == null || !call.video || !previewAllowed()) frame = null;
        if (call == null || call.people == null) since = 0;
        else if (since == 0) since = System.currentTimeMillis();
    }

    private final boolean[] held = new boolean[3];

    private boolean tapped(KeyMapping k, int i, boolean menu) {
        int code = InputConstants.getKey(k.saveString()).getValue();
        boolean down = k.saveString().startsWith("key.keyboard.") && keyDown(code);
        boolean result = menu && down && !held[i];
        held[i] = down;
        return result;
    }

    void tick() {
        read();
        boolean fresh = call != null;
        boolean outgoing = fresh && (call.outgoing != null || (call.label != null && call.label.startsWith("Звоним: ")));
        boolean incoming = fresh && call.incoming != null;
        boolean connected = fresh && (call.connected || (call.people != null && call.people.length > 1));
        Minecraft mc = Minecraft.getInstance();
        float master = mc.options.getSoundSourceVolume(SoundSource.MASTER);
        // Older versions have no separate interface slider; then master alone applies.
        float ui = INTERFACE_SOUND == null ? 1f : mc.options.getSoundSourceVolume(INTERFACE_SOUND);
        alerts.update(CallAlertSound.select(fresh, incoming && !answerPending() && (call.people == null || call.ringing), outgoing, connected),
            cfg.on && cfg.ring, CallAlertSound.interfaceVolume(master, ui));
        world.report(mc);
        WorldRequest request = call == null ? null : call.worldRequest;
        String result = world.open(mc, request);
        if (result != null) send("world-result", request.id + "|" + result);
        var screen = mc.gui.screen();
        // в меню игра не считает нажатия клавиш, там опрашиваем клавиатуру сами
        boolean menu = screen instanceof TitleScreen || screen instanceof PauseScreen
                || screen instanceof JoinMultiplayerScreen || screen instanceof PhoneScreen;
        navigation(screen instanceof PhoneScreen);
        boolean mic = tapped(micKey, 0, menu), cam = tapped(camKey, 1, menu), pressed = tapped(key, 2, menu);
        while (micKey.consumeClick()) mic = true;
        while (camKey.consumeClick()) cam = true;
        while (key.consumeClick()) pressed = true;
        if (mic && cfg.on) send("mute", "");
        if (cam && cfg.on) toggleCamera();
        if (pressed && screen instanceof PhoneScreen) screen.onClose();
        else if (pressed && (screen == null || menu)) {
            ask = null;
            tab = 0;
            mediaSettings = false;
            page = 0;
            focusIndex=0; focusCount=0; activateFocus=false; sliderDelta=0;
            mc.gui.setScreen(new PhoneScreen(this, screen));
        }
    }

    private static void box(GuiGraphicsExtractor g, int x, int y, int w, int h, int r, int color) {
        for (int j = 0; j < h; j++) {
            int edge = Math.min(j, h - 1 - j), cut = 0;
            if (edge < r) cut = r - (int) Math.round(Math.sqrt(r * r - (r - edge - 0.5) * (r - edge - 0.5)));
            g.fill(x + cut, y + j, x + w - cut, y + j + 1, color);
        }
    }

    /** Rounded, subtly shifting gradient; no extra texture or full-screen effect. */
    private static int blend(int a, int b, double t) {
        int c = 0;
        for (int shift = 0; shift <= 24; shift += 8)
            c |= (int) Math.round(((a >>> shift) & 255) * (1 - t) + ((b >>> shift) & 255) * t) << shift;
        return c;
    }

    private void paintTheme(GuiGraphicsExtractor g, int x, int y, int w, int h, int r) {
        double wave = .12 * Math.sin(System.nanoTime() / 2_500_000_000.0);
        // Graphics is only one short row per pixel, like the existing rounded box.
        for (int j = 0; j < h; j++) {
            int edge = Math.min(j, h - 1 - j), cut = 0;
            if (edge < r) cut = r - (int) Math.round(Math.sqrt(r * r - (r - edge - .5) * (r - edge - .5)));
            double t = Math.max(0, Math.min(1, (j + .5) / h + wave));
            g.fill(x + cut, y + j, x + w - cut, y + j + 1, blend(BGS[cfg.theme], ENDS[cfg.theme], t));
        }
    }

    private void text(GuiGraphicsExtractor g, String s, int x, int y, int color) {
        g.text(Minecraft.getInstance().font, s, x, y, color);
    }

    private void center(GuiGraphicsExtractor g, String s, int x, int y, int color) {
        text(g, s, x - Minecraft.getInstance().font.width(s) / 2, y, color);
    }

    private boolean over(int x, int y, int w, int h) {
        return live && mx >= x && my >= y && mx < x + w && my < y + h;
    }

    /** Один щелчок достаётся только одной кнопке. */
    private boolean hit(int x, int y, int w, int h) {
        if (!click || !over(x, y, w, h)) return false;
        click = false;
        return true;
    }

    private boolean button(GuiGraphicsExtractor g, String s, int x, int y, int w, int color) {
        box(g, x, y, w, 18, 7, over(x, y, w, 18) ? color | 0x00181818 : color);
        center(g, s, x + w / 2, y + 5, WHITE);
        return hit(x, y, w, 18);
    }

    private static String trim(String s,int width) {
        if(s==null)return "";
        var font=Minecraft.getInstance().font;
        if(font.width(s)<=width)return s;
        return font.plainSubstrByWidth(s,Math.max(1,width-font.width("…")))+"…";
    }

    private SocialLook.Palette palette() { return SocialLook.palette(cfg.theme); }

    /** Inset and raised 1px edges evoke blocks/slots without texture atlases, blur or large gradients. */
    private void tile(GuiGraphicsExtractor g,int x,int y,int w,int h,int fill,boolean raised) {
        var p=palette();
        g.fill(x,y,x+w,y+h,p.dark());
        g.fill(x+1,y+1,x+w-1,y+h-1,fill);
        int upper=raised?p.light():p.shade(), lower=raised?p.shade():p.light();
        g.fill(x+1,y+1,x+w-1,y+2,upper);
        g.fill(x+1,y+2,x+2,y+h-1,upper);
        g.fill(x+1,y+h-2,x+w-1,y+h-1,lower);
        g.fill(x+w-2,y+2,x+w-1,y+h-2,lower);
    }

    private void materialFrame(GuiGraphicsExtractor g,int x,int y) {
        var p=palette();
        g.fill(x+3,y+3,x+W+3,y+H+3,0x66000000);
        tile(g,x,y,W,H,p.panel(),true);
        tile(g,x+4,y+4,W-8,25,p.tile(),true);
        // Fixed small chips in the material edge; no random allocations or animated full-screen shader.
        for(int i=0;i<18;i++){
            int px=x+7+(i*37)%(W-14);
            int py=y+5+(i*11)%4;
            g.fill(px,py,px+2,py+1,(i%3==0)?p.light():p.shade());
        }
        g.fill(x+6,y+H-18,x+W-6,y+H-17,p.shade());
    }

    private boolean panelButton(GuiGraphicsExtractor g,String label,int x,int y,int w,int h,boolean selected,boolean danger) {
        var p=palette();
        int slot=focusCursor++;
        boolean focused=focusPanel&&slot==focusIndex;
        boolean hover=over(x,y,w,h);
        int fill=danger?0xFF71373B:(selected?SocialLook.lighten(p.tile(),17):p.tile());
        tile(g,x,y,w,h,hover?SocialLook.lighten(fill,13):fill,true);
        if(selected||focused) {
            int color=focused?WHITE:p.accent();
            g.fill(x+2,y+2,x+w-2,y+3,color);
            if(focused) {
                g.fill(x+2,y+h-3,x+w-2,y+h-2,color);
                g.fill(x+2,y+3,x+3,y+h-3,color);
                g.fill(x+w-3,y+3,x+w-2,y+h-3,color);
            }
        }
        center(g,trim(label,w-10),x+w/2,y+(h-8)/2,WHITE);
        if(hit(x,y,w,h)){
            if(focusPanel)focusIndex=slot;
            return true;
        }
        if(focused&&activateFocus){
            activateFocus=false;
            return true;
        }
        return false;
    }

    private void panelFooter(GuiGraphicsExtractor g,String message,int x,int y) {
        center(g,trim(message,W-18),x+W/2,y+H-12,palette().muted());
    }

    private void stateDot(GuiGraphicsExtractor g,int x,int y,int color) {
        g.fill(x+1,y,x+4,y+5,color);g.fill(x,y+1,x+5,y+4,color);
    }

    private final java.util.Map<String, int[]> pixCache = new java.util.HashMap<>();

    /** Аватарка 16×16 из лаунчера: по 6 символов hex на пиксель, 'z' — прозрачный. */
    private int[] pix(String av) {
        if (av == null || av.length() != 1536) return null;
        int[] r = pixCache.get(av);
        if (r != null) return r;
        r = new int[256];
        try {
            for (int i = 0; i < 256; i++) {
                String h = av.substring(i * 6, i * 6 + 6);
                r[i] = h.charAt(0) == 'z' ? -1 : Integer.parseInt(h, 16);
            }
        } catch (NumberFormatException e) {
            return null;
        }
        if (pixCache.size() > 64) pixCache.clear();
        pixCache.put(av, r);
        return r;
    }

    private void avatarPx(GuiGraphicsExtractor g, int[] px, int x, int y, int d) {
        for (int j = 0; j < 16; j++)
            for (int i = 0; i < 16; i++) {
                int c = px[j * 16 + i];
                float cx = (i + .5f) / 16 - .5f, cy = (j + .5f) / 16 - .5f;
                if (c < 0 || cx * cx + cy * cy > .25f) continue;
                int x1 = x + (i + 1) * d / 16, y1 = y + (j + 1) * d / 16;
                g.fill(x + i * d / 16, y + j * d / 16, Math.max(x1, x + i * d / 16 + 1), Math.max(y1, y + j * d / 16 + 1), 0xFF000000 | c);
            }
    }

    private int fw, fh;
    private int[] frame;
    private long frameMod, frameAt;
    private String frameGeneration = "";

    /** Кадр видео из лаунчера (frame.bin): 4 бита на цвет, чтобы одинаковые подряд пиксели склеивались. */
    // Only the local preview is hidden. No capture, account or call action is sent.
    private boolean previewAllowed() {
        if (call == null || !call.videoRemote) return false;
        if ("camera".equals(call.videoKind)) return cfg.showCameraPreview;
        if ("screen".equals(call.videoKind)) return cfg.showScreenPreview;
        // Older launcher snapshots lack the kind. Honor either hidden preference conservatively.
        return cfg.showCameraPreview && cfg.showScreenPreview;
    }

    private void readFrame() {
        if (!previewAllowed()) { frame = null; return; }
        String generation = call == null ? null : call.videoGeneration;
        if(generation==null || !generation.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")){frame=null;return;}
        if(!generation.equals(frameGeneration)){frame=null;frameMod=0;}
        if (System.currentTimeMillis() - frameAt < 100) return;
        frameAt = System.currentTimeMillis();
        try {
            Path p = DIR.resolve("frame-v2.bin");
            long m = Files.getLastModifiedTime(p).toMillis();
            long age = System.currentTimeMillis() - m;
            if (age < -1000 || age > 1200) { frame = null; return; }
            if (m == frameMod && frame != null) return;
            final int max = 38 + 160 * 90 * 3;
            if(Files.size(p)>max){frame=null;return;}
            byte[] b;
            try(var in=Files.newInputStream(p,java.nio.file.LinkOption.NOFOLLOW_LINKS)){b=in.readNBytes(max+1);}
            if (b.length < 38 || b.length>max || !generation.equals(new String(b,0,36,java.nio.charset.StandardCharsets.US_ASCII))) { frame = null; return; }
            int w = b[36] & 255, h = b[37] & 255;
            if (w == 0 || h == 0 || w > 160 || h > 90 || b.length != 38 + w * h * 3) { frame = null; return; }
            int[] f = new int[w * h];
            for (int i = 0; i < f.length; i++)
                f[i] = ((b[38 + i * 3] & 0xF0) << 16) | ((b[39 + i * 3] & 0xF0) << 8) | (b[40 + i * 3] & 0xF0);
            fw = w;
            fh = h;
            frame = f;
            frameMod = m;
            frameGeneration = generation;
        } catch (Exception ignored) {
            frame = null;
        }
    }

    private void drawFrame(GuiGraphicsExtractor g, int x, int y, float s) {
        for (int j = 0; j < fh; j++) {
            int i = 0;
            while (i < fw) {
                int c = frame[j * fw + i], e = i + 1;
                while (e < fw && frame[j * fw + e] == c) e++;
                g.fill(x + (int) (i * s), y + (int) (j * s), x + (int) (e * s), y + (int) ((j + 1) * s) + 1, 0xFF000000 | c);
                i = e;
            }
        }
    }

    private void face(GuiGraphicsExtractor g, String name, String av, boolean speaking, int x, int y, int d) {
        String n = name == null || name.isEmpty() ? "?" : name;
        if (speaking) box(g, x - 2, y - 2, d + 4, d + 4, (d + 4) / 2, GREEN);
        int[] px = pix(av);
        if (px != null) {
            avatarPx(g, px, x, y, d);
            return;
        }
        box(g, x, y, d, d, d / 2, COLORS[Math.floorMod(n.hashCode(), COLORS.length)]);
        center(g, n.substring(0, 1).toUpperCase(), x + d / 2, y + (d - 8) / 2, WHITE);
    }

    void draw(GuiGraphicsExtractor g) {
        read();
        Minecraft mc = Minecraft.getInstance();
        var screen = mc.gui.screen();
        live = screen instanceof ChatScreen || screen instanceof PhoneScreen;
        boolean down = live && org.lwjgl.glfw.GLFW.glfwGetMouseButton(mc.getWindow().handle(), 0) == 1;
        click = down && !wasDown;
        wasDown = down;
        if (!down) {
            dragging = false;
            if (drag != 0) {
                drag = 0;
                save();
            }
        }
        var win = mc.getWindow();
        mx = (int) (mc.mouseHandler.xpos() * win.getGuiScaledWidth() / Math.max(1, win.getScreenWidth()));
        my = (int) (mc.mouseHandler.ypos() * win.getGuiScaledHeight() / Math.max(1, win.getScreenHeight()));
        boolean phone = screen instanceof PhoneScreen;
        if(!cfg.on&&!phone)return;
        // A request is drawn last: it remains visible and receives its own click even above the social panel.
        int inviteWidth=Math.min(256,g.guiWidth()-12);
        boolean inviteClick=cfg.on&&activeInvite(mc)!=null&&inviteWidth>=130&&click&&over((g.guiWidth()-inviteWidth)/2,28,inviteWidth,62);
        if(inviteClick)click=false;
        int toastWidth=Math.min(210,g.guiWidth()-12);
        int toastY=Math.max(6,g.guiHeight()-90);
        boolean toastClick=!phone&&call!=null&&call.incoming!=null&&toastWidth>=128&&click
            &&over(g.guiWidth()-toastWidth-6,toastY,toastWidth,64);
        if(toastClick)click=false;
        if (cfg.on && cfg.bar && mc.level != null) bar(g);
        if(toastClick)click=true;
        if (phone) window(g,true);
        else if (call!=null&&call.incoming!=null) {
            // Reserve the toast's hit area before the existing bar/mini controls.
            incomingToast(g,mc);
        } else if (call!=null&&live&&(call.outgoing!=null||(call.label!=null&&call.label.startsWith("Звоним: ")))) window(g,false);
        else if(call!=null) mini(g);
        if(cfg.on){
            if(inviteClick)click=true;
            worldInvite(g,mc);
        }
    }

    private String incomingIdentity() {
        if(call==null||call.incoming==null)return "";
        return call.incomingKey==null?call.incoming:call.incomingKey;
    }

    private boolean answerPending() {
        return !answeredCall.isEmpty()&&answeredCall.equals(incomingIdentity())
            &&System.currentTimeMillis()-answeredAt<4000;
    }

    private void answerCall(boolean accept) {
        if(call==null||call.incoming==null||answerPending())return;
        if(send(accept?"accept":"decline",call.incomingKey==null?"":call.incomingKey)){
            answeredCall=incomingIdentity();answeredAt=System.currentTimeMillis();
        }
    }

    /** Compact nonblocking in-world toast. T releases the mouse; M/automatic custom binding opens keyboard controls. */
    private void incomingToast(GuiGraphicsExtractor g,Minecraft mc) {
        int w=Math.min(210,g.guiWidth()-12);
        if(w<128)return;
        int x=g.guiWidth()-w-6,y=Math.max(6,g.guiHeight()-90);
        var p=palette();
        g.fill(x+2,y+2,x+w+2,y+66,0x66000000);
        tile(g,x,y,w,64,p.panel(),true);
        g.fill(x+4,y+4,x+7,y+60,p.accent());
        face(g,call.incoming,null,false,x+12,y+9,26);
        text(g,trim("Входящий звонок",w-52),x+44,y+8,p.muted());
        text(g,trim(call.incoming,w-52),x+44,y+21,WHITE);
        if(answerPending()){
            center(g,"Отправляем ответ…",x+w/2,y+45,p.muted());
            return;
        }
        if(live){
            int bw=(w-24)/2;
            if(button(g,"Принять",x+10,y+39,bw,0xFF276844))answerCall(true);
            if(button(g,"Отклонить",x+14+bw,y+39,bw,0xFF71373B))answerCall(false);
        } else {
            String chat=mc.options.keyChat.getTranslatedKeyMessage().getString();
            center(g,trim("Чат ("+chat+") — ответить",w-20),x+w/2,y+42,WHITE);
            center(g,trim(menuKeyLabel()+" — открыть панель",w-20),x+w/2,y+53,p.muted());
        }
    }

    private WorldRequest activeInvite(Minecraft mc) {
        WorldRequest i=call==null?null:call.worldRequest;
        if(i==null||i.open||i.id==null||i.id.equals(answeredWorld)||mc.level==null||mc.getSingleplayerServer()==null
            ||!world.worldName(mc).equals(i.world)||!world.session(mc).equals(i.session)
            ||System.currentTimeMillis()-i.at>10000)return null;
        return i;
    }

    /** Notification visible in-game, interactive when the owner opens Chat or the call panel. */
    private void worldInvite(GuiGraphicsExtractor g, Minecraft mc) {
        WorldRequest i=activeInvite(mc);
        if(i==null)return;
        int w = Math.min(256, g.guiWidth() - 12);
        if (w < 130) return;
        int x = (g.guiWidth() - w) / 2, y = 28;
        paintTheme(g, x, y, w, 62, 9);
        String name = mc.font.plainSubstrByWidth(i.name == null ? "Друг" : i.name, w - 24);
        text(g, trim(name + " хочет играть",w-20), x + 10, y + 7, WHITE);
        text(g, "Открыть мир по запросу?", x + 10, y + 20, WHITE);
        if (live) {
            int bw = (w - 30) / 2;
            // TIMOR_LAN_REQUEST_BEGIN
            if (button(g, "Выбрать друзей", x + 10, y + 34, bw, GREEN)) {
                if (lanInviteReady(mc)) {
                    answeredWorld = i.id;
                    mc.execute(()->mc.gui.setScreen(new LanScreen(this,mc.gui.screen(),i.friendId)));
                }
            }
            // TIMOR_LAN_REQUEST_END
            if (button(g, "Не сейчас", x + bw + 20, y + 34, bw, CARD)) {
                answeredWorld = i.id;
                send("world-decline", i.id);
            }
        } else center(g, trim("Чат (T) или "+menuKeyLabel()+" — ответить",w-12), x + w / 2, y + 42, GRAY);
    }

    private void micIcon(GuiGraphicsExtractor g, int x, int y, int color) {
        box(g, x + 3, y, 5, 8, 2, color);
        g.fill(x + 1, y + 9, x + 10, y + 10, color);
        g.fill(x + 5, y + 10, x + 6, y + 12, color);
    }

    private void camIcon(GuiGraphicsExtractor g, int x, int y, int color) {
        box(g, x, y + 2, 9, 8, 2, color);
        g.fill(x + 10, y + 4, x + 12, y + 8, color);
    }

    /** Верхний бар: связь, сервер, время, микрофон и камера. */
    private void bar(GuiGraphicsExtractor g) {
        Minecraft mc = Minecraft.getInstance();
        String name = mc.font.plainSubstrByWidth(world.display(mc), 145);
        String time = java.time.LocalTime.now().format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"));
        boolean in = call != null && call.people != null;
        int nw = mc.font.width(name), w = nw + mc.font.width(time) + 40 + (in ? 40 : 0);
        float k = cfg.scale / 100f;
        int ox = mx, oy = my;
        int gw = (int) (g.guiWidth() / k), gh = (int) (g.guiHeight() / k);
        int x = cfg.barX < 0 ? (gw - w) / 2 : (int) (cfg.barX * Math.max(0, gw - w));
        int y = cfg.barY < 0 ? 3 : (int) (cfg.barY * Math.max(0, gh - 20));
        mx = (int) (mx / k);
        my = (int) (my / k);
        if (drag == 1) {
            x = Math.max(0, Math.min(mx - dragDX, Math.max(0, gw - w)));
            y = Math.max(0, Math.min(my - dragDY, Math.max(0, gh - 20)));
            cfg.barX = gw > w ? x / (float) (gw - w) : 0;
            cfg.barY = gh > 20 ? y / (float) (gh - 20) : 0;
        }
        g.pose().pushMatrix();
        g.pose().scale(k, k);
        paintTheme(g, x, y, w, 20, 7);
        for (int i = 0; i < 3; i++) g.fill(x + 7 + i * 4, y + 12 - i * 3, x + 10 + i * 4, y + 15, GREEN);
        text(g, name, x + 24, y + 6, WHITE);
        text(g, time, x + 32 + nw, y + 6, GRAY);
        if (in) {
            micIcon(g, x + w - 36, y + 4, call.muted ? RED : WHITE);
            camIcon(g, x + w - 18, y + 4, call.camera ? GREEN : WHITE);
            if (hit(x + w - 40, y, 18, 20)) send("mute", "");
            if (hit(x + w - 21, y, 18, 20)) toggleCamera();
        }
        // за свободное место бара его можно двигать мышкой: кнопки выше уже забрали свой щелчок
        if (click && over(x, y, w, 20)) {
            drag = 1;
            dragDX = mx - x;
            dragDY = my - y;
            click = false;
        }
        g.pose().popMatrix();
        mx = ox;
        my = oy;
    }

    /** Маленькая панель: в игре только показывает, с мышкой — кликается. */
    private void mini(GuiGraphicsExtractor g) {
        boolean outgoing = call.outgoing != null || (call.label != null && call.label.startsWith("Звоним: "));
        boolean waiting = call.incoming != null || outgoing;
        boolean in = call.people != null && !waiting;
        if (!in && !waiting) return;
        String size = call.size == null ? "medium" : call.size;
        boolean faces = !"small".equals(size), tools = in && ("medium".equals(size) || "small".equals(size));
        int eligible=0;
        if(in&&faces)for(Person p:call.people)if(p!=null&&(!"mini".equals(size)||p.speaking))eligible++;
        if(in&&previewAllowed())readFrame();else frame=null;
        SocialLook.MiniLayout layout=SocialLook.miniLayout(g.guiWidth(),g.guiHeight(),cfg.scale,eligible,tools,!in,
                frame!=null?fw:0,frame!=null?fh:0);
        if(layout==null)return;
        float k=layout.scale();int ox=mx,oy=my;
        int gw=layout.viewportW(),gh=layout.viewportH(),w=layout.width(),panelH=layout.height();
        int previewW=layout.previewW(),previewH=layout.previewH();
        double fx=SocialLook.unit(cfg.miniX>=0?cfg.miniX:call.x,.5),fy=SocialLook.unit(cfg.miniY>=0?cfg.miniY:call.y,.02);
        int x=(int)(fx*Math.max(0,gw-w)),y=(int)(fy*Math.max(0,gh-panelH));
        mx = (int) (mx / k);
        my = (int) (my / k);
        if (drag == 2) {
            x = Math.max(0, Math.min(mx - dragDX, Math.max(0, gw - w)));
            y = Math.max(0, Math.min(my - dragDY, Math.max(0, gh - panelH)));
            cfg.miniX = gw > w ? x / (float) (gw - w) : 0;
            cfg.miniY = gh > panelH ? y / (float) (gh - panelH) : 0;
        }
        g.pose().pushMatrix();
        g.pose().scale(k, k);
        paintTheme(g, x, y, w, 28, 11);
        if (!in) {
            String title = call.incoming != null ? "Входящий: " + call.incoming
                : "Звоним: " + (call.outgoing != null ? call.outgoing : call.label.substring("Звоним: ".length()));
            center(g, Minecraft.getInstance().font.plainSubstrByWidth(title, w - 12), x + w / 2, y + 5, call.incoming != null ? GREEN : WHITE);
            center(g, trim(menuKeyLabel()+" — открыть звонок", w-12), x + w / 2, y + 16, GRAY);
        } else {
            int at=x+8,visible=0;
            if(faces)for(Person p:call.people){
                if(p==null||("mini".equals(size)&&!p.speaking))continue;
                if(visible>=layout.shown())break;
                face(g,p.name,p.av,p.speaking,at,y+5,18);at+=22;visible++;
            }
            if(layout.hidden()>0&&at+22+(tools?92:0)<=x+w){
                box(g,at,y+5,18,18,8,CARD);center(g,trim("+"+layout.hidden(),16),at+9,y+10,WHITE);at+=22;
            }
            if(tools)tools(g,at+2,y+5,28);
            else if(visible==0&&layout.hidden()==0&&previewH>0)center(g,"Видео",x+w/2,y+10,WHITE);
        }
        if (previewH > 0 && frame != null) {
            int px = Math.max(0, Math.min(x + (w - previewW) / 2, gw - previewW)), py = y + 32;
            tile(g, px, py, previewW, previewH, 0xFF000000, false);
            drawFrame(g, px + 3, py + 3, (previewW - 6) / (float)fw);
            // Show a clear affordance while the pointer is available (chat/menu).
            // Leave all other preview pixels draggable and unchanged.
            if (live && previewW >= 84 && button(g, "Открыть", px + previewW - 55, py + 4, 51, CARD))
                openLauncher();
        }
        // Кнопки выше уже забрали щелчок; свободная область остаётся только для перетаскивания.
        if (click && over(x, y, w, panelH)) {
            drag = 2;
            dragDX = mx - x;
            dragDY = my - y;
            click = false;
        }
        g.pose().popMatrix();
        mx = ox;
        my = oy;
    }

    private void tools(GuiGraphicsExtractor g, int x, int y, int w) {
        if (button(g, "Мик", x, y, w, call.muted ? RED : CARD)) send("mute", "");
        if (button(g, "Кам", x + w + 2, y, w, call.camera ? GREEN : CARD)) toggleCamera();
        if (button(g, "Звук", x + 2 * w + 4, y, w, call.deafened ? RED : CARD)) send("deafen", "");
    }

    private void window(GuiGraphicsExtractor g,boolean phone) {
        float fit=SocialLook.fit(g.guiWidth(),g.guiHeight());
        int gw=(int)(g.guiWidth()/fit),gh=(int)(g.guiHeight()/fit);
        int ox=mx,oy=my;
        mx=(int)(mx/fit);my=(int)(my/fit);
        if(wx<0){wx=(gw-W)/2;wy=(gh-H)/2;}
        if(dragging){wx=mx-grabX;wy=my-grabY;}
        wx=SocialLook.clamp(wx,0,gw-W);wy=SocialLook.clamp(wy,0,gh-H);
        int x=wx,y=wy;
        focusPanel=phone;focusCursor=0;
        g.pose().pushMatrix();g.pose().scale(fit,fit);
        try {
            materialFrame(g,x,y);
            stateDot(g,x+12,y+10,call==null?GRAY:GREEN);
            text(g,"Timor · Связь",x+22,y+9,WHITE);
            if(panelButton(g,"×",x+W-26,y+7,18,16,false,false)){
                Minecraft mc=Minecraft.getInstance();
                var screen=mc.gui.screen();
                if(screen instanceof PhoneScreen)screen.onClose();
                return;
            }
            boolean activeCall=call!=null&&call.people!=null&&call.incoming==null&&call.outgoing==null;
            if(activeCall&&panelButton(g,"Лаунчер",x+W-90,y+7,60,16,false,false))openLauncher();
            if(click&&over(x+4,y+4,activeCall?W-98:W-34,25)){
                dragging=true;grabX=mx-x;grabY=my-y;click=false;
            }
            if(call!=null&&call.incoming!=null){
                face(g,call.incoming,null,true,x+W/2-24,y+48,48);
                center(g,trim(call.incoming,W-30),x+W/2,y+106,WHITE);
                center(g,"Входящий звонок",x+W/2,y+122,palette().muted());
                if(answerPending())center(g,"Отправляем ответ…",x+W/2,y+170,palette().muted());
                else {
                    if(panelButton(g,"Принять",x+16,y+160,(W-36)/2,24,true,false))answerCall(true);
                    if(panelButton(g,"Отклонить",x+W/2+2,y+160,(W-36)/2,24,false,true))answerCall(false);
                }
                panelFooter(g,"Tab — выбор  ·  Enter — действие",x,y);
                return;
            }
            if(call!=null&&(call.outgoing!=null||(call.label!=null&&call.label.startsWith("Звоним: ")))){
                String target=call.outgoing!=null?call.outgoing:call.label.substring("Звоним: ".length());
                face(g,target,null,false,x+W/2-24,y+48,48);
                center(g,trim(target,W-30),x+W/2,y+106,WHITE);
                center(g,"Ожидание ответа…",x+W/2,y+122,palette().muted());
                if(panelButton(g,"Отменить звонок",x+44,y+160,W-88,24,false,true))send("leave","");
                panelFooter(g,menuKeyLabel()+" — закрыть панель",x,y);
                return;
            }
            boolean in=call!=null&&call.people!=null;
            // TIMOR_LAN_BEGIN — stripped only for the legacy 1.19.x build.
            Minecraft mc = Minecraft.getInstance();
            boolean ownWorld = mc.level != null && mc.getSingleplayerServer() != null;
            String[] tabs=ownWorld?new String[]{in?"Звонок":"Друзья","Каналы","Настройки","Мир"}
                :new String[]{in?"Звонок":"Друзья","Каналы","Настройки"};
            int tw=(W-16-(tabs.length-1)*SocialLook.GAP)/tabs.length;
            for(int i=0;i<tabs.length;i++)if(panelButton(g,tabs[i],x+8+i*(tw+SocialLook.GAP),y+33,tw,20,tab==i,false)){
                if (i==3) {
                    // Change screens on the client thread; don't interfere with vanilla or other mod LAN menus.
                    mc.execute(() -> mc.gui.setScreen(new LanScreen(this, mc.gui.screen())));
                    return;
                }
                ask=null;tab=i;page=0;activateFocus=false;
            }
            // TIMOR_LAN_END
            if(tab!=2)mediaSettings=false;
            if(tab==2)settings(g,x,y);
            else if(call==null){
                center(g,"Нет связи с лаунчером",x+W/2,y+98,WHITE);
                center(g,"Запустите Timor Launcher",x+W/2,y+116,palette().muted());
            }
            else if(tab==0&&in)talk(g,x,y);
            else list(g,x,y);
            panelFooter(g,"Tab / ↑ ↓ — выбор  ·  Enter — действие",x,y);
        } finally {
            g.pose().popMatrix();
            mx=ox;my=oy;
            if(focusPanel){
                focusCount=focusCursor;focusIndex=SocialLook.wrapFocus(focusIndex,focusCount);
                activateFocus=false;sliderDelta=0;
            }
            focusPanel=false;
        }
    }

    private void callControls(GuiGraphicsExtractor g,int x,int y){
        int w=(W-20-3*SocialLook.GAP)/4;
        if(panelButton(g,call.muted?"Мик выкл":"Мик",x+10,y,w,22,!call.muted,call.muted))send("mute","");
        if(panelButton(g,call.camera?"Кам вкл":"Кам",x+10+w+SocialLook.GAP,y,w,22,call.camera,false))toggleCamera();
        if(panelButton(g,call.deafened?"Без звука":"Звук",x+10+2*(w+SocialLook.GAP),y,w,22,!call.deafened,call.deafened))send("deafen","");
        if(panelButton(g,"Выйти",x+10+3*(w+SocialLook.GAP),y,w,22,false,true))send("leave","");
    }

    private void talk(GuiGraphicsExtractor g,int x,int y){
        long elapsed=Math.max(0,(System.currentTimeMillis()-since)/1000);
        String clock=String.format("%02d:%02d",elapsed/60,elapsed%60);
        center(g,clock,x+W/2,y+59,WHITE);
        if(previewAllowed())readFrame(); else frame = null;
        if(previewAllowed()&&frame!=null){
            int vw=W-88,vh=94;float scale=Math.min((vw-6)/(float)fw,(vh-6)/(float)fh);
            tile(g,x+44,y+72,vw,vh,0xFF000000,false);
            drawFrame(g,x+44+(vw-(int)(fw*scale))/2,y+72+(vh-(int)(fh*scale))/2,scale);
        }else{
            int n=Math.min(4,call.people.length),at=x+W/2-n*54/2;
            for(int i=0;i<n;i++,at+=54){
                Person p=call.people[i];
                if(p==null)continue;
                face(g,p.name,p.av,p.speaking,at+10,y+86,34);
                center(g,trim(p.name,50),at+27,y+128,WHITE);
            }
            if(call.people.length>n)center(g,"ещё "+(call.people.length-n),x+W/2,y+147,palette().muted());
            if(n==0)center(g,"Ожидаем участников…",x+W/2,y+102,palette().muted());
        }
        callControls(g,x,y+177);
    }

    private void list(GuiGraphicsExtractor g,int x,int y){
        boolean rooms=tab==1;
        if(rooms&&ask!=null){
            center(g,trim(ask.name,W-26),x+W/2,y+79,WHITE);
            center(g,"Войти в голосовой канал?",x+W/2,y+97,palette().muted());
            if(panelButton(g,"Подключиться",x+18,y+132,112,25,true,false)){
                send("join",ask.id);ask=null;tab=0;
            }
            if(panelButton(g,"Отмена",x+136,y+132,W-154,25,false,false))ask=null;
            return;
        }
        int total=rooms?(call.rooms==null?0:call.rooms.length):(call.friends==null?0:call.friends.length);
        page=SocialLook.page(page,total);
        if(total==0)center(g,rooms?"Нет голосовых каналов":"Пока нет друзей",x+W/2,y+105,palette().muted());
        for(int i=page*4,at=y+58;i<Math.min(total,page*4+4);i++,at+=30){
            Room room=rooms?call.rooms[i]:null;Friend friend=rooms?null:call.friends[i];
            if(rooms?room==null:friend==null)continue;
            String id=rooms?room.id:friend.id,name=rooms?room.name:friend.name;
            tile(g,x+8,at,W-16,27,palette().tile(),false);
            face(g,name,rooms?null:friend.av,false,x+13,at+4,18);
            text(g,trim(name,W-122),x+37,at+4,WHITE);
            if(rooms)text(g,room.count+" в голосе",x+37,at+15,palette().muted());
            else {
                stateDot(g,x+37,at+16,friend.online?GREEN:GRAY);
                text(g,friend.online?"В сети":"Не в сети",x+45,at+14,palette().muted());
            }
            if(id!=null&&panelButton(g,rooms?"Войти":"Звонок",x+W-83,at+4,68,19,false,false)){
                if(rooms)ask=room;else send("call",id);
            }
        }
        int pages=SocialLook.pages(total);
        if(pages>1){
            if(panelButton(g,"‹",x+14,y+182,34,18,false,false))page=SocialLook.page(page-1,total);
            center(g,(page+1)+" / "+pages,x+W/2,y+187,palette().muted());
            if(panelButton(g,"›",x+W-48,y+182,34,18,false,false))page=SocialLook.page(page+1,total);
        }else if(total>0)center(g,"Всего: "+total,x+W/2,y+187,palette().muted());
    }

    private void settings(GuiGraphicsExtractor g,int x,int y){
        if(mediaSettings){ videoSettings(g,x,y); return; }
        int half=(W-20-4)/2;
        if(panelButton(g,"Звонки: "+(cfg.on?"вкл":"выкл"),x+10,y+58,half,20,cfg.on,false)){cfg.on=!cfg.on;save();}
        if(panelButton(g,"Бар: "+(cfg.bar?"вкл":"выкл"),x+14+half,y+58,half,20,cfg.bar,false)){cfg.bar=!cfg.bar;save();}
        String[] themes={"Графит","Сияние","Океан","Лес"};
        int tw=(W-20-3*SocialLook.GAP)/4;
        for(int i=0;i<4;i++)if(panelButton(g,themes[i],x+10+i*(tw+SocialLook.GAP),y+82,tw,19,i==cfg.theme,false)){cfg.theme=i;save();}
        int sx=x+100,sw=W-114,at=sx+(cfg.scale-50)*sw/100;
        int slot=focusCursor++;
        boolean focused=focusPanel&&slot==focusIndex;
        text(g,"Размер "+cfg.scale+"%",x+12,y+109,WHITE);
        tile(g,sx-4,y+105,sw+8,13,palette().tile(),false);
        if(focused)g.fill(sx-3,y+106,sx+sw+3,y+107,WHITE);
        g.fill(sx,y+111,sx+sw,y+113,palette().shade());
        g.fill(sx,y+111,Math.max(sx+1,at),y+113,palette().accent());
        g.fill(at-3,y+108,at+4,y+116,palette().accent());
        if(wasDown&&over(sx-4,y+103,sw+8,18)){
            if(click&&focusPanel)focusIndex=slot;
            int value=SocialLook.scale(50+(mx-sx)*100/sw);
            if(value!=cfg.scale){cfg.scale=value;save();}
            click=false;
        }else if(focused&&sliderDelta!=0){
            int value=SocialLook.scale(cfg.scale+sliderDelta);
            if(value!=cfg.scale){cfg.scale=value;save();}
            sliderDelta=0;
        }
        if(call!=null){
            String[] ids={"medium","small","faces","mini"},names={"Иконки + кнопки","Только кнопки","Только иконки","Говорящие"};
            for(int i=0;i<4;i++)if(panelButton(g,names[i],x+10+(i%2)*(half+4),y+124+(i/2)*23,half,20,ids[i].equals(call.size),false))look(ids[i],call.x,call.y);
        }else center(g,"Режим панели — при подключении",x+W/2,y+143,palette().muted());
        int third=(W-20-2*SocialLook.GAP)/3;
        if(panelButton(g,"Сброс HUD",x+10,y+177,third,22,false,false)){
            cfg.barX=cfg.barY=cfg.miniX=cfg.miniY=-1;wx=-1;save();
        }
        if(panelButton(g,"Звук: "+(cfg.ring?"вкл":"выкл"),x+10+third+SocialLook.GAP,y+177,third,22,cfg.ring,false)){
            cfg.ring=!cfg.ring;save();
        }
        if(panelButton(g,"Видео ›",x+10+2*(third+SocialLook.GAP),y+177,third,22,false,false)){
            mediaSettings=true;activateFocus=false;
        }
    }

    private void videoSettings(GuiGraphicsExtractor g,int x,int y){
        center(g,"Показ видео в Minecraft",x+W/2,y+65,WHITE);
        if(panelButton(g,"Камеры: "+(cfg.showCameraPreview?"видны":"скрыты"),x+10,y+81,W-20,25,cfg.showCameraPreview,false)){
            cfg.showCameraPreview=!cfg.showCameraPreview;frame=null;save();
        }
        if(panelButton(g,"Экран: "+(cfg.showScreenPreview?"виден":"скрыт"),x+10,y+112,W-20,25,cfg.showScreenPreview,false)){
            cfg.showScreenPreview=!cfg.showScreenPreview;frame=null;save();
        }
        center(g,"Меняется только показ здесь.",x+W/2,y+148,palette().muted());
        center(g,trim("Запись и звонок не меняются.",W-20),x+W/2,y+160,palette().muted());
        if(panelButton(g,"Назад",x+10,y+177,W-20,22,false,false)){
            mediaSettings=false;activateFocus=false;
        }
    }

    private void look(String size, double px, double py) {
        call.size = size == null ? "medium" : size;
        call.x = px;
        call.y = py;
        send("look", call.size + ";" + px + ";" + py);
    }
}
