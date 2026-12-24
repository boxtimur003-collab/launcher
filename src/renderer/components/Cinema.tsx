import {changeInvite,deleteRoom,renameRoom} from '../../../web/assets/invites.js';
import * as D from 'firebase/database';
import { mountLibrary } from '../../../web/assets/library.js';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, Film, Maximize, Pause, Play, Send, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { get, limitToLast, onChildAdded, onChildChanged, onValue, push, query, ref, remove, serverTimestamp, set, update } from 'firebase/database';
import { doc, getDoc } from 'firebase/firestore';
import { auth, rtdb, db } from '../social/firebase';
import { useSocial } from '../social/SocialProvider';
import { CinemaVoice } from './CinemaVoice';
import { parseVideo, mountPlayer, clampTime, atVideoEnd, targetTime, type Player, type Video } from '../../shared/video';
import './cinema.css';

interface State { url: string; playing: boolean; pos: number; at: number }
interface Message { key: string; name: string; text: string }
const format = (t: number): string => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const isOwner = (): boolean => auth.currentUser?.email === 'boxtimur003@gmail.com' && auth.currentUser.emailVerified;
const voiceButton: CSSProperties = { cursor: 'pointer' };

function Screen({ video, onPlayer, onError }: {video: Video; onPlayer(p: Player | null, src: string): void; onError(note: string): void}): JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const p = mountPlayer(host.current!, video, onError);
    onPlayer(p, video.src);
    return () => { p.destroy(); onPlayer(null, video.src); };
  }, [video, onPlayer, onError]);
  return <div className="cinema-media" ref={host} />;
}

