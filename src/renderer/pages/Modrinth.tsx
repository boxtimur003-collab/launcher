import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, FolderOpen, Globe2, Loader2, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import { assets } from '../assets';
import { useLauncher } from '../store';
import { Modal, formatBytes } from '../components/ui';
import { LOADER_LABEL, type ContentKind, type Instance, type ModFile, type ModUpdate, type ModrinthHit, type WorldInfo } from '../../shared/types';

type CatalogKind = ContentKind | 'world';
const KINDS: [CatalogKind, string][] = [
  ['mod', 'Моды'], ['modpack', 'Модпаки'], ['resourcepack', 'Ресурспаки'], ['shader', 'Шейдеры'], ['world', 'Миры / карты'],
];
type RunOperation = (key: string, operation: () => Promise<void>) => Promise<void>;

export function Modrinth(): JSX.Element {
  const L=useLauncher();
  const [query,setQuery]=useState('');
  const [kind,setKind]=useState<CatalogKind>('mod');
  const [operation,setOperation]=useState<string|null>(null);
  const busyRef=useRef(false);
  const [revision,setRevision]=useState(0);
  const inst=L.selected;
  const scope=JSON.stringify([inst?.id,inst?.mcVersion,inst?.loader,inst?.loaderVersion,kind]);
  const runOperation:RunOperation=async(key,fn)=>{
    if(busyRef.current)return;
    busyRef.current=true;setOperation(key);
    try{await fn();}catch(e){L.toast('error',(e as Error).message);}
    finally{busyRef.current=false;setOperation(null);setRevision(n=>n+1);}
  };
  return <div className="page">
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
        importing={operation===scope} onImport={()=>void runOperation(scope,async()=>{
          if(!inst)return;const result=await window.timor.instance.importWorld(inst.id);
          if(result)L.toast('success',`Мир «${result.name}» импортирован в «${inst.name}».`);
        })}/>
      : <CatalogContent key={scope} inst={inst} kind={kind} query={query} setQuery={setQuery} revision={revision}
        operation={operation} scope={scope} runOperation={runOperation}/>}
  </div>;
}

function WorldCatalog({inst,revision,busy,importing,onImport}:{
  inst:Instance|null; revision:number;busy:boolean;importing:boolean;onImport:()=>void;
}):JSX.Element{
  const L=useLauncher();
  const [worlds,setWorlds]=useState<WorldInfo[]|null>(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;setError('');
    if(inst)void window.timor.instance.worlds(inst.id).then(result=>{if(active)setWorlds(result);},(e:Error)=>{if(active)setError(e.message);});
    return()=>{active=false;};
  },[inst,revision]);
  return <section className="card">
    <h2><Globe2 size={20}/> Миры и карты Java Edition</h2>
    <p className="muted">У Modrinth пока нет отдельного каталога карт. Здесь можно установить ZIP мира, скачанный у автора или сохранённый вами.</p>
    {!inst?<p className="empty">Сначала создайте инстанс.</p>:<>
      <p>Инстанс: <b>{inst.name}</b> · {inst.mcVersion}</p>
      <p className="muted small">Импортируется один мир в отдельную папку saves, существующие миры не заменяются. Используйте карты от проверенных авторов: датапаки могут содержать игровые команды. Уточните совместимость карты с вашей версией Minecraft.</p>
      <div className="row">
        <button className="btn primary" disabled={busy||L.running.has(inst.id)} onClick={onImport}>
          {importing?<Loader2 className="spin" size={16}/>:<Upload size={16}/>}{importing?'Импортирую…':'Импортировать мир (.zip)'}
        </button>
        <button className="btn" onClick={()=>void window.timor.instance.openSub(inst.id,'saves').catch((e:Error)=>L.toast('error',e.message))}><FolderOpen size={16}/> Папка миров</button>
      </div>
      {L.running.has(inst.id)&&<p className="muted small">Закройте игру перед импортом.</p>}
      {error&&<p className="error-text">{error}</p>}
      <h3>Миры в выбранном инстансе</h3>
      {worlds===null&&!error&&<p className="muted">Загрузка…</p>}
      {worlds?.length===0&&<p className="muted">Миров пока нет.</p>}
      <ul className="list">{worlds?.map(world=><li key={world.dirName}><Globe2 size={17}/><span className="grow">{world.dirName}</span><small className="muted">{new Date(world.lastPlayed).toLocaleDateString('ru-RU')}</small></li>)}</ul>
    </>}
  </section>;
}

