/** Держит туннель: раздаёт свой открытый мир друзьям и подключает к миру друга. */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onDisconnect, onValue, ref, remove, serverTimestamp, set } from 'firebase/database';
import { rtdb } from './firebase';
import { socialError } from './errors';
import { useLauncher } from '../store';
import { WorldInviteBanner } from '../components/WorldInviteBanner';
import { JoinModal } from '../components/JoinModal';
import { isFresh, matchesHostAccess, parseHostAccessCommand, parseInvites, type HostAccessCommand, type InviteKind, type WorldInvite } from '../../shared/invite';
import { useWorldPermissions } from './worldPermissions';
import { joinTarget } from '../../shared/activity';
import type { Friendship } from './model';
import { useSocial } from './SocialProvider';
import { useTurn } from './TurnProvider';
import { buildIceServers, hasTurn } from './ice';
import { useWorldBuildPublisher } from './worldBuilds';
import { hostWorld, joinWorld, type Link } from './tunnel';
import type { JoinTarget } from '../../shared/activity';

type Join = (hostUid: string, expectedSession?: string) => Promise<JoinTarget>;
const Ctx = createContext<Join | null>(null);

interface Invites {
  /** Предложить другу открыть мир для сети. */
  askToOpen(friend: Friendship): Promise<void>;
  /** Кому предложение уже отправлено (uid друга), чтобы не слать его снова и снова. */
  asked: ReadonlySet<string>;
  worldRequest: { id: string; friendId?: string; name: string; world: string; session: string; open: boolean } | null;
  /** Local-only acknowledgement; no addresses or credentials are put in the game bridge. */
  worldHost: { world: string; session: string; ready: boolean; selectedIds: string[] } | null;
  worldHostFeedback: { session: string; friendId: string; message: string; at: number } | null;
  chooseRequest(friendUid: string): void;
  requestAvailable(friendUid: string): boolean;
  desktopEligible: ReadonlySet<string>;
  grantFor(hostUid: string): string | undefined;
  worldAction(action: string, arg: string): void;
}
const InviteCtx = createContext<Invites | null>(null);

export function useWorldInvites(): Invites {
  const v = useContext(InviteCtx);
  if (!v) throw new Error('useWorldInvites вне TunnelProvider');
  return v;
}

function sendInvite(to: string, from: string, name: string, kind: InviteKind): Promise<void> {
  return set(ref(rtdb, `worldInvites/${to}/${from}`), { name, kind, at: serverTimestamp() });
}

export function useJoinWorld(): Join {
  const v = useContext(Ctx);
  if (!v) throw new Error('useJoinWorld вне TunnelProvider');
  return v;
}

