import '../styles/map-catalog.css';
import {ErrorReportActions} from '../components/ErrorReportActions';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Globe2, Loader2, RefreshCw, Search } from 'lucide-react';
import { LocalWorldImport,MapArtwork,MapPreview,MapCatalogSummary } from '../components/MapPreview';
import { ModRemoveControl } from '../components/ModRemoveControl';
import { SettingSwitch } from '../components/SettingSwitch';
import { CatalogFilters } from '../components/CatalogFilters';
import { FALLBACK_CATALOG_CATEGORIES,appendCatalogPage,catalogVisibleHits,reconcileCatalogRequest,reconcileCatalogSelection,settleCatalogScans,type CatalogCategory,type CatalogInstalledStatus,type CatalogSearchOptions } from '../../shared/catalogFilters';
import { assets } from '../assets';
import { ModrinthHitCard } from '../components/ModrinthHitCard';
import { useLauncher } from '../store';
import { Modal, formatBytes } from '../components/ui';
import { localMapSearch,mapMatchesTarget,mapInstallStatus,mapReleaseLabel,sortMaps,MAP_SORT_OPTIONS,MAP_QUERY_LIMIT,parseMapReleaseLookup,type MapSort,type MapPackCandidate } from '../../shared/worldCatalog';
import { LOADER_LABEL, type ContentKind, type Instance, type ModFile, type ModUpdate, type ModrinthHit, type WorldInfo } from '../../shared/types';

type CatalogKind = ContentKind | 'world';
const KINDS: [CatalogKind, string][] = [
  ['mod', 'Моды'], ['modpack', 'Модпаки'], ['resourcepack', 'Ресурспаки'], ['shader', 'Шейдеры'], ['world', 'Карты и миры'],
];
type RunOperation = (key: string, operation: () => Promise<void>) => Promise<void>;

export function Modrinth(): JSX.Element {
  const L=useLauncher();
  const [query,setQuery]=useState('');
  const [hideInstalled,setHideInstalled]=useState(false);
  const [filterOptions,setFilterOptions]=useState<Partial<Record<ContentKind,CatalogSearchOptions>>>({});
  const [kind,setKind]=useState<CatalogKind>('mod');
  // Map search controls are user preferences, not properties of the current
  // instance. Keep them outside the keyed result/preview/installer scope.
  const [mapQuery,setMapQuery]=useState('');
  const [mapCompatibleOnly,setMapCompatibleOnly]=useState(false);
  const [mapSort,setMapSort]=useState<MapSort>('listed');
  const [operation,setOperation]=useState<string|null>(null);
  const busyRef=useRef(false);
  const [revision,setRevision]=useState(0);
  const inst=L.selected;
  const scope=JSON.stringify([inst?.id,inst?.mcVersion,inst?.loader,inst?.loaderVersion,kind]);
  const runOperation:RunOperation=async(key,fn)=>{
    if(busyRef.current)return;
    busyRef.current=true;setOperation(key);
    try{await fn();}catch(e){L.toast('error',(e as Error).message,'modrinth');}
    finally{busyRef.current=false;setOperation(null);setRevision(n=>n+1);}
  };
  return <div className="page modrinth-page">
    <div className="page-head">
      <h1><img src={assets.iconModrinth} alt="" width={30} height={30}/> Modrinth</h1>
      <select value={L.selectedId??''} disabled={operation!==null} onChange={e=>L.select(e.target.value)} aria-label="Инстанс для установки">
        {!inst&&<option value="">Нет инстансов</option>}
        {L.instances.map(i=><option key={i.id} value={i.id}>{i.name} — {LOADER_LABEL[i.loader]} {i.mcVersion}</option>)}
      </select>
    </div>
    <div className="tabs" role="tablist">
      {KINDS.map(([id,label])=><button key={id} role="tab" disabled={operation!==null} aria-selected={kind===id} className={`tab${kind===id?' active':''}`} onClick={()=>setKind(id)}>{label}</button>)}
    </div>
    {kind==='world'
      ? <WorldCatalog key={scope} inst={inst} revision={revision} busy={operation!==null}
        query={mapQuery} setQuery={setMapQuery} compatibleOnly={mapCompatibleOnly} setCompatibleOnly={setMapCompatibleOnly}
        sort={mapSort} setSort={setMapSort}
        runOperation={runOperation} scope={scope} importing={operation===scope} onImport={()=>void runOperation(scope,async()=>{
          if(!inst)return;const result=await window.timor.instance.importWorld(inst.id);
          if(result)L.toast('success',`Мир «${result.name}» импортирован в «${inst.name}».`);
        })}/>
      : <CatalogContent key={scope} inst={inst} kind={kind} query={query} setQuery={setQuery} revision={revision}
        operation={operation} scope={scope} runOperation={runOperation} hideInstalled={hideInstalled} setHideInstalled={setHideInstalled}
        options={filterOptions[kind]??DEFAULT_CATALOG_OPTIONS} setOptions={next=>setFilterOptions(prev=>({...prev,[kind]:next}))}/>}
  </div>;
}