function CatalogContent({inst,kind,query,setQuery,revision,operation,scope,runOperation}:{
  inst:Instance|null;kind:ContentKind;query:string;setQuery:(q:string)=>void;revision:number;operation:string|null;scope:string;runOperation:RunOperation;
}):JSX.Element{
  const L=useLauncher();
  const [hits,setHits]=useState<ModrinthHit[]>([]);
  const [total,setTotal]=useState(0);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [mods,setMods]=useState<ModFile[]>([]);
  const [have,setHave]=useState<Set<string>>(new Set());
  const [updates,setUpdates]=useState<ModUpdate[]|null>(null);
  const [selectedUpdates,setSelectedUpdates]=useState<Set<string>>(new Set());
  const [confirmUpdates,setConfirmUpdates]=useState<ModUpdate[]|null>(null);
  const [updateError,setUpdateError]=useState('');
  const searchSeq=useRef(0);const loadSeq=useRef(0);
  const installing=operation?.startsWith(scope+':')?operation.slice(scope.length+1):null;
  const loadMods=useCallback(async()=>{
    const seq=++loadSeq.current;
    if(kind==='modpack'){setHave(new Set(L.instances.map(i=>i.packProject).filter((x):x is string=>!!x)));return;}
    if(!inst)return;
    const [files,ids]=await Promise.allSettled([
      kind==='mod'?window.timor.modrinth.listMods(inst.id):Promise.resolve([]),
      window.timor.modrinth.installedIds(inst.id,kind),
    ]);
    if(seq!==loadSeq.current)return;
    setMods(files.status==='fulfilled'?files.value:[]);setHave(new Set(ids.status==='fulfilled'?ids.value:[]));
  },[inst,kind,L.instances]);
  const search=useCallback(async(offset:number,append:boolean)=>{
    if(!inst&&kind!=='modpack'||kind==='mod'&&inst?.loader==='vanilla')return;
    const seq=++searchSeq.current;setLoading(true);setError('');if(!append){setHits([]);setTotal(0);}
    try{
      const r=await window.timor.modrinth.search({query,mcVersion:inst?.mcVersion??'',loader:inst?.loader??'vanilla',offset,kind});
      if(seq!==searchSeq.current)return;setHits(h=>append?[...h,...r.hits]:r.hits);setTotal(r.total);
    }catch(e){if(seq===searchSeq.current){setHits([]);setTotal(0);setError((e as Error).message);}}
    finally{if(seq===searchSeq.current)setLoading(false);}
  },[inst,query,kind]);
  // The target/version/kind keyed subtree resets; stale responses cannot reach a new target.
  useEffect(()=>{
    void search(0,false);
    // Invalidate all in-flight requests from this keyed view on unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return()=>{searchSeq.current++;};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  useEffect(()=>{void loadMods();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return()=>{loadSeq.current++;};},[loadMods,revision]);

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
        {updateError&&<p role="alert" className="error-text">{updateError}</p>}
        {updates?.length===0&&<p role="status" className="muted small">Совместимых обновлений активных модов не найдено.</p>}
        {updates&&updates.length>0&&<>
          <div className="mod-update-selection"><label className="check"><input type="checkbox" checked={checked.length===updates.length} disabled={operation!==null} onChange={e=>setSelectedUpdates(e.target.checked?new Set(updates.map(u=>u.fileName)):new Set())}/> Выбрать все</label><small className="muted">Выбрано {checked.length} из {updates.length}</small></div>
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
          <section>
            <form
              className="searchbar"
              onSubmit={(e) => {
                e.preventDefault();
                void search(0, false);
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
                onChange={(e) => setQuery(e.target.value)}
              />
              <button className="btn primary" type="submit" disabled={loading}>
                Найти
              </button>
            </form>
            {error && <p className="error-text">{error}</p>}
            <ul className="hits">
              {hits.map(h=>{
                const installed=have.has(h.project_id);
                return <li key={h.project_id} className={`card${installed?' is-installed':''}`}>
                  {h.icon_url?<img src={h.icon_url} alt="" width={52} height={52}/>:<div className="noicon"/>}
                  <div className="hit-text"><b>{h.title}</b><span>{h.description}</span><small>{h.author} · {h.downloads.toLocaleString('ru-RU')} загрузок</small></div>
                  <div className="hit-actions">
                    <span className={`badge-installed${installed?'':' is-placeholder'}`} aria-hidden={!installed} title={installed?'Уже скачано в этот инстанс':undefined}><Check size={12}/> Установлено</span>
                    <button className={`btn hit-action${installed?'':' primary'}`} disabled={operation!==null||!!inst&&kind!=='modpack'&&L.running.has(inst.id)} onClick={()=>void install(h)}>
                      {installing===h.project_id?<Loader2 size={16} className="spin"/>:installed?<RefreshCw size={16}/>:<Download size={16}/>}
                      {installed?'Переустановить':'Установить'}
                    </button>
                  </div>
                </li>;
              })}
            </ul>
            {loading && <p className="muted">Загрузка…</p>}
            {!loading && hits.length === 0 && !error && <p className="muted">Ничего не найдено.</p>}
            {hits.length < total && !loading && (
              <button className="btn" onClick={() => void search(hits.length, true)}>
                Показать ещё
              </button>
            )}
          </section>
          {kind === 'mod' && inst && (
            <aside className="card installed">
              <h2>Установлено ({mods.length})</h2>
              {mods.length === 0 && <p className="muted">Папка mods пуста.</p>}
              <ul>
                {mods.map((m) => (
                  <li key={m.fileName}>
                    <span title={m.fileName}>{m.fileName}</span>
                    <small>{formatBytes(m.size)}</small>
                    <button
                      className="icon-btn danger"
                      title="Удалить мод"
                      disabled={operation !== null || L.running.has(inst.id)}
                      onClick={() =>
                        void runOperation(scope+':remove:'+m.fileName,async()=>{setUpdates(null);setSelectedUpdates(new Set());await window.timor.modrinth.removeMod(inst.id,m.fileName);await loadMods();})
                      }
                    >
                      <Trash2 size={15} />
                    </button>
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