export function TunnelProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const T = useTurn();
  const uid = S.status === 'ready' ? S.uid : null;
  const friendKey = S.friends.filter(f=>f.state==='friend').map(f=>f.otherUid).sort().join(',');
  const permissions = useWorldPermissions(uid,friendKey,L.settings?.ownerHidden===true);
  const desktopRef=useRef(permissions.eligible);desktopRef.current=permissions.eligible;
  const ownDesktopRef=useRef(permissions.desktop);ownDesktopRef.current=permissions.desktop;
  const localPlaying = L.instances.filter(i=>L.running.has(i.id));
  const localActivity = localPlaying.length===1 ? L.activity[localPlaying[0]!.id] : undefined;
  const localSession = localActivity?.where==='lan'||localActivity?.where==='single' ? localActivity.session : undefined;
  const localWorld = localActivity?.where==='lan'||localActivity?.where==='single' ? localActivity.world : undefined;
  const grantMap = useRef<Record<string,string>>({});
  const [selectedIds,setSelectedIds]=useState<string[]>([]);
  const [grantReady,setGrantReady]=useState(false);

  useWorldBuildPublisher(uid);
  const servers = useRef(T.servers);
  servers.current = T.servers;
  const guest = useRef<Link | null>(null);

  const advertised = L.instances.find((i) => L.running.has(i.id));
  const advertisedActivity = advertised ? L.activity[advertised.id] : undefined;
  const lanPort = advertisedActivity?.where === 'lan' ? advertisedActivity.lanPort : undefined;
  const turnKey = JSON.stringify(T.servers);
  // список друзей читаем в момент запроса: новый друг не должен разрывать игру тем, кто уже в мире
  const friendIds = useRef<string[]>([]);
  friendIds.current = S.friends.filter((f) => f.state === 'friend').map((f) => f.otherUid);

  useEffect(() => {
    if (
      !uid ||
      !lanPort ||
      !hasTurn(servers.current) ||
      L.settings?.shareActivity === false ||
      L.settings?.ownerHidden === true
    )
      return;
    const link = hostWorld(uid, lanPort, (guest) => friendIds.current.includes(guest) && desktopRef.current.has(guest) ? grantMap.current[guest] : undefined, buildIceServers(servers.current));
    return () => link.close();
  }, [uid, lanPort, turnKey, L.settings?.shareActivity, L.settings?.ownerHidden]);

  // гость: когда игра, в которую он заходил, закрылась, туннель больше не нужен
  const running = L.running.size;
  const runningNow = useRef(running);
  runningNow.current = running;
  const base = useRef(0);
  const started = useRef(false);
  useEffect(() => {
    if (!guest.current) return;
    if (running > base.current) started.current = true;
    else if (started.current) {
      guest.current.close();
      guest.current = null;
      started.current = false;
    }
  }, [running]);

  const join = useCallback<Join>(
    async (hostUid, expectedSession) => {
      if (!uid || !ownDesktopRef.current) throw new Error('Для входа нужен Timor Launcher (Windows EXE).');
      if (!hasTurn(servers.current))
        throw new Error('Для безопасного входа в мир требуется TURN. Обратитесь к администратору.');
      guest.current?.close();
      guest.current = null;
      started.current = false;
      base.current = runningNow.current;
      const link = await joinWorld(hostUid, uid, buildIceServers(servers.current), expectedSession);
      guest.current = link;
      // игра не запустилась — не держим порт открытым вечно
      setTimeout(() => {
        if (guest.current === link && !started.current) {
          link.close();
          guest.current = null;
        }
      }, 900_000);
      return { host: '127.0.0.1', port: link.port };
    },
    [uid],
  );

  // Private permission list belongs to one actual integrated-world session.
  const share = L.settings?.shareActivity !== false && L.settings?.ownerHidden !== true;
  const [opening,setOpening] = useState<Invites['worldRequest']>(null);
  const [pending,setPending] = useState<HostAccessCommand|null>(null);
  const [worldHostFeedback,setWorldHostFeedback] = useState<Invites['worldHostFeedback']>(null);
  const applying=useRef(false);
  const [applyingUi,setApplyingUi]=useState(false);
  const generation=useRef(0);
  const [invites,setInvites]=useState<WorldInvite[]>([]);
  const [asked,setAsked]=useState<ReadonlySet<string>>(new Set());
  const [joinFriend,setJoinFriend]=useState<string|null>(null);
  const [choice,setChoice]=useState<{from:string;session:string;ids:string[]}|null>(null);
  const myName=S.status==='ready'?S.name:'';
  const worldHost=localWorld!==undefined&&localSession ? {
    world:localWorld,session:localSession,
    ready:Boolean(uid&&permissions.desktop&&grantReady&&share&&hasTurn(servers.current)&&!applyingUi),
    selectedIds,
  }:null;
  const latest=useRef({uid,localActivity,permissions,S,share,worldHost});
  latest.current={uid,localActivity,permissions,S,share,worldHost};

  // Clear grants on logout/world change/connection loss, and register disconnect cleanup.
  useEffect(()=>{
    generation.current++;
    grantMap.current={};setSelectedIds([]);setGrantReady(false);setPending(null);setOpening(null);setWorldHostFeedback(null);
    if(!uid)return;
    const node=ref(rtdb,`worldAccess/${uid}`);
    let disposed=false, serial=0;
    const off=onValue(ref(rtdb,'.info/connected'),snap=>{
      const token=++serial;
      generation.current++;
      grantMap.current={};setSelectedIds([]);setGrantReady(false);
      if(!snap.val()){setPending(null);setOpening(null);return;}
      void onDisconnect(node).remove().then(()=>remove(node)).then(()=>{
        if(!disposed&&serial===token&&localSession&&share&&permissions.desktop)setGrantReady(true);
      }).catch(()=>undefined);
    });
    // Invalidate all in-flight requests, including those started after this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return()=>{disposed=true;serial++;generation.current++;off();grantMap.current={};void remove(node).catch(()=>undefined);};
  },[uid,localSession,share,permissions.desktop]);

  const feedback=(command:HostAccessCommand,message:string):void=>{
    setWorldHostFeedback({session:command.session,friendId:'*',message,at:Date.now()});
  };

  function validatedRecipients(command:HostAccessCommand) {
    const current=latest.current;
    if(!current.uid||!current.share||!current.permissions.desktop||!current.worldHost?.ready||
       !matchesHostAccess(command,current.localActivity))return null;
    const recipients=command.friendIds.map(id=>current.S.friends.find(f=>f.id===id&&f.state==='friend'&&current.permissions.eligible.has(f.otherUid)));
    return recipients.every((f):f is Friendship=>Boolean(f)) ? recipients : null;
  }

  const queueSelection=(command:HostAccessCommand):void=>{
    const recipients=validatedRecipients(command);
    if(!recipients){feedback(command,'Доступен только текущий мир и друзья сейчас в EXE.');return;}
    if(applying.current||pending||opening){feedback(command,'Подождите завершения текущего действия.');return;}
    // Removed friends immediately lose the local tunnel permission, even before Firebase acknowledgement.
    const wanted=new Set(recipients.map(f=>f.otherUid));
    for(const peer of Object.keys(grantMap.current)) if(!wanted.has(peer))delete grantMap.current[peer];
    setSelectedIds(recipients.filter(f=>Boolean(grantMap.current[f.otherUid])).map(f=>f.id));
    setPending(command);
    if(localActivity?.where==='single'){
      setOpening({id:'local:'+crypto.randomUUID(),name:'',world:command.world,session:command.session,open:true});
      feedback(command,'Открываю мир для сети…');
    }else feedback(command,'Сохраняю выбранный доступ…');
  };

  useEffect(()=>{
    if(!pending||localActivity?.where!=='lan'||!matchesHostAccess(pending,localActivity)||applying.current)return;
    const command=pending;
    const recipients=validatedRecipients(command);
    if(!recipients||!uid){setPending(null);setOpening(null);feedback(command,'Друг больше не в EXE или мир изменился.');return;}
    applying.current=true;setApplyingUi(true);
    setPending(null);setOpening(null);
    const epoch=generation.current;
    const before={...grantMap.current};
    const next=Object.fromEntries(recipients.map(f=>[f.otherUid,before[f.otherUid]??crypto.randomUUID()]));
    const work=async()=>{
      await set(ref(rtdb,`worldAccess/${uid}`),Object.fromEntries(Object.entries(next).map(([peer,session])=>[peer,{session}])));
      if(epoch!==generation.current||latest.current.uid!==uid||!matchesHostAccess(command,latest.current.localActivity))return;
      grantMap.current=next;
      setSelectedIds(recipients.map(f=>f.id));
      // Clear any still-live incoming requests actually granted by this explicit choice.
      for(const i of invites)if(i.kind==='ask'&&next[i.from])void remove(ref(rtdb,`worldInvites/${uid}/${i.from}`)).catch(()=>undefined);
      // Send a private chat message only to newly selected, currently eligible friends.
      const fresh=recipients.filter(f=>!before[f.otherUid]&&latest.current.permissions.eligible.has(f.otherUid)&&latest.current.S.friends.some(current=>current.id===f.id&&current.state==='friend'));
      const sent=await Promise.allSettled(fresh.map(f=>S.sendWorldInvite(f,{world:command.world,session:next[f.otherUid]!})));
      if(epoch!==generation.current)return;
      const success=sent.filter(r=>r.status==='fulfilled').length;
      feedback(command,success===fresh.length ? `Доступ: ${recipients.length}, приглашений: ${success}.` : `Доступ сохранён; доставлено приглашений: ${success}/${fresh.length}.`);
    };
    void work().catch(()=> {
      if(epoch===generation.current){
        // Fail closed on grant write errors. Never allow a recipient based on stale UI state.
        grantMap.current={};setSelectedIds([]);void remove(ref(rtdb,`worldAccess/${uid}`)).catch(()=>undefined);
        feedback(command,'Не удалось сохранить доступ. Попробуйте снова.');
      }
    }).finally(()=>{applying.current=false;setApplyingUi(false);});
    // One explicit selection produces one authorization write.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[pending,localActivity,uid]);

  useEffect(()=>{
    if(!uid){setInvites([]);return;}
    return onValue(ref(rtdb,`worldInvites/${uid}`),snap=>setInvites(parseInvites(snap.val() as Record<string,unknown>|null)),()=>undefined);
  },[uid]);
  const drop=useCallback((from:string)=>{
    if(uid)void remove(ref(rtdb,`worldInvites/${uid}/${from}`)).catch(()=>undefined);
  },[uid]);
  useEffect(()=>{invites.filter(i=>!isFresh(i)).forEach(i=>drop(i.from));},[invites,drop]);
  const askToOpen=useCallback<Invites['askToOpen']>(async(friend)=>{
    if(!uid||!permissions.desktop||!permissions.eligible.has(friend.otherUid))throw new Error('Для приглашения оба друга должны быть сейчас в Windows EXE.');
    try{await sendInvite(friend.otherUid,uid,myName,'ask'); await S.send(friend,'Предлагаю открыть мир для сети.');}catch(e){throw new Error(socialError(e));}
    setAsked(previous=>new Set(previous).add(friend.otherUid));
    setTimeout(()=>setAsked(previous=>{const next=new Set(previous);next.delete(friend.otherUid);return next;}),60_000);
  },[uid,myName,permissions.desktop,permissions.eligible,S]);
  const current=invites.find(i=>isFresh(i)&&S.friends.some(f=>f.state==='friend'&&f.otherUid===i.from)&&
    (i.kind==='open'?Boolean(permissions.grants[i.from]):permissions.eligible.has(i.from)));
  const inviter=current?S.friends.find(f=>f.otherUid===current.from):undefined;
  const currentId=current&&localSession?`${current.from}:${current.at}:${localSession}`:null;
  const accept=(i:WorldInvite):void=>{
    if(i.kind==='open'){
      drop(i.from);
      if(permissions.grants[i.from])setJoinFriend(i.from);
      return;
    }
    const friend=S.friends.find(f=>f.otherUid===i.from&&f.state==='friend');
    if(!friend||!localSession||localWorld===undefined||!worldHost?.ready||!permissions.eligible.has(friend.otherUid)){
      L.toast('error','Откройте одиночный мир в EXE и проверьте настройки доступа.');return;
    }
    setChoice({from:i.from,session:localSession,ids:[...new Set([...selectedIds,friend.id])]});
  };
  const worldRequest=share?(opening??(current?.kind==='ask'&&currentId&&inviter&&localActivity?.where==='single'&&localWorld!==undefined&&localSession&&worldHost?.ready?
    {id:currentId,friendId:inviter.id,name:inviter.name,world:localWorld,session:localSession,open:false}:null)):null;
  const worldAction=(action:string,arg:string):void=>{
    if(action==='world-set-access'){
      const command=parseHostAccessCommand(arg);
      if(command)queueSelection(command);
      return;
    }
    if(current&&currentId===arg&&current.kind==='ask'){
      if(action==='world-accept')accept(current);
      if(action==='world-decline')drop(current.from);
    }
    if(action==='world-result'&&opening&&arg.startsWith(opening.id+'|')){
      if(arg.endsWith('|error')){
        if(pending)feedback(pending,'Мод не смог открыть мир. Откройте вручную и повторите выбор.');
        setPending(null);setOpening(null);
      }
    }
  };
  useEffect(()=>{
    if(!opening)return;
    const timer=window.setTimeout(()=>{
      if(pending)feedback(pending,'Мод не ответил. Повторите открытие.');
      setPending(null);setOpening(null);
    },10000);
    return()=>window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[opening]);
  const jf=joinFriend?S.friends.find(f=>f.otherUid===joinFriend):undefined;
  const jp=jf?S.presence[jf.otherUid]:undefined;
  const grantFor=(hostUid:string)=>permissions.grants[hostUid]?.session;
  const requestAvailable=(friendUid:string)=>Boolean(worldHost?.ready&&invites.some(i=>i.kind==='ask'&&i.from===friendUid&&isFresh(i))&&permissions.eligible.has(friendUid));
  const chooseRequest=(friendUid:string)=>{const i=invites.find(i=>i.kind==='ask'&&i.from===friendUid&&isFresh(i));if(i&&requestAvailable(friendUid))accept(i);};
  const choiceFriends=S.friends.filter(f=>f.state==='friend'&&permissions.eligible.has(f.otherUid));
  const choiceValid=choice&&choice.session===localSession&&worldHost?.ready&&requestAvailable(choice.from);

  return (
    <Ctx.Provider value={join}>
      <InviteCtx.Provider value={{askToOpen,asked,worldRequest,worldHost,worldHostFeedback,
        desktopEligible:permissions.eligible,grantFor,worldAction,chooseRequest,requestAvailable}}>
        {children}
        {choiceValid&&choice&&<div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Приглашения в мир">
          <div className="modal card stack" style={{maxWidth:420,padding:20}}>
            <h3>Кому открыть доступ?</h3>
            <small>Только выбранные друзья сейчас в EXE смогут присоединиться через Timor.</small>
            <div className="row">
              <button className="btn" disabled={choiceFriends.length>100} onClick={()=>setChoice({...choice,ids:choiceFriends.map(f=>f.id)})}>Все</button>
              <button className="btn" onClick={()=>setChoice({...choice,ids:[]})}>Снять</button>
            </div>
            <div style={{maxHeight:240,overflowY:'auto'}}>{choiceFriends.map(f=><label key={f.id} className="choice-check" style={{padding:8}}>
              <input type="checkbox" checked={choice.ids.includes(f.id)} onChange={e=>setChoice({...choice,ids:e.target.checked?[...choice.ids,f.id].slice(0,100):choice.ids.filter(id=>id!==f.id)})}/>{f.name}
            </label>)}</div>
            <button className="btn primary" onClick={()=>{if(localSession&&localWorld!==undefined){queueSelection({friendIds:choice.ids.filter(id=>choiceFriends.some(f=>f.id===id)),world:localWorld,session:localSession});}setChoice(null);}}>Подтвердить</button>
            <button className="btn" onClick={()=>setChoice(null)}>Отмена</button>
          </div>
        </div>}
        {!choiceValid&&current&&inviter&&<WorldInviteBanner invite={{...current,name:inviter.name}}
          ready={current.kind==='ask'?Boolean(worldHost?.ready):Boolean(permissions.grants[current.from]&&joinTarget(S.presence[current.from]))}
          onAccept={()=>accept(current)} onDecline={()=>drop(current.from)}/>}
        {jf&&jp&&permissions.grants[jf.otherUid]&&<JoinModal friend={jf} presence={jp} onClose={()=>setJoinFriend(null)}/>}
      </InviteCtx.Provider>
    </Ctx.Provider>
  );
}
