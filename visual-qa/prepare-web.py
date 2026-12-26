"""Generate the actual appearance-only fixture from the current checked-out web code.
The extracted blocks contain ordinary visual controls only. Never load the full
web app, login/provider, or any production session. Runs at QA branch build time.
"""
from pathlib import Path
import hashlib,json,os
root=Path(__file__).resolve().parent.parent
src=(root/'web/assets/chat-tc2.js').read_text(encoding='utf-8')
def extract(start,end,after=0):
    a=src.index(start,after);b=src.index(end,a+len(start));return src[a:b]
blocks=[
    extract('const TC_THEMES =','const tcUiStore='),
    extract('const tcUiStore=','const tcPref ='),
    extract('const TC_SETTING_GLYPHS=','function TcSelect('),
    extract('function TcLiveWallpaper(','function TcPin('),
    extract('function tcApply()','/* ---------- устройства ---------- */')
]
a=src.index('    look: [',src.index('function TcSettings('));b=src.index('\n    calls: [',a)
look=src[a+len('    look: '):b].strip()
assert look.endswith('],')
look=look[:-1]
kickstart=src.index('window.tcFxKick=mountChatEffects(');kickend=src.index(';',kickstart)
kick=src[kickstart:kickend+1]
imports="""import React from 'react';
import {createRoot} from 'react-dom/client';
import {Palette,Image,Settings2} from 'lucide-react';
import '../web/assets/chat-tc2.css';
import '../web/assets/theme.css';
import '../web/assets/accounts.css';
import '../web/assets/setting-switch.css';
import '../web/assets/setting-row-icons.css';
import '../web/assets/web-ui-polish.css';
import '../web/assets/theme-scenes.css';
import '../web/assets/overlay-surfaces.css';
import './fixture-base.css';
import {CHAT_BACKGROUND_CHOICES,chatBackground,liveWallpaperEnabled,writeLiveWallpaper,readDecorChoice,createWebPreferenceStore} from '../web/assets/decor-preferences.mjs';
import {themeFxSpeed,normalizeFxSpeed} from '../web/assets/live-fx.mjs';
import {mountChatEffects} from '../web/assets/chat-fx.mjs';
import {installProbe} from './probe';
const te=React,tcH=React.createElement,TcIc={appearance:Palette,image:Image,settings:Settings2};
function tcApplyBg(){} // Fixture cannot read a user's own background image.
"""
fixture=imports+'\n'.join(blocks)+'\nfunction lookBody(set){return '+look+';}\n'+kick+"""
function WebFixture(){
 const [settings,setSettings]=te.useState(true),[,up]=te.useState(0);
 te.useEffect(()=>{window.tcFxKick?.();},[settings]);
 const set=p=>{tcSet(p);up(x=>x+1);};
 return tcH('div',{className:'qa-web-shell'},
   tcH('div',{className:'qa-top'},tcH('b',null,'TimurCalls · QA'),tcH('button',{className:'btn green',onClick:()=>setSettings(v=>!v)},settings?'Тестовый чат':'Оформление')),
   settings?tcH('div',{className:'qa-web-settings'},tcH('div',{className:'tc-settings tc-settings-grouped'},tcH('nav',{className:'tc-snav','aria-label':'Разделы настроек'},tcH('div',{className:'tc-snav-head'},tcH('b',null,'Настройки')),tcH('button',{className:'tc-settings-nav-item on'},tcH('span',null,'◇'),tcH('span',null,tcH('b',null,'Оформление'),tcH('small',null,'Тема, фон и эффекты')))),tcH('section',{className:'tc-sbody'},tcH('header',{className:'tc-shead'},tcH('b',null,'Оформление')),tcH('div',{className:'tc-scroll'},lookBody(set))))):
   tcH('div',{className:'chat'},tcH('p',{className:'qa-state'},'Тема: '+tcUi.theme+' · фон: '+tcUi.wall+' · быстрые: '+(tcUi.fastBubbles?'вкл':'выкл')+' · экономия: '+(tcUi.fxEconomy?'вкл':'авто')+' · скорость: '+themeFxSpeed(tcUi.fxSpeeds,tcUi.theme)+'×'),tcH('div',{className:'msgs'},tcH('div',{className:'msg'},tcH('div',{className:'bubble'},'Локальный тестовый чат, не аккаунт')),tcH('div',{className:'msg mine'},tcH('div',{className:'bubble'},'Фон, движение и экономия независимы.'))))
 );
}
createRoot(document.getElementById('root')).render(tcH(WebFixture));
installProbe();
"""
for forbidden in ['firebaseapp.com','firebaseio.com','GoogleAuthProvider','signInWithCredential','tcIsAdmin','Yr.currentUser','function TcSettings','function cH()','Xo()']:
    assert forbidden not in fixture,forbidden
(root/'visual-qa/web.tsx').write_text(fixture,encoding='utf-8')
paths=[
 'src/renderer/components/CatalogFilters.tsx','src/renderer/components/ThemedSelect.tsx',
 'src/renderer/components/DecorationSettings.tsx','src/renderer/components/ChatScroll.tsx',
 'src/renderer/components/StyleFx.tsx','src/renderer/bubblePreference.ts','src/renderer/ambientPerformance.ts',
 'src/renderer/pages/Modrinth.tsx','src/shared/catalogFilters.ts',
 'src/mobile/AppearancePanel.tsx','src/renderer/styles/overlay-surfaces.css','src/renderer/styles/catalog-filters.css','src/renderer/components/themed-select.css','src/mobile/chatMenu.css','web/assets/overlay-surfaces.css','web/assets/web-ui-polish.css','web/assets/chat-fx.mjs','web/assets/live-fx.mjs',
 'web/assets/decor-preferences.mjs','web/assets/chat-tc2.js','web/assets/theme.css','web/assets/theme-scenes.css']
receipt={'commit':os.getenv('GITHUB_SHA','isolated-local-source'),'source_sha256':{p:hashlib.sha256((root/p).read_bytes()).hexdigest() for p in paths},'generated_web_fixture_sha256':hashlib.sha256(fixture.encode()).hexdigest(),'scope':'visual component fixture only; no auth/Firebase/native execution'}
out=root/'qa-results'
out.mkdir(exist_ok=True)
(out/'source-hashes.json').write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps(receipt,indent=2))
