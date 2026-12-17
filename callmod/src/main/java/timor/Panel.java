package timor;

import com.google.gson.Gson;
import com.mojang.blaze3d.platform.InputConstants;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.gui.screens.social.SocialInteractionsScreen;
import net.minecraft.resources.Identifier;

/** Стеклянная панель звонка из значков. Данные пишет лаунчер, команды уходят обратно в cmd.json. */
class Panel {
    static class Person { String name; boolean speaking; }
    static class Friend { String id, name; boolean online; }
    static class Room { String id, name; int count; }
    static class Call { long at; String size, incoming, label; double x, y; boolean muted, deafened; Person[] people; Friend[] friends; Room[] rooms; }

    private static final Path DIR = Path.of(System.getProperty("user.home"), ".timorlauncher");
    private static final String[] MIC = {"..###..", "..###..", "..###..", "#.###.#", "#.....#", ".#####.", "...#...", "..###.."};
    private static final String[] SOUND = {"..###..", ".#...#.", "#.....#", "#.....#", "##...##", "##...##", "##...##"};
    private static final int[] COLORS = {0xFF5B7CFA, 0xFFE0705A, 0xFF3BA776, 0xFFB565C9, 0xFFD89A2B, 0xFF2FA4B8};

    /** Меняется в Настройки → Управление → Назначение клавиш. */
    final KeyMapping key = new KeyMapping("key.timorcall.menu", InputConstants.Type.KEYSYM, InputConstants.KEY_P,
            KeyMapping.Category.register(Identifier.fromNamespaceAndPath("timorcall", "main")));
    Call call;
    private long readAt;
    private boolean wasDown;
    private String shown = "";
    /** Вид, изменённый в игре: держим, пока лаунчер не пришлёт его обратно. */
    private String lookSize;
    private double lookX, lookY;
    private long lookAt;

    String size() { return lookSize != null ? lookSize : call == null || call.size == null ? "medium" : call.size; }
    double posX() { return lookSize != null ? lookX : call == null ? 0.5 : call.x; }
    double posY() { return lookSize != null ? lookY : call == null ? 0.02 : call.y; }

    void look(String size, double x, double y) {
        lookX = Math.max(0, Math.min(1, x));
        lookY = Math.max(0, Math.min(1, y));
        lookSize = size;
        lookAt = System.currentTimeMillis();
    }

    void saveLook() {
        if (lookSize != null) send("look", lookSize + ";" + lookX + ";" + lookY);
        lookAt = System.currentTimeMillis();
    }

    void send(String action, String arg) {
        if (action.isEmpty()) return;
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
        // старый файл означает, что лаунчер закрыт
        if (call != null && System.currentTimeMillis() - call.at > 5000) call = null;
    }

    /** Клавиша меню работает в мире, в главном меню и в меню паузы; в полях ввода — нет. */
    void tick() {
        read();
        if (lookSize != null && System.currentTimeMillis() - lookAt > 2000) lookSize = null;
        Minecraft mc = Minecraft.getInstance();
        var screen = mc.gui.screen();
        boolean clicked = false;
        while (key.consumeClick()) clicked = true;
        // по умолчанию P занята окном социальных взаимодействий, поэтому клавишу опрашиваем сами
        InputConstants.Key bound = InputConstants.getKey(key.saveString());
        boolean keyboard = key.saveString().startsWith("key.keyboard") && bound.getValue() != InputConstants.UNKNOWN.getValue();
        boolean down = keyboard && InputConstants.isKeyDown(mc.getWindow(), bound.getValue());
        boolean pressed = keyboard ? down && !wasDown : clicked;
        wasDown = down;
        if (pressed) {
            if (screen instanceof PhoneScreen phone) phone.onClose();
            else if (screen == null || screen instanceof TitleScreen || screen instanceof PauseScreen
                    || screen instanceof JoinMultiplayerScreen || screen instanceof SocialInteractionsScreen) {
                mc.gui.setScreen(new PhoneScreen(this, screen instanceof SocialInteractionsScreen ? null : screen));
            }
        }
        String now = call == null ? "" : call.incoming + call.label + call.muted + call.deafened
                + (call.people == null ? -1 : call.people.length) + new Gson().toJson(call.friends) + new Gson().toJson(call.rooms);
        if (mc.gui.screen() instanceof PhoneScreen phone && !now.equals(shown)) phone.refresh();
        shown = now;
    }

