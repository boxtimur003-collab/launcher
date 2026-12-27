import * as te from 'react';
import {createLucideIcon as nn} from 'lucide-react';
import {CHAT_BACKGROUND_CHOICES,chatBackground,liveWallpaperEnabled,writeLiveWallpaper,readDecorChoice,createWebPreferenceStore,webAppearanceReset} from '../web/assets/decor-preferences.mjs';
import {themeFxSpeed,normalizeFxSpeed} from '../web/assets/live-fx.mjs';
// Synthetic external service boundaries only. Appearance controls below are exact source.
const tcApplyBg=()=>{},Xo=()=>({logout:async()=>{}}),tcIsAdmin=()=>false;
const useTcDevices=()=>[{audioinput:[],audiooutput:[],videoinput:[]},()=>{}],tcAudioPrefs=()=>({}),tcSetDevice=()=>{},tcBeep=()=>{},vn=()=>{};
const unavailable=()=>null;
const TcPermissionRows=unavailable,TcMeter=unavailable,TcGlobalVisualSettings=unavailable,TcTurnRelayCheck=unavailable,TcAdminDiag=unavailable,TcPin=unavailable,TcAccounts=unavailable,TcProfileEditor=unavailable;
const tcH = te.createElement;
const TcIc = {};
for (const [k, v] of Object.entries({"settings":[["path",{"d":"M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"}],["circle",{"cx":"12","cy":"12","r":"3"}]],"palette":[["circle",{"cx":"13.5","cy":"6.5","r":".5","fill":"currentColor"}],["circle",{"cx":"17.5","cy":"10.5","r":".5","fill":"currentColor"}],["circle",{"cx":"8.5","cy":"7.5","r":".5","fill":"currentColor"}],["circle",{"cx":"6.5","cy":"12.5","r":".5","fill":"currentColor"}],["path",{"d":"M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"}]],"image":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2","ry":"2"}],["circle",{"cx":"9","cy":"9","r":"2"}],["path",{"d":"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"}]],"download":[["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}],["polyline",{"points":"7 10 12 15 17 10"}],["line",{"x1":"12","x2":"12","y1":"15","y2":"3"}]],"x":[["path",{"d":"M18 6 6 18"}],["path",{"d":"m6 6 12 12"}]],"zoom-in":[["circle",{"cx":"11","cy":"11","r":"8"}],["line",{"x1":"21","x2":"16.65","y1":"21","y2":"16.65"}],["line",{"x1":"11","x2":"11","y1":"8","y2":"14"}],["line",{"x1":"8","x2":"14","y1":"11","y2":"11"}]],"zoom-out":[["circle",{"cx":"11","cy":"11","r":"8"}],["line",{"x1":"21","x2":"16.65","y1":"21","y2":"16.65"}],["line",{"x1":"8","x2":"14","y1":"11","y2":"11"}]],"chevron-left":[["path",{"d":"m15 18-6-6 6-6"}]],"chevron-right":[["path",{"d":"m9 18 6-6-6-6"}]],"headphone-off":[["path",{"d":"M21 14h-1.343"}],["path",{"d":"M9.128 3.47A9 9 0 0 1 21 12v3.343"}],["path",{"d":"m2 2 20 20"}],["path",{"d":"M20.414 20.414A2 2 0 0 1 19 21h-1a2 2 0 0 1-2-2v-3"}],["path",{"d":"M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 2.636-6.364"}]],"headphones":[["path",{"d":"M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"}]],"switch-camera":[["path",{"d":"M11 19H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"}],["path",{"d":"M13 5h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-5"}],["circle",{"cx":"12","cy":"12","r":"3"}],["path",{"d":"m18 22-3-3 3-3"}],["path",{"d":"m6 2 3 3-3 3"}]],"maximize":[["path",{"d":"M8 3H5a2 2 0 0 0-2 2v3"}],["path",{"d":"M21 8V5a2 2 0 0 0-2-2h-3"}],["path",{"d":"M3 16v3a2 2 0 0 0 2 2h3"}],["path",{"d":"M16 21h3a2 2 0 0 0 2-2v-3"}]],"minimize":[["path",{"d":"M8 3v3a2 2 0 0 1-2 2H3"}],["path",{"d":"M21 8h-3a2 2 0 0 1-2-2V3"}],["path",{"d":"M3 16h3a2 2 0 0 1 2 2v3"}],["path",{"d":"M16 21v-3a2 2 0 0 1 2-2h3"}]],"stethoscope":[["path",{"d":"M11 2v2"}],["path",{"d":"M5 2v2"}],["path",{"d":"M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"}],["path",{"d":"M8 15a6 6 0 0 0 12 0v-3"}],["circle",{"cx":"20","cy":"10","r":"2"}]],"bell":[["path",{"d":"M10.268 21a2 2 0 0 0 3.464 0"}],["path",{"d":"M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"}]],"sliders-horizontal":[["line",{"x1":"21","x2":"14","y1":"4","y2":"4"}],["line",{"x1":"10","x2":"3","y1":"4","y2":"4"}],["line",{"x1":"21","x2":"12","y1":"12","y2":"12"}],["line",{"x1":"8","x2":"3","y1":"12","y2":"12"}],["line",{"x1":"21","x2":"16","y1":"20","y2":"20"}],["line",{"x1":"12","x2":"3","y1":"20","y2":"20"}],["line",{"x1":"14","x2":"14","y1":"2","y2":"6"}],["line",{"x1":"8","x2":"8","y1":"10","y2":"14"}],["line",{"x1":"16","x2":"16","y1":"18","y2":"22"}]],"sun":[["circle",{"cx":"12","cy":"12","r":"4"}],["path",{"d":"M12 2v2"}],["path",{"d":"M12 20v2"}],["path",{"d":"m4.93 4.93 1.41 1.41"}],["path",{"d":"m17.66 17.66 1.41 1.41"}],["path",{"d":"M2 12h2"}],["path",{"d":"M20 12h2"}],["path",{"d":"m6.34 17.66-1.41 1.41"}],["path",{"d":"m19.07 4.93-1.41 1.41"}]],"moon":[["path",{"d":"M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"}]],"log-out":[["path",{"d":"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"}],["polyline",{"points":"16 17 21 12 16 7"}],["line",{"x1":"21","x2":"9","y1":"12","y2":"12"}]],"volume-2":[["path",{"d":"M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"}],["path",{"d":"M16 9a5 5 0 0 1 0 6"}],["path",{"d":"M19.364 18.364a9 9 0 0 0 0-12.728"}]],"mic":[["path",{"d":"M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"}],["path",{"d":"M19 10v2a7 7 0 0 1-14 0v-2"}],["line",{"x1":"12","x2":"12","y1":"19","y2":"22"}]],"keyboard":[["path",{"d":"M10 8h.01"}],["path",{"d":"M12 12h.01"}],["path",{"d":"M14 8h.01"}],["path",{"d":"M16 12h.01"}],["path",{"d":"M18 8h.01"}],["path",{"d":"M6 8h.01"}],["path",{"d":"M7 16h10"}],["path",{"d":"M8 12h.01"}],["rect",{"width":"20","height":"16","x":"2","y":"4","rx":"2"}]],"check":[["path",{"d":"M20 6 9 17l-5-5"}]],"video":[["path",{"d":"m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"}],["rect",{"x":"2","y":"6","width":"14","height":"12","rx":"2"}]],"user":[["path",{"d":"M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"}],["circle",{"cx":"12","cy":"7","r":"4"}]],"smartphone":[["rect",{"width":"14","height":"20","x":"5","y":"2","rx":"2","ry":"2"}],["path",{"d":"M12 18h.01"}]],"rotate-ccw":[["path",{"d":"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"}],["path",{"d":"M3 3v5h5"}]],"monitor":[["rect",{"width":"20","height":"14","x":"2","y":"3","rx":"2"}],["line",{"x1":"8","x2":"16","y1":"21","y2":"21"}],["line",{"x1":"12","x2":"12","y1":"17","y2":"21"}]]})) TcIc[k] = nn(k, v.map(([t, a], i) => [t, { ...a, key: i }]));

