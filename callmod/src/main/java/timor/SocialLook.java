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
    static int lighten(int c,int amount) {
        return (c&0xFF000000)|Math.min(255,((c>>>16)&255)+amount)<<16|Math.min(255,((c>>>8)&255)+amount)<<8|Math.min(255,(c&255)+amount);
    }
    private SocialLook() {}
}
