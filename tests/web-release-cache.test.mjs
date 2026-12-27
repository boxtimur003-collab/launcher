import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('web entry, changed decoration modules, and offline cache use the same release revision',()=>{
 const index=read('web/index.html'),sw=read('web/sw.js'),chat=read('web/assets/chat-tc2.js'),effects=read('web/assets/chat-fx.mjs');
 const version=index.match(/chat-tc2\.js\?v=(\d+)/)?.[1];
 assert.ok(version);
 assert.match(sw,new RegExp("const CACHE='timor-web-v"+version+"'"));
 for(const name of ['decor-preferences','chat-fx','live-fx']) assert.ok(chat.includes(name+'.mjs?v='+version),name);
 assert.ok(effects.includes('live-fx.mjs?v='+version));
 assert.ok(chat.includes('turn-selftest.mjs?v=3'));
 assert.ok(index.includes('turn-relay-layout.css?v=1'));
 assert.ok(index.includes('web-ui-polish.css?v=4'));
 assert.ok(index.includes('accounts.css?v=55'));
 assert.ok(index.includes('call-layout.css?v=2'));
 assert.ok(!chat.includes('user-capability-admin.mjs'));
 assert.ok(!chat.includes('call-voice-v2.mjs'));
 assert.match(sw,/cache:'no-cache'/);
});

test('settings disclosure is a native accessible detail and keeps existing choices/owner gate',()=>{
 const mobile=read('src/mobile/AppearancePanel.tsx'),hub=read('src/mobile/SettingsTab.tsx'),css=read('src/mobile/mobile-settings.css'),web=read('web/assets/chat-tc2.js');
 assert.match(mobile,/<details className="settings-disclosure"><summary>/);assert.match(mobile,/<AppearanceGroup title="Значок и заставка"[^>]*><LauncherIconPicker/);assert.match(mobile,/<AppearanceGroup title="Фон чата и эффекты"[^>]*><DecorationSettings style=\{prefs.style\} motion=\{prefs.motion\} nativeSelect/);
 assert.match(mobile,/STYLES\.map\(style/);assert.match(mobile,/prefs.update\(\{scene:checked\}\)/);assert.match(mobile,/prefs.update\(\{motion:checked\}\)/);assert.match(hub,/owner && <Section title="Для владельца">/);assert.match(hub,/page === 'admin' && owner/);assert.match(hub,/<PermissionChecklist/);assert.match(hub,/<TurnRelayCheck/);
 assert.match(css,/settings-disclosure:not\(\[open\]\)>\.settings-disclosure-body\{display:none\}/);assert.match(css,/min-height:56px/);
 const settings=web.slice(web.indexOf('function TcSettings({'),web.indexOf('function TcSettingsHost()'));
 assert.match(settings,/tcH\('details',\{key,className:'tc-settings-disclosure'\},tcH\('summary'/);assert.match(settings,/disclosure\('themes-extra'/);assert.match(settings,/disclosure\('effects-extra'/);assert.match(settings,/disclosure\('text-extra'/);assert.match(settings,/CHAT_BACKGROUND_CHOICES\.map/);assert.match(settings,/tcH\(TcPermissionRows/);assert.match(settings,/tcH\(TcTurnRelayCheck/);assert.match(settings,/tcIsAdmin\(\) \?/);assert.match(settings,/id==='pin'&&tcH\('div',\{className:'tc-settings-owner-heading'\}/);
});

test('actual website settings render keeps advanced controls inside closed native disclosures',async()=>{
 const {runInNewContext}=await import('node:vm');const web=read('web/assets/chat-tc2.js'),source=web.slice(web.indexOf('function TcSettings({'),web.indexOf('function TcSettingsHost()'));
 const h=(type,props,...children)=>({type,props,children});const markers=['TcNativeSwitch','TcSwitch','TcLiveWallpaper','TcEffectSpeed','TcBubbleHint','TcPermissionRows','TcSelect','TcMeter','TcGlobalVisualSettings','TcTurnRelayCheck','TcAdminDiag','TcPin','TcAccounts','TcProfileEditor','TcUiIcon'];
 const stub=Object.fromEntries(markers.map(key=>[key,key]));const flatten=(tree)=>Array.isArray(tree)?tree.flatMap(flatten):tree&&typeof tree==='object'?[tree,...flatten(tree.children)]:[];
 const render=(initial,admin)=>flatten(runInNewContext(source+'\nTcSettings({initial,onClose(){}})',{...stub,initial,te:{useState:v=>[v,()=>{}],useEffect(){},Fragment:'fragment'},tcH:h,Xo:()=>({logout(){}}),useTcDevices:()=>[{audioinput:[],audiooutput:[],videoinput:[]},()=>{}],window:{},tcIsAdmin:()=>admin,TC_BASE:['classic'],TC_THEMES:{classic:{},extra:{}},tcThemeTile:id=>h('theme',{id}),tcUi:{wall:'bubbles',font:'m',round:'soft'},TC_ACCENTS:[],CHAT_BACKGROUND_CHOICES:['bubbles','none'],CHAT_BACKGROUND:[],TC_WALLS:{bubbles:'Пузыри',none:'Нет'},chatBackground:x=>x,tcBubbles:()=>true,tcAudioPrefs:()=>({}),TcIc:{x:'close'}}));
 const root=render('look',false);const groups=root.filter(n=>n.type==='details');assert.equal(groups.length,3);assert.ok(groups.every(n=>n.props.open===undefined));assert.ok(root.some(n=>n.type==='theme'&&n.props.id==='classic'));assert.ok(flatten(groups[0]).some(n=>n.type==='theme'&&n.props.id==='extra'));assert.ok(flatten(groups[1]).some(n=>n.type==='TcNativeSwitch'&&n.props.key==='fastBubbles'));assert.ok(flatten(groups[1]).some(n=>n.type==='TcNativeSwitch'&&n.props.key==='fxEconomy'));assert.ok(root.some(n=>n.type==='button'&&n.props.key==='bubbles'));assert.ok(!root.some(n=>n.props?.className==='tc-settings-owner-heading'));
 const owner=render('look',true);assert.equal(owner.filter(n=>n.props?.className==='tc-settings-owner-heading').length,1);assert.equal(owner.filter(n=>n.props?.className?.startsWith('tc-settings-nav-item')).length,9);assert.ok(render('diag',true).some(n=>n.type==='TcTurnRelayCheck'));assert.ok(render('calls',false).some(n=>n.type==='TcPermissionRows'));
});
