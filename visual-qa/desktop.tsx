import {useState,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import '@fontsource-variable/inter';
import '../src/renderer/styles/tokens.css';
import '../src/renderer/styles/app.css';
import '../src/renderer/styles/telegram.css';
import '../src/renderer/styles/styles.css';
import '../src/renderer/styles/calls.css';
import '../src/renderer/styles/chat-composer.css';
import '../src/renderer/styles/theme-scenes.css';
import '../src/renderer/styles/theme-scenes-desktop.css';
import '../src/renderer/styles/attachment-fit.css';
import '../web/assets/setting-switch.css';
import '../web/assets/setting-row-icons.css';
import './fixture-base.css';
import {Modal} from '../src/renderer/components/ui';
import {CatalogFilters} from '../src/renderer/components/CatalogFilters';
import {ModrinthHitCard} from '../src/renderer/components/ModrinthHitCard';
import {DecorationSettings} from '../src/renderer/components/DecorationSettings';
import {useInitializeChatPreferences} from '../src/renderer/bubblePreference';
import {mountAmbientActivity} from '../src/renderer/ambientPerformance';
import {applyThemeScene,loadThemeScene} from '../src/renderer/themeScene';
import {STYLES} from '../src/shared/styles';
import {FALLBACK_CATALOG_CATEGORIES,catalogSearchFacets,catalogVisibleHits,reconcileCatalogSelection,type CatalogSearchOptions} from '../src/shared/catalogFilters';
import type {ContentKind,ModrinthHit,StyleName} from '../src/shared/types';
import {NativeState,NativeChat} from './native-common';
import {installProbe} from './probe';
const items:ModrinthHit[]=[
 {project_id:'QA000001',slug:'test',title:'Установленный QA-проект',description:'Синтетическая запись для проверки фильтра, не реальный мод.',author:'QA',downloads:0,icon_url:null,categories:['optimization']},
 {project_id:'QA000002',slug:'test2',title:'QA-проект ресурсов',description:'Длинное описание для проверки ширины карточки и кнопки в узком окне.',author:'QA',downloads:0,icon_url:null,categories:['utility']}];
const kinds: [ContentKind,string][]=[['mod','Моды'],['modpack','Модпаки'],['resourcepack','Ресурспаки'],['shader','Шейдеры']];
function Catalog(){
 const [kind,setKind]=useState<ContentKind>('mod'),[categories,setCategories]=useState(FALLBACK_CATALOG_CATEGORIES),[options,setOptions]=useState<CatalogSearchOptions>({categories:[],sort:'relevance'}),[hide,setHide]=useState(false),[query,setQuery]=useState(''),[note,setNote]=useState('Категории доступны из сохранённого списка.');
 const applied=()=>catalogSearchFacets({query,mcVersion:'1.21.1',loader:'fabric',offset:0,kind,categories:options.categories,sort:options.sort},categories);
 const visible=catalogVisibleHits(items,hide,{instanceId:'qa',kind:'mod',ids:['QA000001'],unresolved:0},'qa',kind);
 return <div className="page modrinth-page">
  <div className="page-head"><h1>Modrinth</h1><select aria-label="Инстанс для установки"><option>QA Fabric · 1.21.1</option></select></div>
  <div className="tabs" role="tablist">{kinds.map(([id,label])=><button key={id} role="tab" className={'tab'+(id===kind?' active':'')} aria-selected={kind===id} onClick={()=>{setKind(id);setOptions({categories:[],sort:'relevance'});}}>{label}</button>)}</div>
  <p className="qa-note">Настоящий CatalogFilters и карточки из текущего обычного проекта; данные синтетические, сетевых запросов нет.</p>
  <div className={kind==='mod'?'mr-layout':''}>
   <section className="catalog-results-column">
    <form className="searchbar" onSubmit={e=>{e.preventDefault();setNote(JSON.stringify(applied()));}}><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Поиск для Fabric 1.21.1"/><button className="btn primary" type="submit">Найти</button></form>
    <CatalogFilters kind={kind} categories={categories} options={options} hideInstalled={hide} setHideInstalled={setHide} apply={next=>{setOptions(next);const result=catalogSearchFacets({query,mcVersion:'1.21.1',loader:'fabric',offset:0,kind,categories:next.categories,sort:next.sort},categories);setNote(JSON.stringify(result));}} disabled={false}/>
    <div className="catalog-results-status">Загружено 2 из 2 · Видно {visible.length}</div>
    <ul className="hits">{visible.map(hit=><ModrinthHitCard key={hit.project_id} hit={hit} installed={kind==='mod'&&hit.project_id==='QA000001'} installing={false} disabled={true} onInstall={()=>{}}/>)}</ul>
    <button className="btn" type="button" onClick={()=>{setNote('Через 3 секунды метаданные уберут «Оптимизация».');setTimeout(()=>{const next=FALLBACK_CATALOG_CATEGORIES.filter(c=>!(c.kind==='mod'&&c.name==='optimization'));setCategories(next);setOptions(prev=>({...prev,categories:reconcileCatalogSelection(kind,next,prev.categories)}));setNote('Метаданные обновились, скрытые категории должны исчезнуть.');},3000);}}>QA: убрать категорию через 3 с</button>
    <p className="qa-state" role="status">{note}</p>
   </section>
   {kind==='mod'&&<aside className="card installed"><h2>Установлено (1)</h2><ul><li><span>QA-project.jar</span><small>1 МБ</small></li></ul></aside>}
  </div>
 </div>;
}
function App(){
 const [modal,setModal]=useState(false);
 const [page,setPage]=useState<'catalog'|'appear'|'chat'>('catalog'),[style,setStyle]=useState<StyleName>(()=>{const x=localStorage.getItem('fixture.style');return STYLES.some(s=>s.id===x)?x as StyleName:'classic';}),[theme,setTheme]=useState(()=>localStorage.getItem('fixture.theme')==='light'?'light':'dark');
 useEffect(()=>{const root=document.documentElement;root.dataset.style=style;root.dataset.theme=theme;root.dataset.accent='green';root.dataset.motion='on';root.dataset.scene='on';localStorage.setItem('fixture.style',style);localStorage.setItem('fixture.theme',theme);},[style,theme]);
 useInitializeChatPreferences(style);
 return <div className="app"><header className="titlebar"><div className="qa-top"><b>Timor Launcher · QA</b><span className="qa-note">Синтетические настройки, ноль внешних запросов</span></div></header>
 <div className="body"><aside className="sidebar"><nav><button className={'nav-item'+(page==='catalog'?' active':'')} onClick={()=>setPage('catalog')}>Modrinth</button><button className={'nav-item'+(page==='appear'?' active':'')} onClick={()=>setPage('appear')}>Оформление</button><button className={'nav-item'+(page==='chat'?' active':'')} onClick={()=>setPage('chat')}>Тестовый чат</button></nav></aside>
 <main className="main">{page==='catalog'?<Catalog/>:page==='appear'?<div className="page"><h1>Оформление</h1><section className="card"><div className="qa-top"><button className="btn" onClick={()=>setTheme('dark')}>Тёмная</button><button className="btn" onClick={()=>setTheme('light')}>Светлая</button><button className="btn" onClick={()=>setModal(true)}>QA: окно</button></div><div className="style-grid">{STYLES.map(s=><button key={s.id} className={'style-tile'+(style===s.id?' active':'')} onClick={()=>setStyle(s.id)}><span className="style-swatch" style={{background:s.swatch,minHeight:45}}/>{s.label}</button>)}</div><DecorationSettings style={style}/><NativeState/></section></div>:<div className="page tg-page"><div className="tg-layout"><aside className="tg-side card"><div className="tg-side-head"><b>Тестовые чаты</b></div><div className="tg-scroll"><div className="tg-chat active"><span className="tg-chat-text">QA · Локальный чат</span></div></div></aside><section className="tg-main"><NativeChat/></section></div></div>}</main>{modal&&<Modal title="QA: стеклянное окно" onClose={()=>setModal(false)}><p>Только синтетическая проверка читаемости.</p><button className="btn" onClick={()=>setModal(false)}>Закрыть QA</button></Modal>}</div></div>;
}
applyThemeScene(loadThemeScene());
mountAmbientActivity(window,document);
void (async()=>{if(new URLSearchParams(location.search).get('variant')==='baseline')await import('./overlay-baseline.css');else await import('../src/renderer/styles/overlay-surfaces.css');createRoot(document.getElementById('root')!).render(<App/>);installProbe();})();
