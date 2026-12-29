import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const files=['src/renderer/pages/Settings.tsx','src/mobile/AppearancePanel.tsx','src/renderer/components/OwnerSection.tsx','src/renderer/components/FlipSetting.tsx','src/renderer/components/GlobalVisualControls.tsx','src/renderer/components/DecorationSettings.tsx'];
test('all explicit desktop and mobile boolean settings get meaningful icon props, while fallback remains available',()=>{
 let count=0;for(const f of files){const s=readFileSync(f,'utf8');for(const m of s.matchAll(/<SettingSwitch\s+([^>]*?)\blabel=/g)){count++;assert.match(m[1],/icon=\{[A-Z]\w*\}/,f);}}
 assert.equal(count,19);
 const decoration=readFileSync('src/renderer/components/DecorationSettings.tsx','utf8');
 assert.match(decoration,/icon=\{BatteryLow\} label="Экономия эффектов"/);
 assert.match(decoration,/<SettingSwitch\s+icon=\{Trees\} label="Живой пейзаж"[^>]*checked=\{landscape\} onChange=\{setLandscape\}/);
 assert.match(decoration,/import\s*\{[^}]*\bTrees\b[^}]*\}\s*from 'lucide-react'/);
 const component=readFileSync('src/renderer/components/SettingSwitch.tsx','utf8');assert.match(component,/icon:Icon=Settings2/);assert.match(component,/aria-hidden="true"/);assert.match(component,/type="checkbox" role="switch"/);assert.match(component,/aria-labelledby/);
});
test('every web settings switch has an explicit per-key pictogram with a safe fallback',()=>{
 const s=readFileSync('web/assets/chat-tc2.js','utf8'),map=s.match(/const TC_SETTING_ICON_BY_KEY=\{([^}]+)\}/)?.[1];assert.ok(map);const section=s.slice(s.indexOf('function TcSettings('),s.indexOf('function TcSettings(')+18000);const keys=Array.from(section.matchAll(/tcH\(TcSwitch,\s*\{[^}]*?\bk:\s*'([^']+)'/g),m=>m[1]);assert.equal(keys.length,11);for(const k of keys)assert.match(map,new RegExp('(?:^|,)'+k+':'));assert.match(s,/TcIc\[name\]\|\|TcIc.settings/);assert.match(s,/TcNativeSwitch,\{icon:'lightbulb',label:'Новогодняя гирлянда'/);assert.match(s,/aria-labelledby/);
});
test('new styling is isolated and retains no additional pointer hit target or inaccessible labels',()=>{
 const css=readFileSync('web/assets/setting-row-icons.css','utf8');assert.match(css,/pointer-events:none/);assert.match(css,/minmax\(0,1fr\)/);assert.match(css,/max-width:380px/);for(const f of ['web/index.html','src/mobile/main.tsx','src/renderer/main.tsx'])assert.match(readFileSync(f,'utf8'),/setting-row-icons.css/);
});