function WorldCatalog({inst,revision,busy,importing,onImport,runOperation,scope,query,setQuery,compatibleOnly,setCompatibleOnly,sort,setSort}:{
  inst:Instance|null; revision:number;busy:boolean;importing:boolean;onImport:()=>void;runOperation:RunOperation;scope:string;
  query:string;setQuery:(value:string)=>void;compatibleOnly:boolean;setCompatibleOnly:(value:boolean)=>void;sort:MapSort;setSort:(value:MapSort)=>void;
}):JSX.Element{
  const L=useLauncher();
  // Only local catalog metadata may initialize a newly selected instance.
  // Search responses, the preview and in-flight installation stay keyed.
  const [results,setResults]=useState<MapPackCandidate[]>(()=>localMapSearch(query));
  const [searching,setSearching]=useState(false);
  const [searchNote,setSearchNote]=useState('');
  const [installing,setInstalling]=useState<string|null>(null);
  const [preview,setPreview]=useState<MapPackCandidate|null>(null);
  const seq=useRef(0);
  const search=async()=>{
    if(!inst||busy||searching)return;const request=++seq.current;
    setSearching(true);setSearchNote('');
    try{
      const data=await window.timor.instance.searchMaps(inst.id,query);
      if(request!==seq.current)return;
      setResults(data.items);setSearchNote(data.notice==='invalid-release-link'?'Вставьте HTTPS-ссылку на точный выпуск Modrinth с ID версии, а не ссылку на скачивание.':data.notice==='release-not-eligible'?'Этот выпуск не подтверждён как карта для выбранных Minecraft и загрузчика.':data.notice==='release-metadata-unavailable'?'Не удалось проверить точный выпуск на Modrinth.':data.notice==='release-reviewed'?'Проверены метаданные точного выпуска. Содержимое архива ещё не проверено.':data.online?'Проверены версии с меткой Better Worlds.':'Показаны карты из проверенного списка авторов.');
    }catch{if(request===seq.current){const isQuery=parseMapReleaseLookup(query).kind==='query';setResults(isQuery?localMapSearch(query):[]);setSearchNote(isQuery?'Modrinth недоступен. Показан сохранённый список.':'Не удалось проверить точный выпуск на Modrinth.');}}
    finally{if(request===seq.current)setSearching(false);}
  };
  const maps=inst?sortMaps(results.filter(m=>!compatibleOnly||mapMatchesTarget(m,inst)),inst,sort):[];
  useEffect(()=>{const sequence=seq;return()=>{sequence.current++;};},[]);
  const [worlds,setWorlds]=useState<WorldInfo[]|null>(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;setError('');
    if(inst)void window.timor.instance.worlds(inst.id).then(result=>{if(active)setWorlds(result);},(e:Error)=>{if(active)setError(e.message);});
    return()=>{active=false;};
  },[inst,revision]);
  return <section className="card">
    <h2><Globe2 size={20}/> Миры и карты Java Edition</h2>
    <p className="muted">Здесь можно добавить отдельный ZIP мира после проверки или просмотреть карты, опубликованные авторами на Modrinth. Modrinth не выделяет миры в отдельный тип проектов.</p>
    {!inst?<p className="empty">Сначала создайте инстанс.</p>:<>
      <p>Инстанс: <b>{inst.name}</b> · Minecraft {inst.mcVersion} · {LOADER_LABEL[inst.loader]}{inst.loaderVersion?' '+inst.loaderVersion:''}</p>
      <LocalWorldImport busy={busy} importing={importing} running={L.running.has(inst.id)} onImport={onImport}
        onOpenFolder={()=>void window.timor.instance.openSub(inst.id,'saves').catch((e:Error)=>L.toast('error',e.message))}/>
      <h3>Карты на Modrinth</h3>
      <p className="muted small">Поиск проверяет специальную метку Better Worlds. Можно также вставить ссылку на выпуск Modrinth с ID версии. Совпадение версии не подтверждает, что архив можно импортировать отдельно.</p>
      <div className="map-search-controls">
        <input aria-label="Поиск карт" placeholder="Название карты или ссылка на выпуск" maxLength={MAP_QUERY_LIMIT} disabled={busy} value={query} onChange={e=>{seq.current++;setSearching(false);setSearchNote('');setQuery(e.target.value);setResults(localMapSearch(e.target.value));}} onKeyDown={e=>{if(e.key==='Enter'&&!searching&&!busy){e.preventDefault();void search();}}}/>
        <button className="btn" disabled={searching||busy} onClick={()=>void search()}><Search size={16}/> {searching?'Ищу…':'Найти на Modrinth'}</button>
        <label className="map-sort"><span className="muted small">Сортировка карт</span><select aria-label="Сортировка карт" value={sort} disabled={busy} onChange={e=>{const next=MAP_SORT_OPTIONS.find(([value])=>value===e.target.value);if(next)setSort(next[0]);}}>
          {MAP_SORT_OPTIONS.map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>
        <div className="map-compatible"><SettingSwitch label="Только эта версия и загрузчик" checked={compatibleOnly} onChange={setCompatibleOnly}/></div>
      </div>
      {searchNote&&<p className="muted small" role="status">{searchNote}</p>}
      {searching&&<p role="status" className="row muted"><Loader2 size={16} className="spin"/> Проверяем список Modrinth…</p>}
      <MapCatalogSummary maps={maps} total={results.length} target={inst} searching={searching}/>
      <div className="map-catalog-results">
        {maps.map(map=>{
          const status=mapInstallStatus(map,inst),key=map.projectId+':'+map.versionId;
          return <button type="button" className="map-catalog-item" key={key} onClick={()=>setPreview(map)} aria-label={'Подробнее: '+map.title+' · '+mapReleaseLabel(map)}>
            <MapArtwork map={map}/>
            <div className="map-catalog-copy">
              <strong>{map.title}</strong>
              <p className="muted small">{map.description}</p>
              <small>{LOADER_LABEL[map.loader]} · Minecraft {map.mcVersion} · {formatBytes(map.size)}</small>
              <small>Выпуск {mapReleaseLabel(map)}</small>
              <span className="map-catalog-status" data-map-status={status}>{status==='full-pack'?'Нужна полная сборка':status==='check-required'?'Версия подходит · проверка нужна':status==='loader-version-required'?'Нужна точная версия загрузчика':'Другая версия или загрузчик'}</span>
            </div>
            <span className="map-details">Подробнее →</span>
          </button>;
        })}
      </div>
      {preview&&<MapPreview key={preview.projectId+':'+preview.versionId} map={preview} target={inst}
        busy={busy||searching||L.running.has(inst.id)} installing={installing===preview.projectId+':'+preview.versionId}
        blockedReason={L.running.has(inst.id)?'Закройте Minecraft перед импортом.':installing?'Идёт проверка и импорт карты.':busy?'Дождитесь окончания операции.':searching?'Дождитесь окончания поиска.':null}
        onClose={()=>setPreview(null)} onOpenAuthor={url=>void window.timor.system.openExternal(url).catch((e:Error)=>L.toast('error',e.message))}
        onInstall={()=>{if(mapInstallStatus(preview,inst)!=='check-required'||busy||searching||L.running.has(inst.id))return;
          const map=preview,key=map.projectId+':'+map.versionId;
          void runOperation(scope+':'+key,async()=>{
            setInstalling(key);
            try{const result=await window.timor.instance.installMap(inst.id,map.projectId,map.versionId);if(result){L.toast('success',`Мир «${result.name}» импортирован в «${inst.name}».`);setPreview(null);}}
            finally{setInstalling(null);}
          });
        }}/>}
      {error&&<div><p role="alert" className="error-text">{error}</p><ErrorReportActions operation="modrinth" message={error}/></div>}
      <h3>Миры в выбранном инстансе</h3>
      {worlds===null&&!error&&<p className="muted">Загрузка…</p>}
      {worlds?.length===0&&<p className="muted">Миров пока нет.</p>}
      <ul className="list map-local-worlds">{worlds?.map(world=><li key={world.dirName}><Globe2 size={17}/><span className="grow">{world.dirName}</span><small className="muted">{new Date(world.lastPlayed).toLocaleDateString('ru-RU')}</small></li>)}</ul>
    </>}
  </section>;
}