const TC_THEMES = {
  graphite: ['Графит', '#2a2a2e', '#22c55e'],
  midnight: ['Полночь', '#1a2440', '#5aa2ff'],
  aurora: ['Аврора', '#2a2038', '#c084fc'],
  forest: ['Лес', '#1d2a20', '#4ade80'],
  sunset: ['Закат', '#32231d', '#fb923c'],
  light: ['Светлая', '#eceef3', '#16a34a'],
  snow: ['Снег', '#172647', '#6aa8ff'],
  anime: ['Аниме', '#2e2046', '#e6a3ff'],
  cyber: ['Киберпанк', '#25103a', '#ff2e88'],
  neon: ['Неон', '#1d1745', '#8b5cff'],
  glass: ['Стекло', '#3d4468', '#c9b3ff'],
  autumn: ['Осень', '#2b1e13', '#f0802f'],
  matrix: ['Матрица', '#07200f', '#2bd96a'],
  minimal: ['Минимализм', '#1a1a1c', '#ff9a2e'],
  gradient: ['Градиент', '#32265c', '#ffb36b'],
  bubbles: ['Пузыри', '#253f53', '#99cce8'],
};
const TC_BASE = ['graphite', 'midnight', 'aurora', 'forest', 'sunset', 'light'];
/* эффект, который рисует сама тема: снег, лепестки, листья, матричный дождь */
const TC_THEME_FX = { glass:'stars', snow:'snow', anime:'petals', autumn:'leaves', matrix:'matrix' };
const TC_ACCENTS = ['#22c55e', '#5aa2ff', '#c084fc', '#f472b6', '#fb923c', '#facc15', '#2dd4bf'];
const TC_WALLS = { bubbles:'Пузыри', aurora:'Сияние', grid:'Сетка', none:'Без фона', dots:'Точки' };
const TC_DEF = {
  v: 5, theme: 'glass', accent: '', wall: 'none', scene: true, font: 'm', round: 'pill', ring: true, keys: true, decorationDefault:'native', decorationByTheme:{}, liveByTheme:{}, fastBubbles:false, fxEconomy:false,
  joinMuted: false, msgNotify: true, msgSound: true, msgPreview: true, noise: true, echo: true, agc: true, mirrorCircle: true, fxSpeeds: {},
};
const tcUiStore=createWebPreferenceStore(()=>localStorage,'tc.ui',TC_DEF,TC_THEMES);
let tcUi=tcUiStore.load();
const tcLegacyDecoration=()=>readDecorChoice(tcUi.decorationByTheme,tcUi.theme,tcUi.decorationDefault,true);
const tcThemeEffect=()=>liveWallpaperEnabled(tcUi.liveByTheme,tcUi.theme,tcLegacyDecoration())?TC_THEME_FX[tcUi.theme]||'':'';
const tcBubbles=()=>tcUi.wall==='bubbles';
const tcPref = (k) => tcUi[k];
const tcMicOpts = () => ({ echoCancellation: tcUi.echo, noiseSuppression: tcUi.noise, autoGainControl: tcUi.agc });


