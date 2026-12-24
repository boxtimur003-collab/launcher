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

/** Плавающее окно голосового чата. Мышь опрашиваем сами, поэтому оно кликается и поверх чата. */
class Panel {
    static class Person { String name, av; boolean speaking; }
    static class Friend { String id, name, av; boolean online; }
    static class Room { String id, name; int count; }
    static class WorldRequest { String id, name, world, session; long at; boolean open; }
    static class Call { WorldRequest worldRequest; long at; String size, incoming, outgoing, label; double x, y; boolean muted, deafened, camera, video, ringing, connected; Person[] people; Friend[] friends; Room[] rooms; }

    private static final Path DIR = Path.of(System.getProperty("user.home"), ".timorlauncher");
    private static final int BG = 0xEE1C2030, CARD = 0xFF2A2F42, ACCENT = 0xFF6C5CE7, GREEN = 0xFF2EBD6B, RED = 0xFFE5484D, WHITE = 0xFFFFFFFF, GRAY = 0xFF9AA0B4;
    private static final int[] COLORS = {0xFF5B7CFA, 0xFFE0705A, 0xFF3BA776, 0xFFB565C9, 0xFFD89A2B, 0xFF2FA4B8};
    private static final int W = 220, H = 190;
    private static final KeyMapping.Category GROUP = KeyMapping.Category.register(Identifier.fromNamespaceAndPath("timorcall", "main"));

    final KeyMapping key = new KeyMapping("key.timorcall.menu", InputConstants.Type.KEYSYM, InputConstants.KEY_P, GROUP);
    final KeyMapping micKey = new KeyMapping("key.timorcall.mic", InputConstants.Type.KEYSYM, InputConstants.KEY_N, GROUP);
    final KeyMapping camKey = new KeyMapping("key.timorcall.camera", InputConstants.Type.KEYSYM, InputConstants.KEY_B, GROUP);

    /** Настройки мода: хранятся рядом с остальными файлами лаунчера. */
    static class Cfg { boolean on = true, bar = true, ring = true; int theme = 0, scale = 100; float barX = -1, barY = -1, miniX = -1, miniY = -1; }
    private static final int[] BGS = {0xEE1C2030, 0xEE302054, 0xEE132A45, 0xEE1D3320};
    private static final int[] ENDS = {0xEE38445A, 0xEE72387B, 0xEE136B82, 0xEE427044};
    private static final int[] ACCENTS = {0xFF3D63F0, 0xFF8B4FE0, 0xFF2387C9, 0xFF4C9A3B};
    private final Cfg cfg = load();
    private final WorldBridge world = new WorldBridge();
    private String answeredWorld = "";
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