const DEFAULT_CATALOG_OPTIONS:CatalogSearchOptions={categories:[],sort:'relevance'};
function CatalogContent({inst,kind,query,setQuery,revision,operation,scope,runOperation,hideInstalled,setHideInstalled,options,setOptions}:{
  inst:Instance|null;kind:ContentKind;query:string;setQuery:(q:string)=>void;revision:number;operation:string|null;scope:string;runOperation:RunOperation;hideInstalled:boolean;setHideInstalled:(value:boolean)=>void;options:CatalogSearchOptions;setOptions:(next:CatalogSearchOptions)=>void;
}):JSX.Element{
  const L=useLauncher();
  const [hits,setHits]=useState<ModrinthHit[]>([]);
  const [total,setTotal]=useState(0);
  const [nextOffset,setNextOffset]=useState(0);
  const [hasMore,setHasMore]=useState(false);
  const hitRef=useRef<ModrinthHit[]>([]);
  const activeSearch=useRef({query,options});
  const [categories,setCategories]=useState<CatalogCategory[]>(FALLBACK_CATALOG_CATEGORIES);
  const categoriesRef=useRef(categories);
  const [installedStatus,setInstalledStatus]=useState<CatalogInstalledStatus|null>(null);
  const [scanLoading,setScanLoading]=useState(false);
  const [scanFailed,setScanFailed]=useState(false);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [mods,setMods]=useState<ModFile[]|null>(null);
  const [modsError,setModsError]=useState('');
  const [have,setHave]=useState<Set<string>>(new Set());
  const [updates,setUpdates]=useState<ModUpdate[]|null>(null);
  const [selectedUpdates,setSelectedUpdates]=useState<Set<string>>(new Set());
  const [confirmUpdates,setConfirmUpdates]=useState<ModUpdate[]|null>(null);
  const [updateError,setUpdateError]=useState('');
  const searchSeq=useRef(0);const loadSeq=useRef(0);
  const installing=operation?.startsWith(scope+':')?operation.slice(scope.length+1):null;
  const loadMods=useCallback(async()=>{
    const seq=++loadSeq.current;
    setInstalledStatus(null);setScanFailed(false);
    if(kind==='modpack'){setHave(new Set(L.instances.map(i=>i.packProject).filter((x):x is string=>!!x)));return;}
    setHave(new Set());if(!inst)return;
    const target=inst.id;setScanLoading(true);
    // The local file list does not depend on Modrinth's online hash lookup.
    // Settle each request independently so a slow network cannot hide local files.
    if(kind==='mod'){setMods(null);setModsError('');}
    await settleCatalogScans(
      kind==='mod'?()=>window.timor.modrinth.listMods(target):null,
      ()=>window.timor.modrinth.catalogInstalled(target,kind),
      result=>{
        if(seq!==loadSeq.current)return;
        if(result.status==='fulfilled')setMods(result.value);
        else{const e:unknown=result.reason;setModsError(e instanceof Error&&e.message?e.message:'Не удалось прочитать папку mods.');}
      },
      result=>{
        if(seq!==loadSeq.current)return;
        setScanLoading(false);
        if(result.status==='fulfilled'&&result.value.instanceId===target&&result.value.kind===kind){
          setHave(new Set(result.value.ids));setInstalledStatus(result.value);
        }else setScanFailed(true);
      },
    );
  },[inst,kind,L.instances]);
  const search=useCallback(async(offset:number,append:boolean,criteria=activeSearch.current)=>{
    if(!inst&&kind!=='modpack'||kind==='mod'&&inst?.loader==='vanilla')return;
    const request=reconcileCatalogRequest(kind,categoriesRef.current,criteria,offset,append);
    const seq=++searchSeq.current;setLoading(true);setError('');
    if(!request.append){activeSearch.current=request.criteria;hitRef.current=[];setHits([]);setTotal(0);setNextOffset(0);setHasMore(false);}
    try{
      const r=await window.timor.modrinth.search({query:request.criteria.query,mcVersion:inst?.mcVersion??'',loader:inst?.loader??'vanilla',offset:request.offset,kind,categories:request.criteria.options.categories,sort:request.criteria.options.sort});
      if(seq!==searchSeq.current)return;
      const next=appendCatalogPage(request.append?hitRef.current:[],r.hits,request.offset,r.total);
      hitRef.current=next.hits;setHits(next.hits);setNextOffset(next.nextOffset);setHasMore(next.hasMore);setTotal(r.total);
    }catch(e){if(seq===searchSeq.current)setError((e as Error).message);}
    finally{if(seq===searchSeq.current)setLoading(false);}
  },[inst,kind]);
  const applyFilters=(next:CatalogSearchOptions)=>{const checked={...next,categories:reconcileCatalogSelection(kind,categoriesRef.current,next.categories)};setOptions(checked);void search(0,false,{query,options:checked});};
  // This keyed view follows the selected instance/loader/version. Never carry
  // a previous instance's installed snapshot or pagination into it.
  useEffect(()=>{
    let active=true;
    void search(0,false,{query,options});
    void window.timor.modrinth.categories().then(result=>{
      if(!active)return;categoriesRef.current=result;setCategories(result);
      const current=activeSearch.current;
      const checked=reconcileCatalogRequest(kind,result,current,0,false).criteria;
      if(checked!==current){setOptions(checked.options);void search(0,false,checked);}
    },()=>undefined);
    // Invalidate all in-flight requests from this keyed view on unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return()=>{active=false;searchSeq.current++;};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  useEffect(()=>{void loadMods();
    // Invalidate this instance's in-flight status when the scope changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return()=>{loadSeq.current++;};},[loadMods,revision]);
  const visibleHits=catalogVisibleHits(hits,hideInstalled,installedStatus,inst?.id??null,kind);
  const hiddenCount=hits.length-visibleHits.length;

  const install=(h:ModrinthHit):Promise<void>=>runOperation(scope+':'+h.project_id,async()=>{
    setUpdates(null);setSelectedUpdates(new Set());
    if(kind==='modpack'){
      const created=await window.timor.modrinth.installModpack(h.project_id);await L.refresh();
      setHave(x=>new Set(x).add(h.project_id));L.toast('success',`Модпак «${created.name}» установлен.`);return;
    }
    if(!inst)return;
    const r=await window.timor.modrinth.install(inst.id,h.project_id,kind);
    L.toast('success',`В «${inst.name}» установлено файлов: ${r.installed.length}${r.skipped.length?`, пропущено зависимостей: ${r.skipped.length}`:''}`);
    setHave(x=>new Set(x).add(h.project_id));
    if(r.installed.length)setInstalledStatus(prev=>prev&&prev.instanceId===inst.id&&prev.kind===kind?{...prev,ids:[...new Set([...prev.ids,h.project_id])]}:prev);
  });
  const targetRunning=!!inst&&L.running.has(inst.id);
  const checking=operation===scope+':check-updates';
  const applying=operation===scope+':apply-updates';
  const checked=updates?.filter(u=>selectedUpdates.has(u.fileName))??[];
  const checkUpdates=()=>{if(!inst)return;void runOperation(scope+':check-updates',async()=>{
    setUpdates(null);setSelectedUpdates(new Set());setUpdateError('');
    try{
      const result=await window.timor.modrinth.checkUpdates(inst.id);
      setUpdates(result);setSelectedUpdates(new Set(result.map(u=>u.fileName)));
    }catch(e){setUpdateError((e as Error).message);throw e;}
  });};
  const applyUpdates=(plan:ModUpdate[])=>{
    if(!inst||targetRunning||operation!==null)return;
    const target=inst;setConfirmUpdates(null);
    void runOperation(scope+':apply-updates',async()=>{
      setUpdateError('');setUpdates(null);setSelectedUpdates(new Set());
      try{
        const count=await window.timor.modrinth.updateAll(target.id,plan);
        L.toast('success',`В «${target.name}» обновлено модов: ${count}.`);
      }catch(e){setUpdateError((e as Error).message);throw e;}
      finally{await loadMods();}
    });
  };
  return (
    <>
      {!inst && kind !== 'modpack' && <p className="empty">Сначала создайте инстанс.</p>}
      {inst && kind === 'mod' && inst.loader === 'vanilla' && (
        <p className="empty">
          Инстанс «{inst.name}» — Vanilla, моды в него не ставятся. Создайте инстанс с Fabric,
          Forge, Quilt или NeoForge.
        </p>
      )}

      {kind==='mod'&&inst&&inst.loader!=='vanilla'&&<section className="card mod-update-card" aria-label="Обновления модов">
        <div className="mod-update-head">
          <div><h2>Обновления модов{updates?.length? <span className="badge">{updates.length}</span>:null}</h2><p className="muted small">{inst.name} · {LOADER_LABEL[inst.loader]} {inst.mcVersion}</p></div>
          <button className="btn" disabled={operation!==null} onClick={checkUpdates}>
            <RefreshCw size={16} className={checking?'spin':''}/>{checking?'Проверяю…':'Проверить обновления'}
          </button>
        </div>
        {targetRunning&&<p className="muted small">Проверить можно сейчас. Для установки закройте игру.</p>}
        {applying&&<p role="status" className="muted small">Скачиваю и проверяю файлы…</p>}
        {updateError&&<div><p role="alert" className="error-text">{updateError}</p><ErrorReportActions operation="modrinth" message={updateError}/></div>}
        {updates?.length===0&&<p role="status" className="muted small">Совместимых обновлений активных модов не найдено.</p>}
        {updates&&updates.length>0&&<>
          <div className="mod-update-selection"><label className="choice-check"><input type="checkbox" checked={checked.length===updates.length} disabled={operation!==null} onChange={e=>setSelectedUpdates(e.target.checked?new Set(updates.map(u=>u.fileName)):new Set())}/> Выбрать все</label><small className="muted">Выбрано {checked.length} из {updates.length}</small></div>
          <ul className="list mod-update-list">{updates.map(u=><li key={u.fileName}>
            <input type="checkbox" aria-label={'Обновить '+u.fileName} checked={selectedUpdates.has(u.fileName)} disabled={operation!==null} onChange={e=>setSelectedUpdates(prev=>{const next=new Set(prev);if(e.target.checked)next.add(u.fileName);else next.delete(u.fileName);return next;})}/>
            <div className="grow"><b title={u.fileName}>{u.fileName}</b><small className="muted" title={u.newFileName}>→ {u.newFileName}</small></div>
            <span className="badge">{u.version}</span>
          </li>)}</ul>
          <button className="btn primary" disabled={!checked.length||operation!==null||targetRunning} onClick={()=>setConfirmUpdates(checked)}>
            <Download size={16}/>{checked.length===updates.length?'Обновить все':'Обновить выбранные'} ({checked.length})
          </button>
        </>}
        {confirmUpdates&&<Modal title="Подтвердите обновление" onClose={()=>setConfirmUpdates(null)} footer={<><button className="btn" onClick={()=>setConfirmUpdates(null)}>Отмена</button><button className="btn primary" disabled={targetRunning||operation!==null} onClick={()=>applyUpdates(confirmUpdates)}>Обновить ({confirmUpdates.length})</button></>}>
          <div className="stack"><p>Сборка <b>{inst.name}</b> · {LOADER_LABEL[inst.loader]} {inst.mcVersion}. Будут заменены только выбранные файлы после скачивания и проверки.</p>
          <ul className="list mod-update-list">{confirmUpdates.map(u=><li key={u.fileName}><b className="grow">{u.fileName}</b><span>{u.version}</span></li>)}</ul></div>
        </Modal>}
      </section>}

      {(kind === 'modpack' || (inst && !(kind === 'mod' && inst.loader === 'vanilla'))) && (
        <div className={kind === 'mod' ? 'mr-layout' : ''}>
          <section className="catalog-results-column">
            <form
              className="searchbar"
              onSubmit={(e) => {
                e.preventDefault();
                void search(0, false,{query,options});
              }}
            >
              <Search size={18} />
              <input
                placeholder={
                  kind === 'modpack'
                    ? 'Поиск модпаков'
                    : `Поиск для ${LOADER_LABEL[inst?.loader ?? 'vanilla']} ${inst?.mcVersion ?? ''}`
                }
                value={query}
                maxLength={200}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button className="btn primary" type="submit" disabled={loading}>
                Найти
              </button>
            </form>
            <CatalogFilters kind={kind} categories={categories} options={options} hideInstalled={hideInstalled} setHideInstalled={setHideInstalled} apply={applyFilters} disabled={operation!==null}/>
            <div className="catalog-results-status" aria-live="polite">
              {total>0&&<span>Загружено {nextOffset} из {total}{hiddenCount? ` · скрыто установленных: ${hiddenCount}`:''}</span>}
              {kind!=='modpack'&&scanLoading&&<span>Проверяю установленные в этой сборке…</span>}
              {kind!=='modpack'&&!scanLoading&&scanFailed&&<span>Не удалось проверить установленные. Все результаты остаются видимыми.</span>}
              {kind!=='modpack'&&!scanLoading&&!!installedStatus?.unresolved&&<span>Не опознано файлов: {installedStatus.unresolved}; они не скрываются.</span>}
            </div>
            {error && <div><p className="error-text" role="alert">{error}</p><ErrorReportActions operation="modrinth" message={error}/></div>}
            <ul className="hits">
              {visibleHits.map(h=><ModrinthHitCard key={h.project_id} hit={h} installed={have.has(h.project_id)}
                installing={installing===h.project_id} disabled={operation!==null||!!inst&&kind!=='modpack'&&L.running.has(inst.id)}
                onInstall={()=>void install(h)}/>)}
            </ul>
            {loading && <p className="muted">Загрузка…</p>}
            {!loading && hits.length === 0 && !error && <p className="muted">Ничего не найдено.</p>}
            {!loading&&hits.length>0&&visibleHits.length===0&&<p className="muted">{hasMore?'На загруженных страницах все опознанные проекты уже установлены. Можно загрузить ещё.':'Все найденные проекты в этой сборке уже установлены.'}</p>}
            {hasMore && !loading && (
              <button className="btn" onClick={() => void search(nextOffset, true)}>
                Показать ещё
              </button>
            )}
            {error&&!hasMore&&!loading&&<button className="btn" onClick={()=>void search(0,false,activeSearch.current)}>Повторить поиск</button>}
          </section>
          {kind === 'mod' && inst && (
            <aside className="card installed">
              <h2>{mods===null?'Установленные моды':`Установлено (${mods.length})`}</h2>
              {mods===null&&!modsError&&<p role="status" className="muted">Читаю папку mods…</p>}
              {modsError&&<div><p role="alert" className="error-text">{modsError}</p><button className="btn" disabled={operation!==null} onClick={()=>void loadMods()}>Повторить чтение</button></div>}
              {mods?.length===0&&<p className="muted">Папка mods пуста.</p>}
              <ul>
                {mods?.map((m) => (
                  <li key={m.fileName}>
                    <span title={m.fileName}>{m.fileName}</span>
                    <small>{formatBytes(m.size)}</small>
                    <ModRemoveControl fileName={m.fileName} disabled={operation !== null || L.running.has(inst.id)}
                      onRemove={() => void runOperation(scope+':remove:'+m.fileName,async()=>{setUpdates(null);setSelectedUpdates(new Set());await window.timor.modrinth.removeMod(inst.id,m.fileName);await loadMods();})}/>
                  </li>
                ))}
              </ul>
            </aside>
          )}
        </div>
      )}
    </>
  );
}
