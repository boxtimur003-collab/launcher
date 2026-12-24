package timor;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.StringWidget;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

/** Our own native LAN invitation screen; no third-party implementation or public network forwarding. */
public final class LanScreen extends Screen {
    private final Panel panel;
    private final Screen parent;
    private final String world;
    private final String session;
    private boolean choosing;
    private boolean localConfirm;
    private int page;
    private final Set<String> selected = new LinkedHashSet<>();
    private String notice = "";
    private String lastState = "";

    LanScreen(Panel panel, Screen parent) {
        super(Component.literal("Мир Timor"));
        this.panel = panel;
        this.parent = parent;
        Minecraft mc = Minecraft.getInstance();
        world = panel.lanWorld(mc);
        session = panel.lanSession(mc);
        selected.addAll(Arrays.asList(panel.lanSelected()));
    }
    LanScreen(Panel panel, Screen parent, String friendId) {
        this(panel,parent);
        choosing=true;
        if(friendId!=null&&!friendId.isEmpty())selected.add(friendId);
    }
    public static boolean available() {
        Minecraft mc = Minecraft.getInstance();
        return Panel.current()!=null && mc.level!=null && mc.getSingleplayerServer()!=null;
    }
    public static void openFromPause(Screen parent) {
        if (available()) {
            Minecraft mc = Minecraft.getInstance();
            mc.gui.setScreen(new LanScreen(Panel.current(),parent));
        }
    }
    private boolean sameWorld() {
        Minecraft mc = Minecraft.getInstance();
        return mc.level != null && mc.getSingleplayerServer() != null && !session.isEmpty() &&
            session.equals(panel.lanSession(mc)) && world.equals(panel.lanWorld(mc));
    }
    private boolean opened() { return sameWorld() && Minecraft.getInstance().getSingleplayerServer().isPublished(); }
    private boolean ready() { return sameWorld() && panel.lanInviteReady(Minecraft.getInstance()); }
    private List<Panel.Friend> friends() {
        List<Panel.Friend> out=new ArrayList<>();
        if (ready()) for (Panel.Friend f:panel.lanFriends())
            if (f!=null&&f.desktop&&f.id!=null&&!f.id.isEmpty())out.add(f);
        return out;
    }
    private String state() {
        StringBuilder s=new StringBuilder().append(sameWorld()).append(opened()).append(ready());
        if (choosing) for(Panel.Friend f:friends())s.append('|').append(f.id).append(':').append(f.name);
        return s.append('|').append(Arrays.toString(panel.lanSelected())).append('|').append(panel.lanInviteFeedback(session)).toString();
    }
    private void text(String value,int y,int w) {
        addRenderableWidget(new StringWidget((width-w)/2,y,w,14,Component.literal(font.plainSubstrByWidth(value,w)),font));
    }
    private Button action(String title,int x,int y,int w,boolean enabled,Runnable run) {
        Button button=Button.builder(Component.literal(font.plainSubstrByWidth(title,w-8)),b->run.run()).bounds(x,y,w,20).build();
        button.active=enabled;addRenderableWidget(button);return button;
    }
    private void choose() {
        choosing=true;page=0;selected.clear();selected.addAll(Arrays.asList(panel.lanSelected()));rebuildWidgets();
    }
    @Override protected void init() {
        int w=Math.max(100,Math.min(290,width-18)),x=(width-w)/2;
        int top=Math.max(3,(height-218)/2);
        lastState=state();
        text("Мир Timor",top,w);
        text(world.isEmpty()?"Нет одиночного мира":"Мир: "+world,top+15,w);
        if(!sameWorld()){text("Этот мир закрыт или изменился.",top+35,w);action("Назад",x,top+58,w,true,this::onClose);return;}
        text(opened()?"Мир открыт · доступно друзей: "+panel.lanSelected().length:"Мир закрыт",top+29,w);
        String feedback=panel.lanInviteFeedback(session);
        if(!feedback.isEmpty())notice=feedback;
        if(choosing&&ready()){
            List<Panel.Friend> list=friends();
            selected.removeIf(id->list.stream().noneMatch(f->id.equals(f.id)));
            int rows=Math.max(1,Math.min(3,(height-top-128)/22));
            int pages=Math.max(1,(list.size()+rows-1)/rows);page=Math.max(0,Math.min(page,pages-1));
            text("Сейчас в EXE: "+list.size()+" · выбрано: "+selected.size(),top+45,w);
            if(list.isEmpty())text("Нет друзей сейчас в EXE",top+60,w);
            for(int i=page*rows;i<Math.min(list.size(),(page+1)*rows);i++){
                Panel.Friend f=list.get(i);String label=(selected.contains(f.id)?"✓ ":"○ ")+(f.name==null?"Друг":f.name);
                action(label,x,top+60+(i-page*rows)*22,w,true,()->{if(!selected.remove(f.id)&&selected.size()<100)selected.add(f.id);rebuildWidgets();});
            }
            int y=top+60+rows*22;
            int nav=(w-12)/4;
            action("‹",x,y,nav,page>0,()->{page--;rebuildWidgets();});
            action("Все",x+nav+4,y,nav,!list.isEmpty()&&list.size()<=100,()->{selected.clear();for(Panel.Friend f:list)selected.add(f.id);rebuildWidgets();});
            action("Снять",x+2*(nav+4),y,nav,!selected.isEmpty(),()->{selected.clear();rebuildWidgets();});
            action("›",x+3*(nav+4),y,nav,page+1<pages,()->{page++;rebuildWidgets();});
            action(opened()?"Сохранить доступ":"Подтвердить открытие",x,y+23,w,true,()->{
                notice=panel.setLanAccess(Minecraft.getInstance(),selected,world,session)?"Запрос передан лаунчеру…":"Список изменился. Выберите друзей заново.";
                choosing=false;rebuildWidgets();
            });
            action("Назад",x,Math.min(height-22,y+46),w,true,()->{choosing=false;rebuildWidgets();});
            return;
        }
        choosing=false;
        if(localConfirm&&!opened()){
            text("Открыть только для игроков локальной сети?",top+49,w);
            text("Без доступа через Timor и без приглашений.",top+65,w);
            action("Открыть локально",x,top+86,w,true,()->{
                localConfirm=false;notice=panel.openLan(Minecraft.getInstance(),world,session)?"Мир открыт локально.":"Не удалось открыть мир.";rebuildWidgets();
            });
            action("Отмена",x,top+110,w,true,()->{localConfirm=false;rebuildWidgets();});
        }else{
            localConfirm=false;
            action("Открыть мир",x,top+52,w,!opened()&&ready(),this::choose);
            action("Пригласить друга / изменить доступ",x,top+77,w,ready(),this::choose);
            text(ready()?"Приглашения получат только выбранные друзья.":"Откройте EXE, включите статус и TURN.",top+103,w);
            if(!opened()&&!ready())action("Только локальная сеть",x,top+121,w,true,()->{localConfirm=true;rebuildWidgets();});
            else if(!notice.isEmpty())text(notice,top+123,w);
        }
        action("Назад",x,Math.min(height-22,top+153),w,true,this::onClose);
    }
    @Override public void tick(){super.tick();if(!lastState.equals(state()))rebuildWidgets();}
    @Override public void onClose(){Minecraft mc=Minecraft.getInstance();mc.gui.setScreen(parent);}
    @Override public boolean isPauseScreen(){return false;}
}
