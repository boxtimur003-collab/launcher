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
import net.minecraft.resources.Identifier;

/** Плавающее окно голосового чата. Мышь опрашиваем сами, поэтому оно кликается и поверх чата. */
class Panel {
    static class Person { String name; boolean speaking; }
    static class Friend { String id, name; boolean online; }
    static class Room { String id, name; int count; }
    static class Call { long at; String size, incoming, label; double x, y; boolean muted, deafened, camera; Person[] people; Friend[] friends; Room[] rooms; }

    private static final Path DIR = Path.of(System.getProperty("user.home"), ".timorlauncher");
    private static final int BG = 0xEE1C2030, CARD = 0xFF2A2F42, ACCENT = 0xFF6C5CE7, GREEN = 0xFF2EBD6B, RED = 0xFFE5484D, WHITE = 0xFFFFFFFF, GRAY = 0xFF9AA0B4;
    private static final int[] COLORS = {0xFF5B7CFA, 0xFFE0705A, 0xFF3BA776, 0xFFB565C9, 0xFFD89A2B, 0xFF2FA4B8};
    private static final int W = 220, H = 170;
    private static final KeyMapping.Category GROUP = KeyMapping.Category.register(Identifier.fromNamespaceAndPath("timorcall", "main"));

    final KeyMapping key = new KeyMapping("key.timorcall.menu", InputConstants.Type.KEYSYM, InputConstants.KEY_P, GROUP);
    final KeyMapping micKey = new KeyMapping("key.timorcall.mic", InputConstants.Type.KEYSYM, InputConstants.KEY_N, GROUP);
    final KeyMapping camKey = new KeyMapping("key.timorcall.camera", InputConstants.Type.KEYSYM, InputConstants.KEY_B, GROUP);

    private Call call;
    private long readAt, since;
    private int tab, page, wx = -1, wy, grabX, grabY, mx, my;
    private boolean open = true, wasDown, click, live, dragging;

    private void send(String action, String arg) {
        try {
            Files.writeString(DIR.resolve("cmd.json"), new Gson().toJson(Map.of("action", action, "arg", arg)));
        } catch (Exception ignored) {
        }
    }