function tcApply() {
  const r = document.documentElement;
  window.tcFxKick?.();
  r.dataset.theme = tcUi.theme; r.dataset.scene = tcUi.scene === false ? 'off' : 'on'; r.dataset.fx = tcThemeEffect(); r.dataset.decoration=tcThemeEffect()||'off'; r.dataset.wall = chatBackground(tcUi.wall); r.dataset.fs = tcUi.font; r.dataset.round = tcUi.round;
  if (tcUi.accent) {
    const n = parseInt(tcUi.accent.slice(1), 16), lum = ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114);
    r.style.setProperty('--green', tcUi.accent);
    r.style.setProperty('--ink', lum > 150 ? '#10131a' : '#fff');
    r.style.setProperty('--green2', `color-mix(in srgb, ${tcUi.accent} 34%, var(--card))`);
  } else ['--green', '--ink', '--green2'].forEach((p) => r.style.removeProperty(p));
  tcApplyBg();
  const m = document.querySelector('meta[name=theme-color]');
  m && m.setAttribute('content', getComputedStyle(r).getPropertyValue('--rail').trim() || '#131315');
}
function tcSet(patch) {
  tcUi=tcUiStore.set(patch);
  tcApply();
}
tcApply();
window.addEventListener('storage',event=>{
  if(event.key!=='tc.ui'&&event.key!==null)return;
  tcUi=tcUiStore.refresh();tcApply();
  window.dispatchEvent(new Event('tc-ui-change'));
});


