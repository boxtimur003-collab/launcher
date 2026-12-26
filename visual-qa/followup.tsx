import React from 'react';
import {createRoot} from 'react-dom/client';
import {Globe2,Search,MessageSquare,Settings,Monitor,Palette,User,Gamepad2} from 'lucide-react';
import '@fontsource-variable/inter';
import '../src/renderer/styles/tokens.css';
import '../src/renderer/styles/app.css';
import '../src/renderer/styles/telegram.css';
import '../src/renderer/styles/styles.css';
import '../src/renderer/styles/calls.css';
import '../src/renderer/styles/chat-composer.css';
import '../src/renderer/styles/theme-scenes.css';
import '../src/renderer/styles/theme-scenes-desktop.css';
import '../src/renderer/styles/overlay-surfaces.css';
import '../src/renderer/styles/attachment-fit.css';
import '../web/assets/setting-switch.css';
import '../web/assets/setting-row-icons.css';
import '../src/renderer/styles/map-catalog.css';
import {HelpReadiness} from '../src/renderer/components/HelpReadiness';
import {Fold} from '../src/renderer/components/Fold';
import {LocalWorldImport} from '../src/renderer/components/MapPreview';
import {SettingSwitch} from '../src/renderer/components/SettingSwitch';
const q=new URLSearchParams(location.search),page=q.get('page')==='maps'?'maps':'help',status=q.get('status')??'ready';
window.__qaCalls={external:0,imported:0,folder:0};
Object.defineProperty(window,'timor',{value:Object.freeze({system:Object.freeze({windowsDesktop:async()=>q.get('platform')!=='unavailable',openExternal:()=>{window.__qaCalls.external++;throw Error('QA never opens external apps');}})})});
function Help(){return <div className="page"><div className="page-head"><h1>Настройки</h1></div><div className="settings"><nav className="settings-nav" aria-label="Разделы настроек">{[[User,'Аккаунт'],[Gamepad2,'Игра'],[Palette,'Оформление'],[MessageSquare,'Общение'],[Monitor,'Система'],[Settings,'Приложение']].map(([Icon,name])=><button type="button" className={'settings-nav-item'+(name==='Общение'?' active':'')} key={String(name)}><Icon size={28}/><span>{name}</span></button>)}</nav><div className="settings-group"><div className="settings-group-heading"><h2>Общение</h2><p className="muted small">Звонки, чаты и локальная инструкция помощи.</p></div><Fold title="Микрофон, динамики и камера"><p className="muted">Синтетическое содержимое закрытого раздела.</p></Fold><Fold title="Чаты и данные" defaultOpen><div className="row"><MessageSquare size={18}/><span>Настройки чата · синтетический пример</span></div></Fold><Fold title="Помощь владельца" defaultOpen><HelpReadiness/></Fold></div></div></div>}
function Maps(){return <div className="page modrinth-page"><div className="page-head"><h1>Modrinth</h1><select aria-label="Инстанс для установки"><option>QA Fabric — 1.21.1</option></select></div><div className="tabs" role="tablist">{['Моды','Модпаки','Ресурспаки','Шейдеры','Карты и миры'].map(name=><button type="button" role="tab" className={'tab'+(name==='Карты и миры'?' active':'')} aria-selected={name==='Карты и миры'} key={name}>{name}</button>)}</div><section className="card"><h2><Globe2 size={20}/> Миры и карты Java Edition</h2><p className="muted">Здесь можно добавить отдельный ZIP мира после проверки или просмотреть карты, опубликованные авторами на Modrinth. Modrinth не выделяет миры в отдельный тип проектов.</p><p>Инстанс: <b>QA Fabric</b> · Minecraft 1.21.1 · Fabric 0.16.0</p><LocalWorldImport busy={status==='busy'} importing={status==='importing'} running={status==='running'} onImport={()=>{window.__qaCalls.imported++;throw Error('QA never imports files');}} onOpenFolder={()=>{window.__qaCalls.folder++;throw Error('QA never opens folders');}}/><h3>Карты на Modrinth</h3><p className="muted small">Поиск проверяет специальную метку Better Worlds. Совпадение версии не подтверждает, что архив можно импортировать отдельно.</p><div className="map-search-controls"><input aria-label="Поиск карт" placeholder="Например, паркур, Skyblock…" readOnly/><button className="btn" type="button" disabled><Search size={16}/> Найти на Modrinth</button><div className="map-compatible"><SettingSwitch label="Только эта версия и загрузчик" checked={false} onChange={()=>{}}/></div></div><p className="muted small">Показано 0 выпусков · синтетические данные</p><h3>Миры в выбранном инстансе</h3><p className="muted">Миров пока нет.</p></section></div>}
function App(){return <div className="app"><header className="titlebar" style={{paddingInline:14}}><b>Timor Launcher · QA</b></header><div className="body"><aside className="sidebar"><nav>{['Главная','Сборки','Чаты','Modrinth','Настройки'].map(name=><button className={'nav-item'+((page==='help'?name==='Настройки':name==='Modrinth')?' active':'')} key={name}>{name}</button>)}</nav></aside><main className="main">{page==='help'?<Help/>:<Maps/>}</main></div></div>}
createRoot(document.getElementById('root')!).render(<App/>);
