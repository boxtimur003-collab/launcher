package timor;

import com.google.gson.Gson;
import java.nio.file.Files;
import java.nio.file.Path;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;

/** Панель звонка поверх игры. Что показывать, пишет лаунчер в ~/.timorlauncher/call.json. */
class Panel {
    static class Person { String name; boolean speaking; }
    static class Call { long at; String title; String size; double x, y; boolean muted; Person[] people; }

    private static final Path FILE = Path.of(System.getProperty("user.home"), ".timorlauncher", "call.json");
    private Call call;
    private long readAt;

    private void read() {
        if (System.currentTimeMillis() - readAt < 250) return;
        readAt = System.currentTimeMillis();
        try {
            call = new Gson().fromJson(Files.readString(FILE), Call.class);
        } catch (Exception e) {
            call = null;
        }
    }

    void draw(GuiGraphicsExtractor g) {
        read();
        // старый файл означает, что лаунчер закрыт
        if (call == null || call.people == null || System.currentTimeMillis() - call.at > 5000) return;
        var font = Minecraft.getInstance().font;
        boolean mini = "mini".equals(call.size);
        boolean medium = "medium".equals(call.size);
        int row = medium ? 14 : 11;
        String head = call.title + (call.muted ? " (микрофон выкл.)" : "");
        int width = mini ? 0 : font.width(head);
        int rows = mini ? 0 : 1;
        for (Person p : call.people) {
            if (mini && !p.speaking) continue;
            width = Math.max(width, font.width(p.name) + 10);
            rows++;
        }
        if (rows == 0) return;
        int w = width + 10, h = rows * row + 6;
        int x = (int) (call.x * Math.max(0, g.guiWidth() - w));
        int y = (int) (call.y * Math.max(0, g.guiHeight() - h));
        g.fill(x, y, x + w, y + h, 0xC0141620);
        int line = y + 5;
        if (!mini) {
            g.text(font, head, x + 5, line, 0xFFFFFFFF);
            line += row;
        }
        for (Person p : call.people) {
            if (mini && !p.speaking) continue;
            g.fill(x + 5, line + 1, x + 10, line + 6, p.speaking ? 0xFF2ECC40 : 0xFF6B7080);
            g.text(font, p.name, x + 15, line, p.speaking ? 0xFFFFFFFF : 0xFFB0B5C0);
            line += row;
        }
    }
}