const TC_SETTING_GLYPHS={"audio-lines":[["path",{"d":"M2 10v3","key":"1fnikh"}],["path",{"d":"M6 6v11","key":"11sgs0"}],["path",{"d":"M10 3v18","key":"yhl04a"}],["path",{"d":"M14 8v7","key":"3a1oy3"}],["path",{"d":"M18 5v13","key":"123xd1"}],["path",{"d":"M22 10v3","key":"154ddg"}]],"audio-waveform":[["path",{"d":"M2 13a2 2 0 0 0 2-2V7a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0V4a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0v-4a2 2 0 0 1 2-2","key":"57tc96"}]],"mic-off":[["line",{"x1":"2","x2":"22","y1":"2","y2":"22","key":"a6p6uj"}],["path",{"d":"M18.89 13.23A7.12 7.12 0 0 0 19 12v-2","key":"80xlxr"}],["path",{"d":"M5 10v2a7 7 0 0 0 12 5","key":"p2k8kg"}],["path",{"d":"M15 9.34V5a3 3 0 0 0-5.68-1.33","key":"1gzdoj"}],["path",{"d":"M9 9v3a3 3 0 0 0 5.12 2.12","key":"r2i35w"}],["line",{"x1":"12","x2":"12","y1":"19","y2":"22","key":"x3vr5v"}]],"phone-incoming":[["polyline",{"points":"16 2 16 8 22 8","key":"1ygljm"}],["line",{"x1":"22","x2":"16","y1":"2","y2":"8","key":"1xzwqn"}],["path",{"d":"M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z","key":"foiqr5"}]],"message-square-text":[["path",{"d":"M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z","key":"1lielz"}],["path",{"d":"M13 8H7","key":"14i4kc"}],["path",{"d":"M17 12H7","key":"16if0g"}]],"lightbulb":[["path",{"d":"M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5","key":"1gvzjb"}],["path",{"d":"M9 18h6","key":"x1upvd"}],["path",{"d":"M10 22h4","key":"ceow96"}]]};
const TC_SETTING_ICON_BY_KEY={scene:'image',mirrorCircle:'switch-camera',noise:'audio-lines',echo:'audio-waveform',agc:'sliders-horizontal',joinMuted:'mic-off',ring:'phone-incoming',keys:'keyboard',msgNotify:'bell',msgSound:'volume-2',msgPreview:'message-square-text'};
function TcSettingGlyph({name}) {
  const nodes=TC_SETTING_GLYPHS[name];
  if(nodes)return tcH('svg',{width:19,height:19,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true,focusable:false},nodes.map(([tag,props],index)=>tcH(tag,{...props,key:index})));
  return tcH(TcIc[name]||TcIc.settings,{size:19,strokeWidth:1.8,'aria-hidden':true,focusable:false});
}
function TcNativeSwitch({label,hint,icon='settings',checked,onChange,disabled=false}) {
  const id=te.useId();
  return tcH('label',{className:'setting-switch'},
    tcH('span',{className:'setting-switch-copy setting-switch-with-icon'},tcH('span',{className:'setting-switch-icon','aria-hidden':true},tcH(TcSettingGlyph,{name:icon})),tcH('span',{className:'setting-switch-detail'},tcH('span',{className:'setting-switch-label',id:id+'-label'},label),hint&&tcH('small',{id:id+'-hint'},hint))),
    tcH('input',{type:'checkbox',role:'switch',checked,disabled,'aria-labelledby':id+'-label','aria-describedby':hint?id+'-hint':undefined,onChange:e=>onChange(e.target.checked)}));
}
function TcSwitch({ k, label, hint }) {
  const [, up] = te.useState(0);
  return tcH(TcNativeSwitch,{label,hint,icon:TC_SETTING_ICON_BY_KEY[k],checked:!!tcUi[k],onChange:checked=>{tcSet({[k]:checked});up(x=>x+1);}});
}
function TcSelect({ label, kind, items, onPick }) {
  const cur = tcAudioPrefs()[kind] || '';
  return tcH('label', { className: 'tc-field' }, tcH('span', null, label),
    tcH('select', { defaultValue: cur, onChange: (e) => onPick(e.target.value) },
      tcH('option', { value: '' }, 'По умолчанию'),
      items.map((d, i) => tcH('option', { key: d.deviceId + i, value: d.deviceId }, d.label || `Устройство ${i + 1}`))));
}
function TcLiveWallpaper({set}){
  const theme=tcUi.theme;
  if(!TC_THEME_FX[theme])return null;
  return tcH(TcNativeSwitch,{label:'Живые обои темы',icon:'appearance',hint:'Родная анимация выбранной темы. Не меняет фон чата.',checked:!!tcThemeEffect(),onChange:enabled=>set(current=>({liveByTheme:writeLiveWallpaper(current.liveByTheme,theme,enabled)}))});
}
function TcEffectSpeed({ set }) {
  const [reduced, setReduced] = te.useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  te.useEffect(() => {
    const m = matchMedia('(prefers-reduced-motion: reduce)'), change = () => setReduced(m.matches);
    m.addEventListener('change', change);
    return () => m.removeEventListener('change', change);
  }, []);
  if (reduced || !tcThemeEffect()&&!tcBubbles()) return null;
  const theme=tcUi.theme,speed=themeFxSpeed(tcUi.fxSpeeds,theme);
  return tcH('label', { className: 'tc-fx-speed' },
    tcH('span', null, tcH('b', null, 'Скорость эффекта'), tcH('output', null, speed.toFixed(1) + '×')),
    tcH('input', { type:'range', min:.5, max:1.5, step:.1, value:speed, 'aria-label':'Скорость эффекта',
      onChange:e => {const value=normalizeFxSpeed(Number(e.target.value));set(current=>({fxSpeeds:{...(current.fxSpeeds&&typeof current.fxSpeeds==='object'?current.fxSpeeds:{}),[theme]:value}}));} }),
    tcH('small', { className:'muted' }, 'Только для выбранной темы'));
}
let tcBubbleHintDismissed = false;
function TcBubbleHint() {
  const [closed, setClosed] = te.useState(() => { try { return tcBubbleHintDismissed || sessionStorage.getItem('tc.bubbleHint') === '1'; } catch { return tcBubbleHintDismissed; } });
  if (closed || !tcBubbles() || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  return tcH('div', { className:'tc-bubble-hint' },
    tcH('small', { className:'muted' }, 'Пузырьки убегают при приближении курсора. Поймайте быстрым нажатием или касанием.'),
    tcH('button', { type:'button', className:'btn small', onClick:()=>{tcBubbleHintDismissed=true;try{sessionStorage.setItem('tc.bubbleHint','1')}catch{}setClosed(true)} }, 'Понятно'));
}
function tcThemeTile(id, set) {
  const [name, , acc] = TC_THEMES[id];
  return tcH('button', { key: id, className: 'tc-theme' + (tcUi.theme === id ? ' on' : ''), 'data-t': id, 'aria-pressed': tcUi.theme === id, onClick: () => set({ theme: id }) },
    tcH('span', { className: 'tc-prev' }, tcH('i', { style: { background: acc } }), tcH('i', { className: 'c' }), tcH('i', { className: 'c w' }), TC_THEME_FX[id] && tcH('em', null, 'live')), name);
}

function TcUiIcon({name}){
  const paths={reply:"M9 10 3 16l6 6M3 16h10a7 7 0 0 0 0-14",copy:"M8 8h13v13H8zM3 16V3h13",edit:"M4 20l5-1 12-12-5-5L4 14zM14 4l5 5",trash:"M4 7h16M9 7V4h6v3m3 0-1 14H7L6 7m4 4v6m4-6v6",back:"m14 5-7 7 7 7",refresh:"M20 11a8 8 0 1 0-2 6M20 3v8h-8"};
  return tcH("svg",{viewBox:"0 0 24 24",width:19,height:19,fill:"none",stroke:"currentColor",strokeWidth:1.75,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true},tcH("path",{d:paths[name]||paths.back}));
}

function TcSettings({ initial, onClose }) {
  const soc = Xo();
  const [tab, setTab] = te.useState(initial || 'look');
  const [settingsHub,setSettingsHub]=te.useState(!initial);
  const [, up] = te.useState(0);
  te.useEffect(()=>{const refresh=()=>up(x=>x+1);window.addEventListener('tc-ui-change',refresh);return()=>window.removeEventListener('tc-ui-change',refresh);},[]);
  const [devs, load] = useTcDevices();
  const [installEv, setInstallEv] = te.useState(window.tcInstall || null);
  te.useEffect(() => { const f = () => setInstallEv(window.tcInstall); window.addEventListener('tc-install', f); return () => window.removeEventListener('tc-install', f); }, []);
  te.useEffect(() => { const f = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);
  const set = (p) => { tcSet(p); up((x) => x + 1); };
  const tabs = [['me','Аккаунт','account','Профиль и выход'], ['look','Оформление','appearance','Темы, фон и текст'], ['calls','Звонки и звук','calls','Микрофон, камера и устройства'], ['alerts','Уведомления','connection','Сообщения и звонки'], ['app','Приложение','updates','Установка и обновление'], ...(tcIsAdmin() ? [['pin','ПИН-код','admin','Доступ'],['accounts','Аккаунты','account','Пользователи'],['diag','Диагностика','connection','Проверка устройств'],['global-visuals','Общее оформление','admin','Видимость для всех']] : [])];
  const activeTab=tabs.some(t=>t[0]===tab)?tab:'me';
  const art=id=>tcH('img',{className:'tc-settings-art',src:'./assets/settings-icons/'+(tabs.find(t=>t[0]===id)?.[2]||'system')+'.webp',alt:'','aria-hidden':true,width:28,height:28,draggable:false,decoding:'async'});
  const open=id=>{setTab(id);setSettingsHub(false)};
  const disclosure=(key,title,hint,...children)=>tcH('details',{key,className:'tc-settings-disclosure'},tcH('summary',null,tcH('span',null,tcH('b',null,title),tcH('small',null,hint)),tcH('span',{className:'tc-settings-disclosure-chevron','aria-hidden':true},'⌄')),tcH('div',{className:'tc-settings-disclosure-body'},...children));
  const body = {
    look: [
      tcH('h4', { key: 'a' }, 'Тема'),
      tcH('div', { key: 'b', className: 'tc-themes' }, TC_BASE.map((id) => tcThemeTile(id, set))),
      disclosure('themes-extra','Тематические стили','Дополнительные варианты',tcH('div', { key: 'b2', className: 'tc-themes' }, Object.keys(TC_THEMES).filter((id) => !TC_BASE.includes(id)).map((id) => tcThemeTile(id, set)))),
      tcH('h4', { key: 'c' }, 'Цвет акцента'),
      tcH('div', { key: 'd', className: 'tc-sw-row' },
        tcH('button', { className: 'tc-dot auto' + (!tcUi.accent ? ' on' : ''), title: 'Из темы', onClick: () => set({ accent: '' }) }, 'A'),
        TC_ACCENTS.map((c) => tcH('button', { key: c, className: 'tc-dot' + (tcUi.accent === c ? ' on' : ''), style: { background: c }, onClick: () => set({ accent: c }), 'aria-label': c }))),
      tcH(TcSwitch, { key: 'theme-scene', k: 'scene', label: 'Рисованный фон темы', hint: 'Статичный пейзаж независимо от дополнительного фона чата. Своя картинка сохраняется.' }),
      tcH(TcLiveWallpaper,{key:'liveWallpaper',set}),
      tcH('h4', { key: 'e' }, 'Фон чата'),
      tcH('div', { key: 'f', className: 'tc-walls' }, CHAT_BACKGROUND_CHOICES.map(id =>
        tcH('button', { key: id, className: 'tc-wall' + (chatBackground(tcUi.wall) === id ? ' on' : ''), onClick: () => set({ wall: id }) },
          tcH('span', { className: 'tc-wp', 'data-w': id }), TC_WALLS[id]))),
      tcUi.wall==='image'&&tcH('small',{key:'legacy-image',className:'muted'},'Сохранён ваш прежний фон. Выберите другой, чтобы заменить его.'),
      disclosure('effects-extra','Движение и эффекты','Скорость, пузыри и экономия',tcBubbles()&&tcH(TcNativeSwitch,{key:'fastBubbles',icon:'appearance',label:'Быстрые пузыри',hint:'Более резкая реакция на курсор и короткая пауза.',checked:tcUi.fastBubbles===true,onChange:enabled=>set({fastBubbles:enabled})}),
      tcH(TcNativeSwitch,{key:'fxEconomy',icon:'appearance',label:'Экономия эффектов',hint:'Меньше частиц и кадров. На слабых устройствах включается автоматически; звонки не замедляются.',checked:tcUi.fxEconomy===true,onChange:enabled=>set({fxEconomy:enabled})}),
      tcH(TcEffectSpeed, { key: 'fxspeed', set }),
      tcH(TcBubbleHint, { key: 'bubblehint' })),
      disclosure('text-extra','Текст и сообщения','Размер и форма',tcH('h4', { key: 'g' }, 'Размер текста'),
      tcH('div', { key: 'h', className: 'tc-seg' }, [['s', 'Мелкий'], ['m', 'Обычный'], ['l', 'Крупный']].map(([id, n]) => tcH('button', { key: id, className: tcUi.font === id ? 'on' : '', onClick: () => set({ font: id }) }, n))),
      tcH('h4', { key: 'i' }, 'Форма сообщений'),
      tcH('div', { key: 'j', className: 'tc-seg' }, [['sharp', 'Строгая'], ['soft', 'Мягкая'], ['pill', 'Округлая']].map(([id, n]) => tcH('button', { key: id, className: tcUi.round === id ? 'on' : '', onClick: () => set({ round: id }) }, n)))),
    ],
    calls: [
      tcH(TcPermissionRows,{key:'p',onChange:load}),
      tcH(TcSelect, { key: 'm', label: 'Микрофон', kind: 'mic', items: devs.audioinput, onPick: (v) => { tcSetDevice('mic', v); up((x) => x + 1); } }),
      tcH(TcMeter, { key: 'mm', device: tcAudioPrefs().mic }),
      devs.audiooutput.length > 0 && tcH(TcSelect, { key: 's', label: 'Динамик', kind: 'speaker', items: devs.audiooutput, onPick: (v) => tcSetDevice('speaker', v) }),
      devs.audiooutput.length > 0 && tcH('button', { key: 'sb', className: 'btn small tc-fit', onClick: () => tcBeep(tcAudioPrefs().speaker) }, 'Проверить звук'),
      tcH(TcSelect, { key: 'c', label: 'Камера', kind: 'camera', items: devs.videoinput, onPick: (v) => tcSetDevice('camera', v) }),
      tcH(TcSwitch,{key:'mirror',k:'mirrorCircle',label:'Отражать предпросмотр кружочка',hint:'Получатели увидят исходную запись'}),
      tcH('h4', { key: 'h1' }, 'Обработка голоса'),
      tcH(TcSwitch, { key: 'n', k: 'noise', label: 'Шумоподавление', hint: 'Применится при следующем входе в звонок' }),
      tcH(TcSwitch, { key: 'e', k: 'echo', label: 'Эхоподавление' }),
      tcH(TcSwitch, { key: 'g', k: 'agc', label: 'Автоматическая громкость' }),
      tcH('h4', { key: 'h2' }, 'Поведение'),
      tcH(TcSwitch, { key: 'jm', k: 'joinMuted', label: 'Входить в групповой звонок без звука', hint: 'Микрофон будет выключен в окне подключения' }),
      tcH(TcSwitch, { key: 'rg', k: 'ring', label: 'Мелодия входящего звонка' }),
      tcH(TcSwitch, { key: 'ky', k: 'keys', label: 'Горячие клавиши в звонке', hint: 'M — микрофон, D — звук, V — камера, F — во весь экран' }),
    ],
    alerts: [
      tcH('p', { key: 'p', className: 'muted' }, 'Сообщения и звонки, пока вкладка в фоне или открыт другой чат.'),
      tcH('button', { key: 'b', className: 'btn green', onClick: () => (typeof Notification !== 'undefined' ? Notification.requestPermission() : Promise.resolve()).then(() => up((x) => x + 1)) },
        typeof Notification === 'undefined' ? 'Не поддерживается браузером' : Notification.permission === 'granted' ? '✓ Уведомления браузера включены' : Notification.permission === 'denied' ? 'Заблокированы в браузере' : 'Разрешить уведомления'),
      tcH(TcSwitch, { key: 'n1', k: 'msgNotify', label: 'Уведомлять о новых сообщениях' }),
      tcH(TcSwitch, { key: 'n2', k: 'msgSound', label: 'Звук сообщения' }),
      tcH(TcSwitch, { key: 'n3', k: 'msgPreview', label: 'Показывать текст сообщения', hint: 'Иначе будет только «Новое сообщение»' }),
      tcH('button', { key: 't', className: 'btn', onClick: () => window.tcTestNotice?.() }, 'Показать пример'),
    ],
    'global-visuals':[tcH(TcGlobalVisualSettings,{key:'global-visuals'})],
    diag: [tcH(TcTurnRelayCheck,{key:'turn-relay'}),tcH(TcAdminDiag, { key: 'dg' })],
    pin: [tcH(TcPin, { key: 'pn' })],
    accounts: [tcH(TcAccounts, {key:'accounts'})],
    me: [
      tcH(TcProfileEditor, { key: 'u' }),
      tcH('button', { key: 'o', className: 'btn danger', onClick: () => { onClose(); vn(soc.logout()); } }, 'Выйти из аккаунта'),
    ],
    app: [
      tcH('button', { key: 'update', className: 'btn green tc-site-update', 'data-update-site': true, title: 'Очистить кеш сайта без выхода из аккаунта' }, '↻ Обновить сайт'),
      tcH('p',{key:'update-hint',className:'muted'},'Обновляет файлы сайта. Вход и настройки сохраняются.'),
      installEv && tcH('button', { key: 'i', className: 'btn green', onClick: () => installEv.prompt().then(() => { window.tcInstall = null; setInstallEv(null); }) }, 'Установить как приложение'),
      tcH('button', { key: 'r', className: 'btn', onClick: () => { tcSet(webAppearanceReset(TC_DEF)); up((x) => x + 1); } }, 'Сбросить оформление'),
      tcH('button', { key: 'o', className: 'btn danger', onClick: () => { onClose(); vn(soc.logout()); } }, 'Выйти из аккаунта'),
    ],
  };
  return tcH('div', { className:'modal-bg',onMouseDown:onClose },
    tcH('div',{className:'tc-settings tc-settings-grouped'+(settingsHub?' tc-settings-show-hub':''),role:'dialog','aria-modal':true,'aria-label':'Настройки',onMouseDown:e=>e.stopPropagation()},
      tcH('nav',{className:'tc-snav','aria-label':'Разделы настроек'},
        tcH('div',{className:'tc-snav-head'},tcH('b',null,'Настройки'),tcH('button',{type:'button',className:'ico tc-settings-hub-close',onClick:onClose,'aria-label':'Закрыть'},tcH(TcIc.x,{size:18}))),
        tabs.map(([id,n,icon,hint])=>tcH(te.Fragment,{key:id},id==='pin'&&tcH('div',{className:'tc-settings-owner-heading'},'Для владельца'),tcH('button',{key:id,type:'button',className:'tc-settings-nav-item'+(activeTab===id?' on':''),onClick:()=>open(id),'aria-current':activeTab===id?'page':undefined},art(id),tcH('span',null,tcH('b',null,n),tcH('small',null,hint)),tcH('span',{className:'tc-settings-chevron','aria-hidden':true},'›'))))),
      tcH('section',{className:'tc-sbody'},
        tcH('div',{className:'tc-shead'},tcH('button',{type:'button',className:'ico tc-settings-back',onClick:()=>setSettingsHub(true),'aria-label':'К разделам настроек'},tcH(TcUiIcon,{name:'back'})),art(activeTab),tcH('b',null,tabs.find(t=>t[0]===activeTab)[1]),tcH('button',{type:'button',className:'btn tc-site-update','data-update-site':true,'aria-label':'Обновить сайт',title:'Обновить сайт без выхода из аккаунта'},tcH(TcUiIcon,{name:'refresh'}),tcH('span',null,'Обновить')),tcH('button',{type:'button',className:'ico',onClick:onClose,'aria-label':'Закрыть'},tcH(TcIc.x,{size:18}))),
        tcH('div',{className:'tc-scroll',key:activeTab},body[activeTab]))));
}

export {TcSettings};
