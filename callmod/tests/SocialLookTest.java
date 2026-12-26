package timor;

public class SocialLookTest {
    private static void check(boolean value,String label){if(!value)throw new AssertionError(label);}
    public static void main(String[] args) {
        check(SocialLook.fit(320,240)==1f,"full size on standard GUI");
        float small=SocialLook.fit(180,150);
        check(small>0&&SocialLook.WIDTH*small<=170.01f&&SocialLook.HEIGHT*small<=140.01f,"panel fits small viewport");
        check(SocialLook.clamp(-5,0,20)==0&&SocialLook.clamp(40,0,20)==20,"drag bounds");
        check(SocialLook.pages(0)==1&&SocialLook.pages(5)==2&&SocialLook.page(4,5)==1&&SocialLook.page(-1,5)==0,"pagination");
        check(SocialLook.wrapFocus(-1,6)==5&&SocialLook.wrapFocus(6,6)==0&&SocialLook.wrapFocus(1,0)==0,"keyboard navigation");
        check(SocialLook.scale(0)==50&&SocialLook.scale(200)==150,"HUD scale");
        check(SocialLook.palette(-1)==SocialLook.palette(3),"legacy persisted theme");
        for(SocialLook.Palette p:SocialLook.PALETTES)check(p.light()!=p.shade()&&p.accent()!=p.tile(),"distinct material edges");
        check(SocialLook.lighten(0xFFFEFEFE,20)==0xFFFFFFFF,"color clamps");
        var tiny=SocialLook.miniLayout(160,120,150,9,true,false,80,45);
        check(tiny!=null&&tiny.width()*tiny.scale()<=160.01f&&tiny.height()*tiny.scale()<=120.01f,"all controls fit scaled small screen");
        check(tiny.hidden()>0&&tiny.previewW()>0,"overflow indicator and PiP preserved");
        var silent=SocialLook.miniLayout(320,180,100,0,false,false,80,45);
        check(silent!=null&&silent.previewW()>0,"remote picture visible with zero speaking avatars");
        check(SocialLook.miniLayout(320,180,100,0,false,false,0,0)==null,"no empty mini window");
        check(SocialLook.unit(Double.NaN,.5)==.5&&SocialLook.unit(2,.5)==1&&SocialLook.unit(-1,.5)==0,"persisted coordinates bounded");
        for(int w:new int[]{32,48,80,160,320,640,1024})for(int h:new int[]{18,32,64,120,180,480})
            for(int scale:new int[]{50,100,150})for(int faces:new int[]{0,1,3,9})for(boolean tools:new boolean[]{false,true}){
                var l=SocialLook.miniLayout(w,h,scale,faces,tools,false,80,45);
                if(l!=null)check(l.width()*l.scale()<=w+.01f&&l.height()*l.scale()<=h+.01f,"mini stays inside GUI "+w+"x"+h);
            }

        System.out.println("Social panel layout, focus, theme and pagination passed");
    }
}
