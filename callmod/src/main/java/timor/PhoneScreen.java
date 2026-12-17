package timor;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

/** Меню звонков: друзья, конфы и экран идущего звонка. Открывается и из главного меню. */
class PhoneScreen extends Screen {
    private final Panel panel;
    private final Screen parent;
    private boolean rooms, setup, dragging;
    private int page;
    private double grabX, grabY;

    PhoneScreen(Panel panel, Screen parent) {
        super(Component.literal("Звонки"));
        this.panel = panel;
        this.parent = parent;
    }

    private Button button(String text, int x, int y, int w, Runnable click) {
        return addRenderableWidget(Button.builder(Component.literal(text), b -> click.run()).bounds(x, y, w, 20).build());
    }

    private boolean inCall() {
        return panel.call != null && panel.call.people != null;
    }

    @Override
    protected void init() {
        Panel.Call c = panel.call;
        int mid = width / 2;
        button("Закрыть", mid - 50, height - 26, 100, this::onClose);
        if (c == null) return;
        if (c.incoming != null) {
            button("✔ Ответить", mid - 102, height - 76, 100, () -> panel.send("accept", ""));
            button("✖ Отклонить", mid + 2, height - 76, 100, () -> panel.send("decline", ""));
            return;
        }
        if (!inCall()) {
            setup = false;
            list(c, mid);
            return;
        }
        if (setup) {
            String[][] sizes = {{"medium", "Средний"}, {"small", "Маленький"}, {"faces", "Участники"}, {"mini", "Говорящие"}};
            for (int i = 0; i < sizes.length; i++) {
                String id = sizes[i][0];
                button((id.equals(panel.size()) ? "● " : "") + sizes[i][1], mid - 154 + i * 78, height - 76, 74, () -> {
                    panel.look(id, panel.posX(), panel.posY());
                    panel.saveLook();
                    refresh();
                });
            }
            button("Вернуть на место", mid - 102, height - 52, 100, () -> {
                panel.look(panel.size(), 0.5, 0.02);
                panel.saveLook();
            });
            button("Готово", mid + 2, height - 52, 100, () -> {
                setup = false;
                refresh();
            });
            return;
        }
        button(c.muted ? "Микр.: выкл" : "Микр.: вкл", mid - 154, height - 52, 74, () -> panel.send("mute", ""));
        button(c.deafened ? "Звук: выкл" : "Звук: вкл", mid - 76, height - 52, 74, () -> panel.send("deafen", ""));
        button("Вид панели", mid + 2, height - 52, 74, () -> {
            setup = true;
            refresh();
        });
        button("§cЗавершить", mid + 80, height - 52, 74, () -> panel.send("leave", ""));
    }

    private void list(Panel.Call c, int mid) {
        button((rooms ? "" : "● ") + "Друзья", mid - 102, 28, 100, () -> tab(false));
        button((rooms ? "● " : "") + "Конфы", mid + 2, 28, 100, () -> tab(true));
        int total = rooms ? (c.rooms == null ? 0 : c.rooms.length) : (c.friends == null ? 0 : c.friends.length);
        int per = Math.max(1, (height - 110) / 24);
        page = Math.max(0, Math.min(page, (total - 1) / per));
        for (int i = page * per, y = 54; i < total && i < (page + 1) * per; i++, y += 24) {
            if (rooms) {
                Panel.Room r = c.rooms[i];
                button(r.name + " (" + r.count + ")", mid - 102, y, 204, () -> panel.send("join", r.id));
            } else {
                Panel.Friend f = c.friends[i];
                button((f.online ? "§a● " : "§7○ ") + f.name, mid - 102, y, 204, () -> panel.send("call", f.id));
            }
        }
        if (total > per) {
            button("◀", mid - 76, height - 26, 22, () -> turn(-1));
            button("▶", mid + 54, height - 26, 22, () -> turn(1));
        }
        if (total == 0) button(rooms ? "Нет голосовых каналов" : "Пока нет друзей", mid - 102, 54, 204, () -> {}).active = false;
    }

    private void tab(boolean toRooms) {
        rooms = toRooms;
        page = 0;
        refresh();
    }

    private void turn(int by) {
        page += by;
        refresh();
    }

    private void centered(GuiGraphicsExtractor g, String text, int x, int y, int color) {
        g.text(font, text, x - font.width(text) / 2, y, color);
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        super.extractRenderState(g, mouseX, mouseY, delta);
        Panel.Call c = panel.call;
        int mid = width / 2;
        centered(g, "Звонки TimorLauncher", mid, 10, 0xFFFFFFFF);
        if (c == null) {
            centered(g, "Лаунчер не запущен", mid, height / 2, 0xFFAAAAAA);
            return;
        }
        if (c.incoming != null) {
            panel.face(g, c.incoming, true, mid - 24, height / 2 - 60, 48);
            centered(g, c.incoming, mid, height / 2 - 4, 0xFFFFFFFF);
            centered(g, "Входящий звонок…", mid, height / 2 + 8, 0xFFAAAAAA);
            return;
        }
        if (!inCall()) return;
        if (setup) {
            centered(g, "Перетащите панель мышью", mid, 26, 0xFFAAAAAA);
            // в мире панель уже нарисована самой игрой
            if (Minecraft.getInstance().level == null) panel.draw(g);
            return;
        }
        centered(g, c.label == null ? "Звонок" : c.label, mid, 26, 0xFFFFFFFF);
        centered(g, "Участников: " + c.people.length, mid, 38, 0xFFAAAAAA);
        int columns = Math.max(1, Math.min(c.people.length, Math.min(6, width / 64)));
        int rows = Math.max(1, (height - 120) / 54);
        int visible = Math.min(c.people.length, columns * rows);
        for (int i = 0; i < visible; i++) {
            Panel.Person p = c.people[i];
            int x = mid - columns * 32 + (i % columns) * 64 + 32;
            int y = 56 + (i / columns) * 54;
            panel.face(g, p.name, p.speaking, x - 16, y, 32);
            centered(g, font.plainSubstrByWidth(p.name, 60), x, y + 38, 0xFFFFFFFF);
        }
        if (visible < c.people.length) centered(g, "+" + (c.people.length - visible), mid, height - 66, 0xFFAAAAAA);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean doubled) {
        if (super.mouseClicked(event, doubled)) return true;
        if (!setup || !inCall()) return false;
        int[] box = panel.box();
        double left = panel.posX() * Math.max(0, width - box[0]);
        double top = panel.posY() * Math.max(0, height - box[1]);
        grabX = event.x() - left;
        grabY = event.y() - top;
        dragging = grabX >= 0 && grabY >= 0 && grabX <= box[0] && grabY <= box[1];
        return dragging;
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent event, double dx, double dy) {
        if (!dragging) return super.mouseDragged(event, dx, dy);
        int[] box = panel.box();
        panel.look(panel.size(), (event.x() - grabX) / Math.max(1, width - box[0]), (event.y() - grabY) / Math.max(1, height - box[1]));
        return true;
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        if (dragging) {
            dragging = false;
            panel.saveLook();
        }
        return super.mouseReleased(event);
    }

    void refresh() {
        rebuildWidgets();
    }

    @Override
    public void onClose() {
        Minecraft mc = Minecraft.getInstance();
        mc.gui.setScreen(parent);
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }
}