    private void send(String action, String arg) {
        try {
            Path temp = Files.createTempFile(DIR, "cmd-", ".tmp");
            try {
                Files.writeString(temp, new Gson().toJson(Map.of("action", action, "arg", arg)));
                Files.move(temp, DIR.resolve("cmd.json"), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            } finally { Files.deleteIfExists(temp); }
        } catch (Exception ignored) {
        }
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
        if (call == null || call.people == null) since = 0;
        else if (since == 0) since = System.currentTimeMillis();
    }

    private final boolean[] held = new boolean[3];

    private boolean tapped(KeyMapping k, int i, boolean menu) {
        int code = InputConstants.getKey(k.saveString()).getValue();
        boolean down = code > 0 && InputConstants.isKeyDown(Minecraft.getInstance().getWindow(), code);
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
        alerts.update(CallAlertSound.select(fresh, incoming && (call.people == null || call.ringing), outgoing, connected), cfg.on && cfg.ring);
        Minecraft mc = Minecraft.getInstance();
        world.report(mc);
        WorldRequest request = call == null ? null : call.worldRequest;
        String result = world.open(mc, request);
        if (result != null) send("world-result", request.id + "|" + result);
        var screen = mc.gui.screen();
        // в меню игра не считает нажатия клавиш, там опрашиваем клавиатуру сами
        boolean menu = screen instanceof TitleScreen || screen instanceof PauseScreen
                || screen instanceof JoinMultiplayerScreen || screen instanceof PhoneScreen;
        boolean mic = tapped(micKey, 0, menu), cam = tapped(camKey, 1, menu), pressed = tapped(key, 2, menu);
        while (micKey.consumeClick()) mic = true;
        while (camKey.consumeClick()) cam = true;
        while (key.consumeClick()) pressed = true;
        if (mic && cfg.on) send("mute", "");
        if (cam && cfg.on) send("camera", "");
        if (pressed && screen instanceof PhoneScreen) screen.onClose();
        else if (pressed && (screen == null || menu)) {
            ask = null;
            tab = 0;
            page = 0;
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

    /** Кадр видео из лаунчера (frame.bin): 4 бита на цвет, чтобы одинаковые подряд пиксели склеивались. */
    private void readFrame() {
        if (System.currentTimeMillis() - frameAt < 100) return;
        frameAt = System.currentTimeMillis();
        try {
            Path p = DIR.resolve("frame.bin");
            long m = Files.getLastModifiedTime(p).toMillis();
            if (m == frameMod && frame != null) return;
            byte[] b = Files.readAllBytes(p);
            int w = b[0] & 255, h = b[1] & 255;
            if (w == 0 || h == 0 || b.length != 2 + w * h * 3) return;
            int[] f = new int[w * h];
            for (int i = 0; i < f.length; i++)
                f[i] = ((b[2 + i * 3] & 0xF0) << 16) | ((b[3 + i * 3] & 0xF0) << 8) | (b[4 + i * 3] & 0xF0);
            fw = w;
            fh = h;
            frame = f;
            frameMod = m;
        } catch (Exception ignored) {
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
        if (cfg.on) worldInvite(g, mc);
        if (!cfg.on && !phone) return;
        if (cfg.on && cfg.bar && mc.level != null) bar(g);
        if (call == null) {
            if (phone) center(g, "Лаунчер не запущен", g.guiWidth() / 2, g.guiHeight() / 2, GRAY);
        } else if (live && (phone || call.incoming != null || call.outgoing != null || (call.label != null && call.label.startsWith("Звоним: ")))) window(g);
        else mini(g);
    }

    /** Notification visible in-game, interactive when the owner opens Chat (T) or Phone (P). */
    private void worldInvite(GuiGraphicsExtractor g, Minecraft mc) {
        WorldRequest i = call == null ? null : call.worldRequest;
        if (i == null || i.open || i.id == null || i.id.equals(answeredWorld)
                || mc.level == null || mc.getSingleplayerServer() == null
                || !world.worldName(mc).equals(i.world) || !world.session(mc).equals(i.session)) return;
        if (System.currentTimeMillis() - i.at > 10000) return;
        int w = Math.min(256, g.guiWidth() - 12);
        if (w < 130) return;
        int x = (g.guiWidth() - w) / 2, y = 28;
        paintTheme(g, x, y, w, 62, 9);
        String name = mc.font.plainSubstrByWidth(i.name == null ? "Друг" : i.name, w - 24);
        text(g, name + " хочет зайти", x + 10, y + 7, WHITE);
        text(g, "Открыть этот мир друзьям?", x + 10, y + 20, WHITE);
        if (live) {
            int bw = (w - 30) / 2;
            if (button(g, "Открыть", x + 10, y + 34, bw, GREEN)) {
                answeredWorld = i.id;
                send("world-accept", i.id);
            }
            if (button(g, "Не сейчас", x + bw + 20, y + 34, bw, CARD)) {
                answeredWorld = i.id;
                send("world-decline", i.id);
            }
        } else center(g, "Откройте чат (T), чтобы ответить", x + w / 2, y + 42, GRAY);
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
            if (hit(x + w - 21, y, 18, 20)) send("camera", "");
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
        int shown = 0;
        if (in && faces) for (Person p : call.people) if (!"mini".equals(size) || p.speaking) shown++;
        int w = in ? 12 + shown * 22 + (tools ? 92 : 0) : 160;
        if (w <= 12) return;
        float k = cfg.scale / 100f;
        int ox = mx, oy = my;
        int gw = (int) (g.guiWidth() / k), gh = (int) (g.guiHeight() / k);
        double fx = cfg.miniX >= 0 ? cfg.miniX : call.x, fy = cfg.miniY >= 0 ? cfg.miniY : call.y;
        int x = (int) (fx * Math.max(0, gw - w)), y = (int) (fy * Math.max(0, gh - 28));
        mx = (int) (mx / k);
        my = (int) (my / k);
        if (drag == 2) {
            x = Math.max(0, Math.min(mx - dragDX, Math.max(0, gw - w)));
            y = Math.max(0, Math.min(my - dragDY, Math.max(0, gh - 28)));
            cfg.miniX = gw > w ? x / (float) (gw - w) : 0;
            cfg.miniY = gh > 28 ? y / (float) (gh - 28) : 0;
        }
        g.pose().pushMatrix();
        g.pose().scale(k, k);
        paintTheme(g, x, y, w, 28, 11);
        if (!in) {
            String title = call.incoming != null ? "Входящий: " + call.incoming
                : "Звоним: " + (call.outgoing != null ? call.outgoing : call.label.substring("Звоним: ".length()));
            center(g, Minecraft.getInstance().font.plainSubstrByWidth(title, w - 12), x + w / 2, y + 5, call.incoming != null ? GREEN : WHITE);
            center(g, "P — открыть звонок", x + w / 2, y + 16, GRAY);
        } else {
            int at = x + 8;
            if (faces) for (Person p : call.people) {
                if ("mini".equals(size) && !p.speaking) continue;
                face(g, p.name, p.av, p.speaking, at, y + 5, 18);
                at += 22;
            }
            if (tools) tools(g, at + 2, y + 5, 28);
        }
        // кнопки выше уже забрали свой щелчок; всё остальное в панели просто двигается, ничего не открывая
        if (click && over(x, y, w, 28)) {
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
        if (button(g, "Кам", x + w + 2, y, w, call.camera ? GREEN : CARD)) send("camera", "");
        if (button(g, "Звук", x + 2 * w + 4, y, w, call.deafened ? RED : CARD)) send("deafen", "");
    }

    private void window(GuiGraphicsExtractor g) {
        if (wx < 0) {
            wx = 8;
            wy = 24;
        }
        if (dragging) {
            wx = mx - grabX;
            wy = my - grabY;
        }
        wx = Math.max(0, Math.min(wx, g.guiWidth() - W));
        wy = Math.max(0, Math.min(wy, g.guiHeight() - H));
        int x = wx, y = wy;
        box(g, x, y, W, H, 12, BGS[cfg.theme]);
        text(g, "Telegram Calls", x + 10, y + 8, WHITE);
        if (button(g, "×", x + W - 24, y + 3, 18, CARD)) {
            Minecraft mc = Minecraft.getInstance();
            var s = mc.gui.screen();
            if (s instanceof PhoneScreen) s.onClose();
        }
        if (click && over(x, y, W - 26, 22)) {
            dragging = true;
            grabX = mx - x;
            grabY = my - y;
        }
        if (call.incoming != null) {
            face(g, call.incoming, null, true, x + W / 2 - 22, y + 36, 44);
            center(g, call.incoming, x + W / 2, y + 90, WHITE);
            center(g, "Звонит вам…", x + W / 2, y + 102, GRAY);
            if (button(g, "Принять", x + 20, y + 130, 85, GREEN)) send("accept", "");
            if (button(g, "Отклонить", x + 115, y + 130, 85, RED)) send("decline", "");
            return;
        }
        if (call.outgoing != null || (call.label != null && call.label.startsWith("Звоним: "))) {
            String target = call.outgoing != null ? call.outgoing : call.label.substring("Звоним: ".length());
            face(g, target, null, false, x + W / 2 - 22, y + 36, 44);
            center(g, target, x + W / 2, y + 90, WHITE);
            center(g, "Ожидаем ответа…", x + W / 2, y + 104, GRAY);
            if (button(g, "Отменить звонок", x + 36, y + 130, W - 72, RED)) send("leave", "");
            return;
        }
        boolean in = call.people != null;
        String[] tabs = {in ? "Звонок" : "Из друзей", "Из групп", "Настройки"};
        for (int i = 0; i < 3; i++)
            if (button(g, tabs[i], x + 8 + i * 69, y + 24, 66, tab == i ? ACCENTS[cfg.theme] : CARD)) {
                ask = null;
                tab = i;
                page = 0;
            }
        if (tab == 2) settings(g, x, y);
        else if (tab == 0 && in) talk(g, x, y);
        else list(g, x, y);
    }

    private void talk(GuiGraphicsExtractor g, int x, int y) {
        long s = (System.currentTimeMillis() - since) / 1000;
        String clock = String.format("%02d:%02d", s / 60, s % 60);
        if (call.video) readFrame();
        if (call.video && frame != null) {
            text(g, clock, x + 100, y + 8, GRAY);
            box(g, x + 36, y + 46, 148, 83, 4, 0xFF000000);
            drawFrame(g, x + 40, y + 48, 140f / fw);
            tools(g, x + 10, y + 140, 46);
            if (button(g, "Выйти", x + 158, y + 140, 52, RED)) send("leave", "");
            return;
        }
        center(g, clock, x + W / 2, y + 48, WHITE);
        int n = Math.min(4, call.people.length), at = x + W / 2 - n * 26;
        for (int i = 0; i < n; i++, at += 52) {
            Person p = call.people[i];
            face(g, p.name, p.av, p.speaking, at + 10, y + 66, 32);
            center(g, Minecraft.getInstance().font.plainSubstrByWidth(p.name, 50), at + 26, y + 103, WHITE);
        }
        if (call.people.length > n) center(g, "ещё " + (call.people.length - n), x + W / 2, y + 118, GRAY);
        tools(g, x + 10, y + 140, 46);
        if (button(g, "Выйти", x + 158, y + 140, 52, RED)) send("leave", "");
    }

    private void list(GuiGraphicsExtractor g, int x, int y) {
        boolean rooms = tab == 1;
        if (rooms && ask != null) {
            center(g, ask.name, x + W / 2, y + 66, WHITE);
            center(g, "Подключиться к голосовому каналу?", x + W / 2, y + 84, GRAY);
            if (button(g, "Подключиться", x + 20, y + 120, 95, ACCENTS[cfg.theme])) {
                send("join", ask.id);
                ask = null;
                tab = 0;
            }
            if (button(g, "Отмена", x + 125, y + 120, 75, CARD)) ask = null;
            return;
        }
        int total = rooms ? (call.rooms == null ? 0 : call.rooms.length) : (call.friends == null ? 0 : call.friends.length);
        page = page * 4 < total ? page : 0;
        if (total == 0) center(g, rooms ? "Нет голосовых каналов" : "Пока нет друзей", x + W / 2, y + 80, GRAY);
        for (int i = page * 4, at = y + 47; i < Math.min(total, page * 4 + 4); i++, at += 25) {
            String id = rooms ? call.rooms[i].id : call.friends[i].id;
            String name = rooms ? call.rooms[i].name : call.friends[i].name;
            box(g, x + 8, at, W - 16, 22, 8, CARD);
            face(g, name, rooms ? null : call.friends[i].av, !rooms && call.friends[i].online, x + 13, at + 3, 16);
            text(g, Minecraft.getInstance().font.plainSubstrByWidth(name, 110), x + 36, at + 7, WHITE);
            if (button(g, rooms ? "Войти " + call.rooms[i].count : "Позвонить", x + W - 74, at + 2, 62, ACCENTS[cfg.theme])) {
                if (rooms) ask = call.rooms[i];
                else send("call", id);
            }
        }
        if (total > 4 && button(g, "Дальше ›", x + 75, y + 148, 70, CARD)) page++;
    }

    private void settings(GuiGraphicsExtractor g, int x, int y) {
        int on = ACCENTS[cfg.theme];
        if (button(g, "Звонки: " + (cfg.on ? "вкл" : "выкл"), x + 8, y + 46, 100, cfg.on ? on : CARD)) {
            cfg.on = !cfg.on;
            save();
        }
        if (button(g, "Бар: " + (cfg.bar ? "вкл" : "выкл"), x + 112, y + 46, 100, cfg.bar ? on : CARD)) {
            cfg.bar = !cfg.bar;
            save();
        }
        String[] themes = {"Графит", "Сияние", "Океан", "Лес"};
        for (int i = 0; i < 4; i++)
            if (button(g, themes[i], x + 8 + i * 52, y + 67, 48, i == cfg.theme ? ACCENTS[i] : CARD)) {
                cfg.theme = i;
                save();
            }
        text(g, "Размер " + cfg.scale + "%", x + 10, y + 92, WHITE);
        int sx = x + 90, sw = 116, at = sx + (cfg.scale - 50) * sw / 100;
        g.fill(sx, y + 95, sx + sw, y + 97, CARD);
        g.fill(sx, y + 95, at, y + 97, on);
        box(g, at - 4, y + 92, 8, 8, 4, WHITE);
        if (wasDown && over(sx - 4, y + 88, sw + 8, 16)) {
            int v = Math.max(50, Math.min(150, 50 + (mx - sx) * 100 / sw));
            if (v != cfg.scale) {
                cfg.scale = v;
                save();
            }
        }
        String[] ids = {"medium", "small", "faces", "mini"}, names = {"Иконки + кнопки", "Только кнопки", "Только иконки", "Говорящие"};
        for (int i = 0; i < 4; i++)
            if (button(g, names[i], x + 8 + (i % 2) * 104, y + 108 + (i / 2) * 21, 100, ids[i].equals(call.size) ? on : CARD)) look(ids[i], call.x, call.y);
        if (button(g, "Сброс позиции", x + 8, y + 150, 100, CARD)) {
            cfg.barX = cfg.barY = cfg.miniX = cfg.miniY = -1;
            save();
        }
        if (button(g, "Звук: " + (cfg.ring ? "вкл" : "выкл"), x + 112, y + 150, 100, cfg.ring ? on : CARD)) {
            cfg.ring = !cfg.ring;
            save();
        }
        text(g, Minecraft.getInstance().font.plainSubstrByWidth("Тяните бар и панель мышкой в чате", W - 20), x + 10, y + 173, GRAY);
    }

    private void look(String size, double px, double py) {
        call.size = size == null ? "medium" : size;
        call.x = px;
        call.y = py;
        send("look", call.size + ";" + px + ";" + py);
    }
}