export function Cinema({ onClose,invite }: { onClose(): void;invite?:{room:string;ticket:string} }): JSX.Element {
  const S = useSocial(), me = S.uid!;
  const owner = isOwner();
  const [room, setRoom] = useState<string | null>(null);
  const [rooms, setRooms] = useState<[string,string][]>([]);
  const [roomsReady, setRoomsReady] = useState(false);
  const [settingsOpen,setSettingsOpen]=useState(false),[roomTitle,setRoomTitle]=useState('');
  const playlistRoot=useRef<HTMLDivElement>(null);
  const [pinned,setPinned]=useState(''),[host,setHost]=useState<{sid:string;at:number}|null>(null);
  const [requestPending,setRequestPending]=useState(false);
  const [state, setState] = useState<State | null>(null);
  const [chat, setChat] = useState<Message[]>([]);
  const [volume, setVolume] = useState(1);
  const drag = useRef<number|null>(null);
  const [dragPos, setDragPos] = useState<number|null>(null);
  const [title, setTitle] = useState(''), [text, setText] = useState('');
  const [note, setNote] = useState(''), [members, setMembers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [sending, setSending] = useState(false);
  const [clock, setClock] = useState({ time: 0, length: 0, paused: true, ready: false });
  const player = useRef<{p: Player; src: string} | null>(null), offset = useRef(0), latest = useRef<State | null>(null);
  const leader = useRef(false), restore = useRef(false), heartbeat = useRef(0);
  const adPos = useRef<number|null>(null), lastSeek = useRef(0);
  const currentRoom = useRef<string | null>(null), chatBox = useRef<HTMLDivElement>(null), fullBox = useRef<HTMLDivElement>(null);
  const library=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!room||!owner||!library.current)return;
    return mountLibrary({root:library.current,auth,note:setNote,scope:room,playlistRoot:playlistRoot.current,
      loadPlaylistConfig:async()=>(await get(ref(rtdb,`watch/${room}/playlist`))).val(),savePlaylistConfig:cfg=>set(ref(rtdb,`watch/${room}/playlist`),cfg),
      ownerSecret:async()=>String((await get(ref(rtdb,'cinemaMediaSecrets/owner'))).val()||''),
      turnUrls:async()=>((await getDoc(doc(db,'config','turn'))).data()?.['urls'] as string[]|undefined)??[],
      play:link=>{
        setNote('');leader.current=false;restore.current=false;
        void set(ref(rtdb,`watch/${room}/state`),{url:link,playing:false,pos:0,at:serverTimestamp()}).catch(()=>setNote('Не удалось показать видео.'));
      },
      canDelete:async link=>{const list=(await get(ref(rtdb,`watchInvites/${me}`))).val()??{};for(const id of Object.keys(list)){if((await get(ref(rtdb,`watch/${id}/pinned`))).val()===link)return false}return true},
      removed:link=>{
        if(latest.current?.url===link)void set(ref(rtdb,`watch/${room}/state`),null).catch(()=>{});
      }});
  },[room,owner,me]);
  const video = useMemo(() => state?.url ? parseVideo(state.url) : null, [state?.url]);
  const [onPlayer] = useState(() => (p: Player | null, src: string) => {
    if(p) player.current={p,src}; else if(player.current?.src===src)player.current=null;
  });
  const error = (msg = 'Не удалось выполнить действие. Проверьте связь и правила Firebase.'): void => setNote(msg);
  const attempt = (p: Promise<unknown>): void => { void p.catch(() => error()); };
  const exit = (): void => {
    setSettingsOpen(false);currentRoom.current=null;leader.current=false;restore.current=false;latest.current=null;
    player.current?.p.pause();setState(null);setRoom(null);setChat([]);setText('');setClock({time:0,length:0,paused:true,ready:false});
  };
  useEffect(() => onValue(ref(rtdb,'.info/serverTimeOffset'),s=>{offset.current=s.val()||0}),[]);
  useEffect(() => {
    if(!me)return;
    return onValue(ref(rtdb,`watchInvites/${me}`),s=>{
      setRooms(Object.entries(s.val()??{}) as [string,string][]);setRoomsReady(true);
    },()=>{setRooms([]);setRoomsReady(true);setNote("Не удалось загрузить приглашения. Проверьте подключение и повторите вход.")});
  },[me,owner]);
  useEffect(()=>{
    if(!invite||!me)return;
    const {room:id,ticket}=invite;
    let active=true;
    const enterTicket=()=>{
      if(!active)return;
      currentRoom.current=id;restore.current=owner;leader.current=false;setRoom(id);
    };
    if(owner)enterTicket();
    else void set(ref(rtdb,`watch/${id}/members/${me}`),ticket).then(enterTicket,()=>{
      if(active)setNote('Приглашение недействительно или доступ отозван.');
    });
    return ()=>{active=false};
  },[invite,me,owner]);
  useEffect(()=>{
    if(!room)return;
    let active=true;
    const lost=()=>{if(active){exit();error('Доступ в зал закрыт или потеряно соединение.')}};
    setChat([]);setMembers([]);latest.current=null;setState(null);
    const a=onValue(ref(rtdb,`watch/${room}/state`),s=>{
      if(!active)return;
      const next=s.val() as State|null;
      if(next?.url!==latest.current?.url){setClock({time:0,length:0,paused:true,ready:false})}
      latest.current=next;setState(next);
    },lost);
    const b=onChildAdded(query(ref(rtdb,`watch/${room}/chat`),limitToLast(200)),s=>{
      if(active)setChat(c=>[...c.filter(x=>x.key!==s.key),{key:s.key!,...s.val()}].slice(-200));
    },lost);
    const c=owner?onValue(ref(rtdb,`watchTickets/${room}`),s=>setMembers(Object.keys(s.val()??{})),lost):()=>{};
    const membership=!owner?onValue(ref(rtdb,`watch/${room}/members/${me}`),s=>{
      if(typeof s.val()!=='string')lost();
    },lost):()=>{};
    const hostOff=onValue(ref(rtdb,`watch/${room}/host`),s=>setHost(s.val()),lost);
    const pinOff=owner?onValue(ref(rtdb,`watch/${room}/pinned`),s=>setPinned(s.val()??''),lost):()=>{};
    const sid=push(ref(rtdb,`watch/${room}/host`)).key;
    let hostTimer:ReturnType<typeof setInterval>|undefined,requestOff=()=>{},requestChangeOff=()=>{};
    if(owner&&sid){
      const beat=()=>{if(active)void set(ref(rtdb,`watch/${room}/host`),{sid,at:serverTimestamp()}).catch(()=>{})};beat();hostTimer=setInterval(beat,5000);
      const consume=(snap:D.DataSnapshot)=>{const q=snap.val(),state=latest.current;if(active&&q?.sid===sid&&state&&q.url===state.url&&q.version===state.at&&q.playing===!state.playing&&Math.abs(Date.now()+offset.current-q.at)<15000)guestControl.current();void remove(snap.ref).catch(()=>{})};
      requestOff=onChildAdded(ref(rtdb,`watch/${room}/requests`),consume,lost);
      requestChangeOff=onChildChanged(ref(rtdb,`watch/${room}/requests`),consume,lost);
    }
    return()=>{active=false;clearInterval(hostTimer);a();b();c();membership();hostOff();pinOff();requestOff();requestChangeOff()};
  },[room,owner,invite,me]);
  useEffect(()=>{const el=chatBox.current;if(el)el.scrollTop=el.scrollHeight},[chat]);

  const publish=(s: State): void=>{
    const id=currentRoom.current;if(!id||!owner)return;
    latest.current=s;setState(s);
    attempt(update(ref(rtdb,`watch/${id}/state`),{playing:s.playing,pos:s.pos,length:player.current?.p.length()||0,at:serverTimestamp()}));
  };
  const guestControl=useRef<()=>void>(()=>{});
  const tick=useRef<()=>void>(()=>{});
  tick.current=()=>{
    const p=player.current?.p,s=latest.current;
    if(!currentRoom.current||!p||!s||player.current?.src!==parseVideo(s.url)?.src||!p.ready())return;
    const time=p.time(),length=p.length();
    setClock({time,length,paused:p.paused(),ready:true});
    // Реклама: не перематываем и не ставим на паузу, чтобы её можно было пропустить.
    if(p.ad?.()){adPos.current??=targetTime(s,Date.now(),offset.current);return}
    if(adPos.current!==null){
      const pos=adPos.current;adPos.current=null;lastSeek.current=0;
      if(owner&&leader.current&&s.playing){p.seek(pos);heartbeat.current=Date.now();publish({...s,pos,at:Date.now()+offset.current});return}
    }
    if(owner&&restore.current){
      restore.current=false;const pos=clampTime(s.pos,length);p.seek(pos);p.pause();
      publish({...s,playing:false,pos,at:Date.now()+offset.current});return;
    }
    // Завершённый фильм не должен самозапускаться по кругу из-за старого playing=true.
    if(!p.ongoing?.()&&s.playing&&p.paused()&&atVideoEnd(time,length)&&atVideoEnd(targetTime(s,Date.now(),offset.current,length),length)){
      if(owner){leader.current=false;publish({...s,playing:false,pos:length,at:Date.now()+offset.current})}
      return;
    }
    if(owner&&leader.current&&s.playing&&!p.paused()&&Date.now()-heartbeat.current>2000){
      heartbeat.current=Date.now();publish({...s,pos:clampTime(time,length),at:Date.now()+offset.current});return;
    }
    if(s.playing&&p.busy?.())return; // пока идёт буферизация, не перематываем
    const want=targetTime(s,Date.now(),offset.current,length);
    const limit=parseVideo(s.url)?.kind==='vk'?(s.playing?2.5:1.1):(s.playing?2:0.35);
    if(Math.abs(time-want)>limit&&Date.now()-lastSeek.current>2500){lastSeek.current=Date.now();p.seek(want)}
    if(s.playing&&p.paused())p.play();
    if(!s.playing&&!p.paused())p.pause();
  };
  useEffect(()=>{const i=window.setInterval(()=>tick.current(),500);return()=>window.clearInterval(i)},[]);
  useEffect(()=>{tick.current()},[state]);

  const control=(kind:'toggle'|'seek',value=0):void=>{
    const p=player.current?.p,s=latest.current;if(!owner||!p?.ready()||p.ad?.()||!s)return;
    const playing=kind==='toggle'?!s.playing:s.playing;
    const replay=kind==='toggle'&&playing&&!p.ongoing?.()&&atVideoEnd(p.time(),p.length());
    const pos=replay?0:clampTime(kind==='seek'?value:p.time(),p.length());
    leader.current=playing;heartbeat.current=lastSeek.current=Date.now();restore.current=false;
    if(kind==='seek')p.seek(pos);else if(playing){if(replay)p.seek(0);p.play()}else p.pause();
    publish({...s,pos,playing,at:Date.now()+offset.current});
  };
  guestControl.current=()=>control('toggle');
  const requestToggle=async():Promise<void>=>{
    const s=latest.current,id=currentRoom.current;
    if(owner||!id||!s||!host||Math.abs(Date.now()+offset.current-host.at)>=18000||requestPending)return;
    setRequestPending(true);
    try{await set(ref(rtdb,`watch/${id}/requests/${me}`),{sid:host.sid,at:serverTimestamp(),url:s.url,version:s.at,playing:!s.playing})}catch{error('Ведущий должен находиться в зале.')}finally{setRequestPending(false)}
  };
  const enter=async(id:string):Promise<void>=>{
    if(!owner){if(!rooms.some(([key])=>key===id)||typeof (await get(ref(rtdb,`watch/${id}/members/${me}`))).val()!=='string')throw Error('No access');}
    currentRoom.current=id;restore.current=owner;leader.current=false;setNote('');setRoom(id);
  };
  const open=async(id?:string):Promise<void>=>{
    if(busy)return;setBusy(true);
    try{
      if(id)await enter(id);
      else{
        if(!owner)return;
        const key=push(ref(rtdb,'watch')).key!,name=title.trim()||'Комната';
        await update(ref(rtdb),{[`watch/${key}`]:{owner:me,name,members:{[me]:true}},[`watchInvites/${me}/${key}`]:name});
        await enter(key);
      }
    }catch{error('Не удалось открыть комнату. Проверьте доступ и правила Firebase.')}finally{setBusy(false)}
  };
  const say=async():Promise<void>=>{
    const t=text.trim();if(!room||!t||sending)return;
    setSending(true);setText('');
    try{await push(ref(rtdb,`watch/${room}/chat`),{uid:me,name:S.name,text:t})}
    catch{if(currentRoom.current===room)setText(v=>v||t);error('Не удалось отправить сообщение.')}
    finally{setSending(false)}
  };
  const commit=():void=>{const v=drag.current;drag.current=null;setDragPos(null);if(v!==null)control('seek',v)};
  const sound=(v:number):void=>{setVolume(v);player.current?.p.volume?.(v)};
  const full=():void=>{const el=fullBox.current;if(!el)return;if(document.fullscreenElement){void document.exitFullscreen();return}if(!el.requestFullscreen||el.classList.contains('wide')){el.classList.toggle('wide');return}void el.requestFullscreen().catch(()=>el.classList.toggle('wide'))};
  const shown=dragPos??clock.time;
  const syncable=video&&video.kind!=='reddit';
  return <div className="cinema-page">
    <header className="cinema-header">
      <div><Film size={24}/><div><h2>Кинозал</h2>{room&&<small>{rooms.find(([id])=>id===room)?.[1]||'Комната'}</small>}</div></div>
      {owner&&room&&<button type="button" className="cinema-btn" onClick={()=>{setRoomTitle(rooms.find(([id])=>id===room)?.[1]||'');setSettingsOpen(true)}}>⚙ Настройки зала</button>}
      <button type="button" className="cinema-btn" onClick={()=>room?exit():onClose()}><ArrowLeft size={17}/>{room?'Выйти из зала':'Закрыть'}</button>
    </header>
    {note&&<p role="status" className="cinema-note">{note}</p>}
    {!room?<div className="cinema-lobby">
      {owner&&<form className="cinema-card" onSubmit={e=>{e.preventDefault();void open()}}>
        <h3>Создать зал</h3><input placeholder="Название комнаты" maxLength={40} value={title} onChange={e=>setTitle(e.target.value)}/>
        <button className="cinema-primary" disabled={busy}>Создать комнату</button>
      </form>}
      <div className="cinema-card"><h3>Ваши комнаты</h3>
        {rooms.map(([id,name])=><button type="button" className="cinema-room" key={id} disabled={busy} onClick={()=>void open(id)}><Film size={19}/><span>{name}</span><ArrowRight size={17}/></button>)}
        {!rooms.length&&<p>{roomsReady?'Приглашения появятся здесь.':'Загружаем комнаты…'}</p>}
      </div>
    </div>:<div className="cinema-grid">
      <div className="cinema-main">
        <section className="cinema-card cinema-player" ref={fullBox}>
          <div className="cinema-stage">
            {video?<Screen key={video.src} video={video} onPlayer={onPlayer} onError={setNote}/>:<div className="cinema-empty"><Film size={36}/><p>Пока нет видео</p></div>}
            {video?.kind==='file'&&<div className={'cinema-cover'+(!state?.playing?' cinema-paused':'')} onDoubleClick={full} onClick={()=>owner?control('toggle'):void requestToggle()}>{!state?.playing&&<button type="button" className="cinema-center-play" aria-label="Начать просмотр" disabled={!clock.ready||(!owner&&(!host||Math.abs(Date.now()+offset.current-host.at)>=18000))} onClick={e=>{e.stopPropagation();if(owner)control('toggle');else void requestToggle()}}><Play size={32} fill="currentColor"/></button>}</div>}
          </div>
          {syncable&&<div className="cinema-controls">
            {<button type="button" disabled={!clock.ready||(!owner&&(!host||Math.abs(Date.now()+offset.current-host.at)>=18000||requestPending))} aria-label="Воспроизвести или поставить на паузу" onClick={()=>owner?control('toggle'):void requestToggle()}>{state?.playing?<Pause size={20}/>:<Play size={20}/>}</button>}
            {owner&&<>
              <button type="button" disabled={!clock.ready} aria-label="Назад на 10 секунд" onClick={()=>control('seek',clock.time-10)}><SkipBack size={18}/></button>
              <button type="button" disabled={!clock.ready} aria-label="Вперёд на 10 секунд" onClick={()=>control('seek',clock.time+10)}><SkipForward size={18}/></button>
            </>}
            <input aria-label="Позиция видео" type="range" min={0} step={0.1} max={clock.length||1} value={Math.min(shown,clock.length||1)} disabled={!owner||!clock.ready}
              onChange={e=>{drag.current=Number(e.target.value);setDragPos(drag.current)}} onPointerUp={commit} onKeyUp={commit} onBlur={commit}/>
            <small>{format(shown)} / {format(clock.length)}</small>
            {!owner&&<button type="button" disabled={!state?.playing} onClick={()=>{sound(volume||1);player.current?.p.play()}}><Volume2 size={18}/> Звук</button>}
            {video?.kind==='file'&&<>
              <button type="button" aria-label="Выключить или включить звук" onClick={()=>sound(volume?0:1)}>{volume?<Volume2 size={18}/>:<VolumeX size={18}/>}</button>
              <input className="cinema-vol" aria-label="Громкость видео" type="range" min={0} max={1} step={0.05} value={volume} onChange={e=>sound(Number(e.target.value))}/>
            </>}
            <button type="button" aria-label="На весь экран" onClick={full}><Maximize size={18}/></button>
          </div>}
        </section>
        {owner&&<section className="cinema-card">
          <div ref={library}/>
          <div className="cinema-settings-backdrop" hidden={!settingsOpen}><section role="dialog" aria-modal="true" aria-label="Настройки зала" className="cinema-settings-card">
          <header><h3>Настройки зала</h3><button type="button" onClick={()=>setSettingsOpen(false)} aria-label="Закрыть">✕</button></header>
          <form className="cinema-form" onSubmit={e=>{e.preventDefault();if(room)void renameRoom(D,rtdb,room,me,roomTitle).then(()=>setNote('Название сохранено.'),()=>error())}}><input aria-label="Название зала" maxLength={40} value={roomTitle} onChange={e=>setRoomTitle(e.target.value)}/><button type="submit">Сохранить имя</button></form>
          <button type="button" className="cinema-btn" onClick={()=>{if(!room)return;if(pinned){if(window.confirm('Открепить защищённое видео?'))attempt(remove(ref(rtdb,`watch/${room}/pinned`)))}else if(state?.url)attempt(set(ref(rtdb,`watch/${room}/pinned`),state.url));else error('Сначала выберите видео.')}}>{pinned?'Открепить видео':'Закрепить видео'}</button>
          <button type="button" className="cinema-danger" onClick={()=>{if(room&&window.confirm('Удалить зал и отозвать доступ у всех? Видео на сервере останутся.'))void deleteRoom(D,rtdb,room,me).then(()=>{exit();setNote('Зал удалён.')},()=>error())}}>Удалить зал</button>
          <div ref={playlistRoot}/><details open><summary>Участники зала</summary><div className="cinema-invites">
            {members.filter(uid=>!S.friends.some(f=>f.state==='friend'&&f.otherUid===uid)).map(uid=>
              <button type="button" className="cinema-danger" key={uid} onClick={()=>attempt(changeInvite(D,rtdb,room,uid,'',true,async()=>{}))}>Закрыть доступ · {uid}</button>)}
            {S.friends.filter(f=>f.state==='friend').map(f=>{
              const has=members.includes(f.otherUid);
              return <button type="button" className={has?'cinema-danger':'cinema-btn'} key={f.id} onClick={e=>{
                const btn=e.currentTarget;btn.disabled=true;
                void changeInvite(D,rtdb,room,f.otherUid,rooms.find(([id])=>id===room)?.[1]||'Комната',has,t=>S.send(f,t))
                  .then(sent=>setNote(has?'Доступ закрыт.':sent?'Приглашение отправлено в личный чат.':'Доступ выдан, но сообщение не отправлено.'),()=>error('Не удалось изменить доступ.'))
                  .finally(()=>{btn.disabled=false});
              }}>{has?'Забрать: ':'Пригласить: '}{f.name}</button>
            })}
          </div></details></section></div>
        </section>}
      </div>
      <aside className="cinema-card cinema-side">
        <h3>Голос</h3><CinemaVoice key={room} room={room} me={me} name={S.name} button={voiceButton}/>
        <h3>Чат</h3><div className="cinema-chat" ref={chatBox}>{chat.map(c=><div key={c.key} className="cinema-message"><b>{c.name}</b><span>{c.text}</span></div>)}{!chat.length&&<p>Пока нет сообщений.</p>}</div>
        <form className="cinema-form" onSubmit={e=>{e.preventDefault();void say()}}><input aria-label="Сообщение" placeholder="Сообщение…" maxLength={500} value={text} onChange={e=>setText(e.target.value)}/><button className="cinema-primary" aria-label="Отправить" disabled={sending||!text.trim()}><Send size={18}/></button></form>
      </aside>
    </div>}
  </div>;
}

export function useCinemaAccess(): boolean {
  const me=useSocial().uid;
  const [allowed,setAllowed]=useState(false);
  useEffect(()=>{setAllowed(false);if(!me)return;return onValue(ref(rtdb,`watchInvites/${me}`),s=>setAllowed(s.exists()),()=>setAllowed(false))},[me]);
  return !!me&&me===auth.currentUser?.uid&&(isOwner()||allowed);
}