    private void read() {
        if (System.currentTimeMillis() - readAt < 250) return;
        readAt = System.currentTimeMillis();
        try {
            call = new Gson().fromJson(Files.readString(DIR.resolve("call.json")), Call.class);
        } catch (Exception e) {
            return;
        }
        if (call != null && System.currentTimeMillis() - call.at > 5000) call = null;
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
        Minecraft mc = Minecraft.getInstance();
        var screen = mc.gui.screen();
        // в меню игра не считает нажатия клавиш, там опрашиваем клавиатуру сами
        boolean menu = screen instanceof TitleScreen || screen instanceof PauseScreen || screen instanceof PhoneScreen;
        boolean mic = tapped(micKey, 0, menu), cam = tapped(camKey, 1, menu), pressed = tapped(key, 2, menu);
        while (micKey.consumeClick()) mic = true;
        while (camKey.consumeClick()) cam = true;
        while (key.consumeClick()) pressed = true;
        if (mic) send("mute", "");
        if (cam) send("camera", "");
        if (pressed && (screen == null || screen instanceof TitleScreen || screen instanceof PauseScreen)) {
            open = true;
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

    private void face(GuiGraphicsExtractor g, String name, boolean speaking, int x, int y, int d) {
        String n = name == null || name.isEmpty() ? "?" : name;
        if (speaking) box(g, x - 2, y - 2, d + 4, d + 4, (d + 4) / 2, GREEN);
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
        if (!down) dragging = false;
        var win = mc.getWindow();
        mx = (int) (mc.mouseHandler.xpos() * win.getGuiScaledWidth() / Math.max(1, win.getScreenWidth()));
        my = (int) (mc.mouseHandler.ypos() * win.getGuiScaledHeight() / Math.max(1, win.getScreenHeight()));
        if (call == null) {
            if (screen instanceof PhoneScreen) center(g, "Лаунчер не запущен", g.guiWidth() / 2, g.guiHeight() / 2, GRAY);
        } else if (live && (open || call.incoming != null)) window(g);
        else mini(g);
    }

    /** Маленькая панель: в игре только показывает, с мышкой — кликается. */
    private void mini(GuiGraphicsExtractor g) {
        boolean in = call.people != null;
        if (!in && !live && call.incoming == null) return;
        String size = call.size == null ? "medium" : call.size;
        int shown = 0;
        if (in) for (Person p : call.people) if (!"mini".equals(size) || p.speaking) shown++;
        boolean tools = in && (live || "medium".equals(size) || "small".equals(size));
        int w = in ? 12 + shown * 22 + (tools ? 92 : 0) : 120;
        if (w <= 12) return;
        int x = (int) (call.x * (g.guiWidth() - w)), y = (int) (call.y * (g.guiHeight() - 28));
        box(g, x, y, w, 28, 11, BG);
        if (!in) {
            center(g, call.incoming != null ? "Звонок: " + call.incoming : "● Голосовой чат", x + w / 2, y + 10, WHITE);
        } else {
            int at = x + 8;
            for (Person p : call.people) {
                if ("mini".equals(size) && !p.speaking) continue;
                face(g, p.name, p.speaking, at, y + 5, 18);
                at += 22;
            }
            if (tools) tools(g, at + 2, y + 5, 28);
        }
        if (hit(x, y, w, 28)) open = true;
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
        box(g, x, y, W, H, 12, BG);
        text(g, "● Голосовой чат", x + 10, y + 8, WHITE);
        if (button(g, "×", x + W - 24, y + 3, 18, CARD)) open = false;
        if (click && over(x, y, W - 26, 22)) {
            dragging = true;
            grabX = mx - x;
            grabY = my - y;
        }
        if (call.incoming != null) {
            face(g, call.incoming, true, x + W / 2 - 22, y + 36, 44);
            center(g, call.incoming, x + W / 2, y + 90, WHITE);
            center(g, "Звонит вам…", x + W / 2, y + 102, GRAY);
            if (button(g, "Принять", x + 20, y + 130, 85, GREEN)) send("accept", "");
            if (button(g, "Отклонить", x + 115, y + 130, 85, RED)) send("decline", "");
            return;
        }
        boolean in = call.people != null;
        String[] tabs = {in ? "Звонок" : "Друзья", "Каналы", "Вид"};
        for (int i = 0; i < 3; i++)
            if (button(g, tabs[i], x + 8 + i * 69, y + 24, 66, tab == i ? ACCENT : CARD)) {
                tab = i;
                page = 0;
            }
        if (tab == 2) settings(g, x, y);
        else if (tab == 0 && in) talk(g, x, y);
        else list(g, x, y);
    }

    private void talk(GuiGraphicsExtractor g, int x, int y) {
        long s = (System.currentTimeMillis() - since) / 1000;
        center(g, String.format("%02d:%02d", s / 60, s % 60), x + W / 2, y + 48, WHITE);
        int n = Math.min(4, call.people.length), at = x + W / 2 - n * 26;
        for (int i = 0; i < n; i++, at += 52) {
            Person p = call.people[i];
            face(g, p.name, p.speaking, at + 10, y + 66, 32);
            center(g, Minecraft.getInstance().font.plainSubstrByWidth(p.name, 50), at + 26, y + 103, WHITE);
        }
        if (call.people.length > n) center(g, "ещё " + (call.people.length - n), x + W / 2, y + 118, GRAY);
        tools(g, x + 10, y + 140, 46);
        if (button(g, "Выйти", x + 158, y + 140, 52, RED)) send("leave", "");
    }

    private void list(GuiGraphicsExtractor g, int x, int y) {
        boolean rooms = tab == 1;
        int total = rooms ? (call.rooms == null ? 0 : call.rooms.length) : (call.friends == null ? 0 : call.friends.length);
        page = page * 4 < total ? page : 0;
        if (total == 0) center(g, rooms ? "Нет голосовых каналов" : "Пока нет друзей", x + W / 2, y + 80, GRAY);
        for (int i = page * 4, at = y + 47; i < Math.min(total, page * 4 + 4); i++, at += 25) {
            String id = rooms ? call.rooms[i].id : call.friends[i].id;
            String name = rooms ? call.rooms[i].name : call.friends[i].name;
            box(g, x + 8, at, W - 16, 22, 8, CARD);
            face(g, name, !rooms && call.friends[i].online, x + 13, at + 3, 16);
            text(g, Minecraft.getInstance().font.plainSubstrByWidth(name, 110), x + 36, at + 7, WHITE);
            if (button(g, rooms ? "Войти " + call.rooms[i].count : "Позвонить", x + W - 74, at + 2, 62, ACCENT))
                send(rooms ? "join" : "call", id);
        }
        if (total > 4 && button(g, "Дальше ›", x + 75, y + 148, 70, CARD)) page++;
    }

    private void settings(GuiGraphicsExtractor g, int x, int y) {
        String[] ids = {"medium", "small", "faces", "mini"}, names = {"Средняя", "Маленькая", "Только участники", "Только говорящие"};
        for (int i = 0; i < 4; i++)
            if (button(g, names[i], x + 8, y + 47 + i * 21, 120, ids[i].equals(call.size) ? ACCENT : CARD)) look(ids[i], call.x, call.y);
        String[] spots = {"↖", "↗", "↙", "↘"};
        for (int i = 0; i < 4; i++)
            if (button(g, spots[i], x + 140 + (i % 2) * 36, y + 47 + (i / 2) * 21, 32, CARD)) look(call.size, i % 2, i / 2);
        text(g, "Мик: " + micKey.getTranslatedKeyMessage().getString() + "   Камера: " + camKey.getTranslatedKeyMessage().getString(), x + 10, y + 145, GRAY);
    }

    private void look(String size, double px, double py) {
        call.size = size == null ? "medium" : size;
        call.x = px;
        call.y = py;
        send("look", call.size + ";" + px + ";" + py);
    }
}
