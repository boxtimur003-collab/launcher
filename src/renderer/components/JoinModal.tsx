/** Always review builds and explicitly confirm joining; metadata lookup never launches or installs. */
import { useEffect, useRef, useState } from 'react';
import { Download, Play, Settings2, TriangleAlert } from 'lucide-react';
import { Modal } from './ui';
import { get, ref } from 'firebase/database';
import { rtdb } from '../social/firebase';
import { friendWorldBuild } from '../social/worldBuilds';
import { sameWorldBuild, worldKey } from '../../shared/worldBuild';
import { joinCompatibility, recommendJoinBuild } from '../../shared/joinChoice';
import type { BuildManifest } from '../../shared/buildManifest';
import { Avatar } from './Avatar';
import { useLauncher } from '../store';
import { InstanceIcon } from './InstanceArtwork';
import { useJoinWorld, useWorldInvites } from '../social/TunnelProvider';
import { LOADER_LABEL, type Instance } from '../../shared/types';
import { describePlaying, joinTarget, versionLabel } from '../../shared/activity';
import type { Friendship, Presence } from '../social/model';

export function JoinModal(props: {
  friend: Friendship;
  presence: Presence;
  onClose: () => void;
  expectedSession?: string;
}): JSX.Element | null {
  const L=useLauncher();
  const {friend,presence:p}=props;
  const {grantFor}=useWorldInvites();
  const isLan=p.where==='lan';
  const grant=isLan?grantFor(friend.otherUid):undefined;
  const target=isLan&&(!grant||(props.expectedSession&&props.expectedSession!==grant))?null:joinTarget(p);
  const key=worldKey(p);
  const [busy,setBusy]=useState(false);
  const [phase,setPhase]=useState('');
  const [manifest,setManifest]=useState<BuildManifest|null>(null);
  const [manifestKey,setManifestKey]=useState('');
  const [loading,setLoading]=useState(false);
  const [exact,setExact]=useState<Set<string>>(new Set());
  const [selection,setSelection]=useState<{key:string;id:string}|null>(null);
  const action=useRef(false);
  const mounted=useRef(false);
  const joinWorld=useJoinWorld();
  const contextKey=JSON.stringify([friend.otherUid,key,grant??'',p.pack??'']);
  const current=useRef({key,grant,target,p,L,contextKey});
  current.current={key,grant,target,p,L,contextKey};
  const availableManifest=manifestKey===contextKey?manifest:null;
  const canLookUp=Boolean(target&&p.mc);

  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  // Only metadata is read here. No background import, launch, or tunnel.
  useEffect(()=>{
    let live=true;
    setLoading(canLookUp);setExact(new Set());
    if(!canLookUp)return;
    const run=async()=>{
      try{
        let m:BuildManifest|null=null;
        for(let i=0;i<6&&live&&!m;i++){
          m=await friendWorldBuild(friend.otherUid,p);
          if(!m&&i<5)await new Promise<void>(r=>window.setTimeout(r,750));
        }
        if(live){setManifest(m);setManifestKey(contextKey);}
      }catch{if(live){setManifest(null);setManifestKey(contextKey);}}
      finally{if(live)setLoading(false);}
    };
    void run();
    return()=>{live=false;};
    // World and grant key captures all compatibility and permission changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[contextKey,canLookUp]);

  const reviewing=Boolean(L.detailsId||L.modal==='create');
  const candidateKey=JSON.stringify(L.instances.filter(i=>joinCompatibility(i,p)&&!L.running.has(i.id)).map(i=>[i.id,i.loader,i.mcVersion,i.loaderVersion]));
  useEffect(()=>{
    let live=true;
    setExact(new Set());
    if(!availableManifest||availableManifest.unavailable.length||reviewing)return;
    const run=async()=>{
      const matches=new Set<string>();
      const candidates=current.current.L.instances.filter(i=>joinCompatibility(i,current.current.p)&&!current.current.L.running.has(i.id));
      for(const i of candidates){
        if(!live)return;
        try{
          const local=await window.timor.instance.describeShare(i.id);
          if(sameWorldBuild(availableManifest,local))matches.add(i.id);
        }catch{/* changed/deleted local build */}
      }
      if(live)setExact(matches);
    };
    void run();
    return()=>{live=false;};
  },[availableManifest,candidateKey,reviewing]);

  const recommended=recommendJoinBuild(L.instances,p,L.running,exact);
  const selectedId=selection?.key===contextKey?selection.id:recommended;
  const selected=L.instances.find(i=>i.id===selectedId);
  const canJoin=Boolean(target&&selected&&joinCompatibility(selected,p)&&!L.running.has(selected.id));
  const order=[...L.instances].sort((a,b)=>Number(b.id===recommended)-Number(a.id===recommended)||
    Number(Boolean(joinCompatibility(b,p)))-Number(Boolean(joinCompatibility(a,p))));

  function assertCurrent():void{
    if(!mounted.current||current.current.contextKey!==contextKey||!current.current.target)
      throw new Error('Друг сменил или закрыл мир, либо доступ был отозван. Выберите подключение заново.');
  }
  async function enter():Promise<void>{
    if(action.current||!selected||!canJoin)return;
    action.current=true;setBusy(true);setPhase('Проверяю разрешение и сборку…');
    try{
      assertCurrent();
      const actual=(await get(ref(rtdb,`status/${friend.otherUid}`))).val() as Presence|null;
      assertCurrent();
      const actualTarget=actual&&joinTarget(actual);
      const local=current.current.L.instances.find(i=>i.id===selected.id);
      if(!actual||worldKey(actual)!==key||actual.pack!==p.pack||!actualTarget||!local||!joinCompatibility(local,actual)||current.current.L.running.has(local.id))
        throw new Error('Друг сменил мир или сборка больше не подходит. Проверьте выбор.');
      setPhase('Соединяюсь с миром друга…');
      const destination=isLan?await joinWorld(friend.otherUid,grant):actualTarget;
      assertCurrent();
      await window.timor.instances.launch(local.id,destination);
      L.toast('success','Minecraft запускается, вход в мир настроен.');
      if(mounted.current)props.onClose();
    }catch(e){if(mounted.current)L.toast('error',(e as Error).message);}
    finally{action.current=false;if(mounted.current){setBusy(false);setPhase('');}}
  }

  /** Preparing a copy is separate from connecting. Users can inspect/modify it first. */
  async function prepare():Promise<void>{
    if(action.current||!p.mc||!target)return;
    action.current=true;setBusy(true);setPhase('Готовлю сборку без запуска…');
    try{
      assertCurrent();
      let inst:Instance;
      if(availableManifest&&!availableManifest.unavailable.length){
        inst=await window.timor.instance.importShare(availableManifest);
      }else if(p.pack){
        inst=await window.timor.modrinth.installModpack(p.pack);
      }else{
        const loader=p.loader??'vanilla';
        const loaderVersion=loader==='vanilla'?null:(p.lv??(await window.timor.versions.loader(loader,p.mc))[0]??null);
        if(loader!=='vanilla'&&!loaderVersion)throw new Error(`Не нашёл версию ${LOADER_LABEL[loader]} для ${p.mc}.`);
        assertCurrent();
        inst=await window.timor.instances.create({name:`${friend.name}: ${versionLabel(p)}`,mcVersion:p.mc,loader,loaderVersion});
      }
      await L.refresh();
      if(mounted.current&&current.current.contextKey===contextKey)
        setSelection({key:contextKey,id:inst.id});
      L.toast('success',joinCompatibility(inst,p)?'Сборка подготовлена. Проверьте её и подтвердите вход.':
        'Сборка подготовлена, но её версия отличается. Измените настройки перед подключением.');
    }catch(e){if(mounted.current)L.toast('error',(e as Error).message);}
    finally{action.current=false;if(mounted.current){setBusy(false);setPhase('');}}
  }

  if(reviewing)return null;
  if(!target)return <Modal title="Присоединиться" onClose={props.onClose}><p className="muted">Сейчас присоединиться не к чему.</p></Modal>;

  return (
    <Modal title="Подключение к другу" onClose={busy?()=>undefined:props.onClose}
      footer={<><button className="btn" disabled={busy} onClick={props.onClose}>Отмена</button>
        <button className="btn primary" disabled={busy||!canJoin} onClick={()=>void enter()}><Play size={15}/> Подключиться</button></>}>
      <div className="join-head">
        <Avatar uid={friend.otherUid} name={friend.name} size={48} online/>
        <div className="grow"><b>{friend.name}</b><br/><small className="muted">{describePlaying(p)}</small></div>
      </div>
      <p className="muted small">Выберите сборку или измените настройки. Игра запустится только после подтверждения.</p>
      {(phase||loading)&&<p className="join-note" aria-live="polite">{phase||'Проверяю список модов друга…'}</p>}
      {availableManifest?.unavailable.length ? <p className="join-note"><TriangleAlert size={15}/> {availableManifest.unavailable.length} файлов друга недоступно по проверенным источникам. Точную копию автоматически не соберу.</p>:null}
      {!availableManifest&&!loading&&<p className="muted small">Точный список модов недоступен. Совпадение версии не гарантирует совместимость модов.</p>}
      {isLan&&<p className="join-note"><TriangleAlert size={15}/> Вход через защищённый ретранслятор. Друг должен оставить лаунчер открытым. Действует стандартная проверка Minecraft.</p>}
      {L.settings?.nickname.toLowerCase()==='player'&&<p className="join-note"><TriangleAlert size={15}/> У вас стандартный ник «Player». Убедитесь, что у друга другой ник.</p>}
      <h4 className="join-sub">Ваши сборки</h4>
      {!order.length&&<p className="muted small">Сборок пока нет. Создайте новую ниже.</p>}
      <ul className="join-list">
        {order.map(i=>{
          const compatibility=joinCompatibility(i,p);
          const running=L.running.has(i.id);
          return <li key={i.id}>
            <input type="radio" name="join-build" aria-label={`Выбрать сборку ${i.name}`} checked={selectedId===i.id}
              disabled={busy||running||!compatibility} onChange={()=>setSelection({key:contextKey,id:i.id})}/>
            <InstanceIcon instance={i} size={34}/>
            <span className="grow"><b>{i.name}</b><small className="muted">{LOADER_LABEL[i.loader]} {i.mcVersion}
              {exact.has(i.id)?' · точная сборка':i.id===recommended?' · рекомендуется':''}
              {running?' · уже запущена':!compatibility?' · нужна другая версия/загрузчик':compatibility==='server-version'?' · другой загрузчик, проверьте моды':compatibility==='same-pack'?' · проект совпадает, моды могут отличаться':''}
            </small></span>
            <button className="btn" disabled={busy||running} title="Настроить сборку" onClick={()=>L.openDetails(i.id)}><Settings2 size={15}/> Настроить</button>
          </li>;
        })}
      </ul>
      {selected&&joinCompatibility(selected,p)&&!exact.has(selected.id)&&isLan&&<p className="muted small">Выбранная сборка подходит по версии и загрузчику, но набор модов может отличаться.</p>}
      <h4 className="join-sub">Новая сборка</h4>
      <div className="row">
        <button className="btn" disabled={busy||!p.mc||loading} onClick={()=>void prepare()}><Download size={15}/>
          {availableManifest&&!availableManifest.unavailable.length?'Подготовить точную сборку':p.pack?'Скачать модпак друга':`Создать сборку ${versionLabel(p)}`}
        </button>
        <button className="btn" disabled={busy} onClick={()=>L.setModal('create')}>Создать свою</button>
      </div>
      <p className="muted small">Новая сборка сохраняется без запуска. Можете проверить моды или настроить её перед подключением.</p>
    </Modal>
  );
}
