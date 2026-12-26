package timor;

/** Pixel-material palettes and layout for the native-font social panel, independent of Minecraft API. */
final class SocialLook {
    static final int WIDTH=254, HEIGHT=222, GAP=4;
    record Palette(int dark, int panel, int tile, int light, int shade, int accent, int muted) {}
    static final Palette[] PALETTES = {
        // Deepslate, amethyst, prismarine, moss. Low saturation and restrained edge light.
        new Palette(0xFF171B20,0xF32B3036,0xFF353D44,0xFF59646D,0xFF1D242B,0xFF9FC4D8,0xFFB7C7CF),
        new Palette(0xFF211829,0xF335293D,0xFF45364E,0xFF705E7A,0xFF2B2133,0xFFD8B8EC,0xFFD0BEDC),
        new Palette(0xFF142729,0xF327393B,0xFF344A4D,0xFF56777A,0xFF1D3032,0xFFA3D8D0,0xFFBBDBD7),
        new Palette(0xFF22281A,0xF335402B,0xFF46533A,0xFF6D7D56,0xFF29321F,0xFFCADC90,0xFFCAD4B8),
    };
    static Palette palette(int theme) { return PALETTES[Math.floorMod(theme,PALETTES.length)]; }
    static float fit(int width,int height) {
        return Math.max(.1f,Math.min(1f,Math.min((width-10)/(float)WIDTH,(height-10)/(float)HEIGHT)));
    }
    static int clamp(int value,int low,int high) { return Math.max(low,Math.min(value,Math.max(low,high))); }
    static int pages(int total) { return Math.max(1,(total+3)/4); }
    static int page(int requested,int total) { return clamp(requested,0,pages(total)-1); }
    static int wrapFocus(int index,int count) { return count<=0?0:Math.floorMod(index,count); }
    static int scale(int v) { return clamp(v,50,150); }
    static double unit(double value,double fallback){
        return Double.isFinite(value)?Math.max(0,Math.min(1,value)):fallback;
    }
    /** Bound every mini-control and PiP rectangle even at 150% HUD scale or a small GUI. */
    record MiniLayout(float scale,int viewportW,int viewportH,int width,int height,int shown,int hidden,
                      int previewW,int previewH) {}
    static MiniLayout miniLayout(int width,int height,int configuredScale,int faces,boolean tools,boolean waiting,int frameW,int frameH){
        if(width<32||height<18)return null;
        int toolsW=tools?92:0,minW=waiting?160:Math.max(40,12+toolsW);
        float k=Math.max(.1f,Math.min(scale(configuredScale)/100f,Math.min((width-4)/(float)minW,(height-4)/28f)));
        int gw=(int)(width/k),gh=(int)(height/k);
        if(gw<minW||gh<28)return null;
        int capacity=Math.max(0,(gw-12-toolsW)/22),eligible=Math.max(0,faces);
        int shown=waiting?0:Math.min(eligible,capacity);
        // Keep one bounded slot to signal overflow rather than hiding that people exist.
        if(!waiting&&eligible>shown&&capacity>0)shown=capacity-1;
        int hidden=waiting?0:eligible-shown,slots=shown+(hidden>0&&capacity>0?1:0);
        int w=waiting?Math.min(160,gw):12+slots*22+toolsW;
        int pw=0,ph=0;
        if(!waiting&&frameW>0&&frameW<=160&&frameH>0&&frameH<=90&&gh>38){
            int byHeight=(int)Math.floor((gh-38)*(frameW/(double)frameH))+6;
            pw=Math.max(0,Math.min(144,Math.min(gw-8,byHeight)));
            if(pw>=40){
                ph=(int)Math.ceil((pw-6)*(frameH/(double)frameW))+6;
                if(ph+32>gh){pw=ph=0;}
            }else pw=0;
        }
        if(w<=12&&pw==0)return null;
        w=Math.max(w,pw);
        return new MiniLayout(k,gw,gh,w,28+(ph>0?4+ph:0),shown,hidden,pw,ph);
    }
    static int lighten(int c,int amount) {
        return (c&0xFF000000)|Math.min(255,((c>>>16)&255)+amount)<<16|Math.min(255,((c>>>8)&255)+amount)<<8|Math.min(255,(c&255)+amount);
    }
    private SocialLook() {}
}
