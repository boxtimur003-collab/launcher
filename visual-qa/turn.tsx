import React from 'react';
import {createRoot} from 'react-dom/client';
import {TurnRelayCheck} from '../src/renderer/components/TurnRelayCheck';
import {TcTurnRelayCheck} from './web-entry';
import {hang,revoke,restore,onlyUDP,onlyTCP} from './synthetic';
import '@fontsource-variable/inter';
import './fixture.css';
const params=new URLSearchParams(location.search),platform=params.get('platform')??'web';
async function start(){
 if(platform==='web'){
  await import('../web/assets/chat-tc2.css');await import('../web/assets/theme.css');await import('../web/assets/accounts.css');await import('../web/assets/setting-switch.css');await import('../web/assets/web-ui-polish.css');await import('../web/assets/turn-relay-layout.css');
 }else{
  await import('../src/renderer/styles/tokens.css');await import('../src/renderer/styles/app.css');await import('../src/renderer/styles/styles.css');await import('../src/renderer/styles/telegram.css');await import('../web/assets/setting-switch.css');
  if(platform==='android'){await import('../src/mobile/mobile.css');await import('../src/mobile/mobile-settings.css');}
 }
 document.documentElement.dataset.qaPlatform=platform;
 createRoot(document.getElementById('root')!).render(<App/>);
}
function Controls(){return <nav className="qa-controls" aria-label="Только синтетические сценарии"><button type="button" onClick={hang}>QA: задержать</button><button type="button" onClick={revoke}>QA: сменить аккаунт</button><button type="button" onClick={restore}>QA: вернуть владельца</button><button type="button" onClick={onlyUDP}>QA: только UDP</button><button type="button" onClick={onlyTCP}>QA: только TCP</button></nav>}
function App(){return <div className="qa-shell"><header><b>Timor · изолированная QA · {platform}</b><Controls/></header>{platform==='web'?<main className="qa-main"><div className="tc-settings tc-settings-grouped"><nav className="tc-snav"><b>Разделы настроек</b><button className="tc-settings-nav-item on">Диагностика</button></nav><section className="tc-sbody"><header className="tc-shead"><b>Диагностика сети</b></header><div className="tc-scroll"><TcTurnRelayCheck/></div></section></div></main>:platform==='android'?<main className="qa-main"><div className="scroll settings settings-hub"><div className="settings-content settings-detail"><section className="settings-section"><h3>Диагностика сети</h3><TurnRelayCheck className="rowbtn"/></section></div></div></main>:<main className="qa-main"><div className="qa-desktop-frame"><aside className="sidebar"><nav><button className="nav-item active">Настройки</button></nav></aside><div className="main"><div className="page"><div className="page-head"><h1>Диагностика сети</h1></div><div className="settings"><section className="card"><TurnRelayCheck/></section></div></div></div></div></main>}</div>}
void start();