    private void icon(GuiGraphicsExtractor g, String[] map, int x, int y, boolean off) {
        for (int j = 0; j < map.length; j++)
            for (int i = 0; i < map[j].length(); i++)
                if (map[j].charAt(i) == '#') g.fill(x + i, y + j, x + i + 1, y + j + 1, off ? 0xFFFF5A60 : 0xFFFFFFFF);
    }

    private static void circle(GuiGraphicsExtractor g, int x, int y, int d, int color) {
        double r = d / 2.0;
        for (int j = 0; j < d; j++) {
            double dy = j + 0.5 - r;
            int half = (int) Math.round(Math.sqrt(r * r - dy * dy));
            g.fill((int) (x + r) - half, y + j, (int) (x + r) + half, y + j + 1, color);
        }
    }

    /** Круглый «аватар» с буквой и зелёным кольцом у говорящего, как в обычном звонке. */
    void face(GuiGraphicsExtractor g, String name, boolean speaking, int x, int y, int d) {
        var font = Minecraft.getInstance().font;
        String n = name == null || name.isEmpty() ? "?" : name;
        if (speaking) circle(g, x - 2, y - 2, d + 4, 0xFF2ECC40);
        circle(g, x, y, d, COLORS[Math.floorMod(n.hashCode(), COLORS.length)]);
        String letter = n.substring(0, 1).toUpperCase();
        g.text(font, letter, x + (d - font.width(letter)) / 2, y + (d - 8) / 2, 0xFFFFFFFF);
    }

    private int shownPeople() {
        int count = 0;
        if (call != null && call.people != null)
            for (Person p : call.people) if (!"mini".equals(size()) || p.speaking) count++;
        return count;
    }

    private String title() {
        return (call.label == null ? "Звонок" : call.label) + " · " + call.people.length;
    }

    /** Размер панели {ширина, высота}: нужен и для отрисовки, и для перетаскивания. */
    int[] box() {
        String size = size();
        int s = "medium".equals(size) ? 20 : 14;
        boolean tools = "medium".equals(size) || "small".equals(size);
        int w = 6 + Math.max(1, shownPeople()) * (s + 4) + (tools ? 30 : 0);
        if ("medium".equals(size) && call != null && call.people != null)
            w = Math.max(w, Minecraft.getInstance().font.width(title()) + 12);
        return new int[] {w, s + 8 + ("medium".equals(size) ? 11 : 0)};
    }

    void draw(GuiGraphicsExtractor g) {
        read();
        if (call == null || call.people == null || shownPeople() == 0) return;
        var font = Minecraft.getInstance().font;
        String size = size();
        int s = "medium".equals(size) ? 20 : 14;
        int w = box()[0], h = box()[1];
        int x = (int) (posX() * Math.max(0, g.guiWidth() - w));
        int y = (int) (posY() * Math.max(0, g.guiHeight() - h));
        // «стекло»: тёмная полупрозрачная заливка, блик сверху и тонкий край
        g.fill(x + 1, y, x + w - 1, y + h, 0x99202838);
        g.fill(x, y + 1, x + w, y + h - 1, 0x22FFFFFF);
        g.fill(x + 2, y + 1, x + w - 2, y + 2, 0x55FFFFFF);
        int top = y + 4;
        if ("medium".equals(size)) {
            g.text(font, title(), x + 6, top, 0xFFFFFFFF);
            top += 11;
        }
        int at = x + 5;
        for (Person p : call.people) {
            if ("mini".equals(size) && !p.speaking) continue;
            face(g, p.name, p.speaking, at, top, s);
            at += s + 4;
        }
        if (!"medium".equals(size) && !"small".equals(size)) return;
        icon(g, MIC, at + 3, top + (s - 8) / 2, call.muted);
        icon(g, SOUND, at + 16, top + (s - 7) / 2, call.deafened);
    }
}
