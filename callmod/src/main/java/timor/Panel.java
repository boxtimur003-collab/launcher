package timor;

import com.google.gson.Gson;
import com.mojang.blaze3d.platform.InputConstants;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.social.SocialInteractionsScreen;

/** Стеклянная панель звонка из значков. Данные пишет лаунчер, команды уходят обратно в cmd.json. */
class Panel {
    static class Person { String name; boolean speaking; }
    static class Friend { String id, name; boolean online; }
    static class Call { long at; String size, incoming; double x, y; boolean muted, deafened; Person[] people; Friend[] friends; }

    private static final Path DIR = Path.of(System.getProperty("user.home"), ".timorlauncher");
    private static final String[] MIC = {"..###..", "..###..", "..###..", "#.###.#", "#.....#", ".#####.", "...#...", "..###.."};
    private static final String[] SOUND = {"..###..", ".#...#.", "#.....#", "#.....#", "##...##", "##...##", "##...##"};
    Call call;
    private long readAt;
    private boolean wasDown;
    private String shown = "";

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

    /** P открывает и закрывает меню; в чате и других окнах клавиша не срабатывает. */
    private void keys() {
        Minecraft mc = Minecraft.getInstance();
        boolean down = InputConstants.isKeyDown(mc.getWindow(), InputConstants.KEY_P);
        boolean pressed = down && !wasDown;
        wasDown = down;
        var screen = mc.gui.screen();
        // менять экран прямо во время отрисовки нельзя, поэтому откладываем
        // на P в игре висит окно социальных взаимодействий: заменяем его своим
        if (pressed && (screen == null || screen instanceof PhoneScreen || screen instanceof SocialInteractionsScreen)) {
            var next = screen instanceof PhoneScreen ? null : new PhoneScreen(this);
            CompletableFuture.runAsync(() -> mc.execute(() -> mc.gui.setScreen(next)));
        }
        String now = call == null ? "" : call.incoming + call.muted + (call.people == null) + new Gson().toJson(call.friends);
        if (screen instanceof PhoneScreen phone && !now.equals(shown)) {
            CompletableFuture.runAsync(() -> mc.execute(phone::refresh));
        }
        shown = now;
    }

    private void icon(GuiGraphicsExtractor g, String[] map, int x, int y, boolean off) {
        for (int j = 0; j < map.length; j++)
            for (int i = 0; i < map[j].length(); i++)
                if (map[j].charAt(i) == '#') g.fill(x + i, y + j, x + i + 1, y + j + 1, off ? 0xFFFF5A60 : 0xFFFFFFFF);
    }

    void draw(GuiGraphicsExtractor g) {
        read();
        keys();
        if (call == null || call.people == null) return;
        var font = Minecraft.getInstance().font;
        boolean mini = "mini".equals(call.size);
        int s = "medium".equals(call.size) ? 20 : 14;
        int count = 0;
        for (Person p : call.people) if (!mini || p.speaking) count++;
        if (count == 0) return;
        int w = 6 + count * (s + 4) + (mini ? 0 : 30), h = s + 8;
        int x = (int) (call.x * Math.max(0, g.guiWidth() - w));
        int y = (int) (call.y * Math.max(0, g.guiHeight() - h));
        // «стекло»: светлая полупрозрачная заливка, блик сверху и тонкий край
        g.fill(x + 1, y, x + w - 1, y + h, 0x66202838);
        g.fill(x, y + 1, x + w, y + h - 1, 0x22FFFFFF);
        g.fill(x + 2, y + 1, x + w - 2, y + 2, 0x55FFFFFF);
        int at = x + 5;
        for (Person p : call.people) {
            if (mini && !p.speaking) continue;
            if (p.speaking) g.fill(at - 1, y + 3, at + s + 1, y + s + 5, 0xFF2ECC40);
            g.fill(at, y + 4, at + s, y + s + 4, 0xFF4A5270);
            String letter = p.name.isEmpty() ? "?" : p.name.substring(0, 1).toUpperCase();
            g.text(font, letter, at + (s - font.width(letter)) / 2, y + 4 + (s - 8) / 2, 0xFFFFFFFF);
            at += s + 4;
        }
        if (mini) return;
        icon(g, MIC, at + 3, y + (h - 8) / 2, call.muted);
        icon(g, SOUND, at + 16, y + (h - 7) / 2, call.deafened);
    }
}
