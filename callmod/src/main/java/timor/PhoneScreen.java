package timor;

import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

/** Меню звонков по клавише P. Фон игры Minecraft размывает сам. */
class PhoneScreen extends Screen {
    private final Panel panel;
    private int y;

    PhoneScreen(Panel panel) {
        super(Component.literal("Звонки"));
        this.panel = panel;
    }

    private Button row(String text, String action, String arg) {
        Button b = Button.builder(Component.literal(text), x -> panel.send(action, arg)).bounds(width / 2 - 100, y, 200, 20).build();
        y += 24;
        return addRenderableWidget(b);
    }

    @Override
    protected void init() {
        y = 40;
        Panel.Call c = panel.call;
        row("☎ Звонки TimorLauncher", "", "").active = false;
        if (c == null) {
            row("Лаунчер не запущен", "", "").active = false;
            return;
        }
        if (c.incoming != null) {
            row("✔ Ответить: " + c.incoming, "accept", "");
            row("✖ Отклонить", "decline", "");
        }
        if (c.people != null) {
            row(c.muted ? "Включить микрофон" : "Выключить микрофон", "mute", "");
            row("Звук вкл. / выкл.", "deafen", "");
            row("Завершить звонок", "leave", "");
        } else if (c.friends != null) {
            for (Panel.Friend f : c.friends) {
                if (y > height - 30) break;
                row((f.online ? "● " : "○ ") + f.name, "call", f.id);
            }
        }
    }

    void refresh() {
        rebuildWidgets();
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }
}
