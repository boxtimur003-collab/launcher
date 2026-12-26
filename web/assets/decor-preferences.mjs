/** Decoration is independent from palette, artwork, static wallpaper and motion speed.
 * Names are limited to engines already implemented on each platform.
 */
export const COMMON_DECOR_CHOICES=Object.freeze(['native','off','bubbles','snow','leaves','petals','matrix']);
export const WEB_DECOR_CHOICES=Object.freeze([...COMMON_DECOR_CHOICES,'stars','particles']);
const themeKey=k=>typeof k==='string'&&/^[a-z][a-z0-9-]{0,40}$/.test(k)&&k!=='constructor'&&k!=='prototype';
export function validDecorChoice(v,web=false){return (web?WEB_DECOR_CHOICES:COMMON_DECOR_CHOICES).includes(v);}
export function readDecorChoice(map,theme,fallback='native',web=false){
  const safe=validDecorChoice(fallback,web)?fallback:'native';
  if(!themeKey(theme)||!map||typeof map!=='object'||Array.isArray(map)||!Object.hasOwn(map,theme))return safe;
  return validDecorChoice(map[theme],web)?map[theme]:safe;
}
export function writeDecorChoice(map,theme,choice,web=false){
  const clean={};
  if(map&&typeof map==='object'&&!Array.isArray(map))for(const [k,v] of Object.entries(map).slice(0,40)){
    if(themeKey(k)&&validDecorChoice(v,web))clean[k]=v;
  }
  if(themeKey(theme)&&validDecorChoice(choice,web))clean[theme]=choice;
  return clean;
}
export function resolveDecoration(choice,nativeKind,web=false){
  const value=validDecorChoice(choice,web)?choice:'native';
  const actual=value==='native'?nativeKind:value;
  return actual!=='native'&&actual!=='off'&&validDecorChoice(actual,web)?actual:null;
}
export function nativeLegacyDecoration(bubbleOverride){return bubbleOverride==='on'?'bubbles':'native';}
export function webLegacyDecoration(wall){return ['bubbles','stars','particles'].includes(wall)?wall:'native';}
export function staticWebWall(wall){return ['theme','image','none','dots','grid','aurora'].includes(wall)?wall:'theme';}

// Chat background and the theme's own live wallpaper are independent settings.
export const CHAT_BACKGROUND_CHOICES=Object.freeze(['bubbles','aurora','grid','none','dots']);
export function chatBackground(value,legacyDecoration){
  if(CHAT_BACKGROUND_CHOICES.includes(value)||value==='image')return value;
  return legacyDecoration==='bubbles'?'bubbles':'none';
}
export function liveWallpaperEnabled(map,theme,legacyDecoration){
  if(themeKey(theme)&&map&&typeof map==='object'&&!Array.isArray(map)&&Object.hasOwn(map,theme)&&typeof map[theme]==='boolean')return map[theme];
  return legacyDecoration!=='off';
}
export function writeLiveWallpaper(map,theme,enabled){
  const out={};
  if(map&&typeof map==='object'&&!Array.isArray(map))for(const [k,v] of Object.entries(map).slice(0,40))if(themeKey(k)&&typeof v==='boolean')out[k]=v;
  if(themeKey(theme))out[theme]=enabled===true;
  return out;
}

/** A local value is authoritative in memory only when its write failed.
 * Successful writes always read current storage, including other windows.
 * Read errors retain a last known value, not an unrelated theme default. */
export function createLocalDecorValue(storage,key,decode,encode){
  let last,sessionOnly=false;
  const get=fallback=>{
    if(sessionOnly)return last??fallback;
    try{
      const value=decode(storage().getItem(key));
      if(value!==undefined){last=value;return value;}
      return fallback;
    }catch{return last??fallback;}
  };
  const set=value=>{
    last=value;
    try{storage().setItem(key,encode(value));sessionOnly=false;}
    catch{sessionOnly=true;}
  };
  const ensure=fallback=>{
    if(sessionOnly)return false;
    try{
      const value=decode(storage().getItem(key));
      if(value!==undefined){last=value;return false;}
    }catch{
      // Do not write over unknown storage if the read failed. Keep the
      // migration default in memory until storage becomes readable again.
      if(last===undefined){last=fallback;return true;}
      return false;
    }
    set(fallback);
    return true;
  };
  return {get,set,ensure};
}

// Migrate only appearance fields that need normalization. Preserve a valid
// palette, text shape, local accent and unrelated preferences on old versions.
export function restoreWebChatPreferences(saved,defaults,themes){
  const old=saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{};
  const out={...defaults,...old,v:defaults.v};
  if(typeof out.theme!=='string'||!Object.hasOwn(themes,out.theme))out.theme=defaults.theme;
  if(!['s','m','l'].includes(out.font))out.font=defaults.font;
  if(!['sharp','soft','pill'].includes(out.round))out.round=defaults.round;
  if(typeof out.accent!=='string'||out.accent!==''&&!/^#[0-9a-f]{6}$/i.test(out.accent))out.accent=defaults.accent;
  out.decorationDefault=validDecorChoice(old.decorationDefault,true)?old.decorationDefault:webLegacyDecoration(old.wall);
  out.decorationByTheme=writeDecorChoice(old.decorationByTheme,null,null,true);
  const legacy=readDecorChoice(out.decorationByTheme,out.theme,out.decorationDefault,true);
  out.wall=chatBackground(old.wall,legacy);
  out.fxEconomy=old.fxEconomy===true;
  out.liveByTheme=writeLiveWallpaper(old.liveByTheme,null,null);
  if(!Object.hasOwn(out.liveByTheme,out.theme))
    out.liveByTheme=writeLiveWallpaper(out.liveByTheme,out.theme,liveWallpaperEnabled(out.liveByTheme,out.theme,legacy));
  return out;
}
