import {changeInvite} from '../../../web/assets/invites.js';
import * as D from 'firebase/database';
import { mountHall } from '../../../web/assets/hall.js';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, Film, Maximize, Pause, Play, Send, SkipBack, SkipForward, Volume2, Pin, Copy } from 'lucide-react';
import { limitToLast, onChildAdded, onValue, push, query, ref, serverTimestamp, set, update } from 'firebase/database';
import { auth, rtdb } from '../social/firebase';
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
  const [state, setState] = useState<State | null>(null);
  const [chat, setChat] = useState<Message[]>([]);
  const [title, setTitle] = useState(''), [url, setUrl] = useState(''), [text, setText] = useState('');
  const [note, setNote] = useState(''), [members, setMembers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [sending, setSending] = useState(false);
  const [clock, setClock] = useState({ time: 0, length: 0, paused: true, ready: false });
  const player = useRef<{p: Player; src: string} | null>(null), offset = useRef(0), latest = useRef<State | null>(null);
  const leader = useRef(false), restore = useRef(false), heartbeat = useRef(0);
  const adPos = useRef<number|null>(null), lastSeek = useRef(0);
  const currentRoom = useRef<string | null>(null), chatBox = useRef<HTMLDivElement>(null), fullBox = useRef<HTMLDivElement>(null);
  const hall=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!room||!me||!hall.current)return;
    return mountHall(hall.current,{D,db:rtdb,auth,room,me,owner,
      resume:(url,version)=>{
        const s=latest.current,p=player.current?.p;
        if(!owner||!p?.ready()||s?.url!==url||s.at!==version||s.playing||restore.current)return;
        const pos=atVideoEnd(s.pos,p.length())?0:s.pos;
        leader.current=true;heartbeat.current=Date.now();p.seek(pos);p.play();
        void update(ref(rtdb,`watch/${room}/state`),{playing:true,pos,at:serverTimestamp()}).catch(()=>setNote('Не удалось продолжить.'));
      },
      select:(url,pos)=>{
        restore.current=false;leader.current=true;heartbeat.current=Date.now();
        return set(ref(rtdb,`watch/${room}/state`),{url,pos,playing:true,at:serverTimestamp()});
      }});
  },[room,me,owner]);
  const video = useMemo(() => state?.url ? parseVideo(state.url) : null, [state?.url]);
  const [onPlayer] = useState(() => (p: Player | null, src: string) => {
    if(p) player.current={p,src}; else if(player.current?.src===src)player.current=null;
  });
  const error = (msg = 'Не удалось выполнить действие. Проверьте связь и правила Firebase.'): void => setNote(msg);
  const attempt = (p: Promise<unknown>): void => { void p.catch(() => error()); };
  const exit = (): void => {
    currentRoom.current=null;leader.current=false;restore.current=false;latest.current=null;
    player.current?.p.pause();setState(null);setRoom(null);setChat([]);setText('');setClock({time:0,length:0,paused:true,ready:false});
  };
  useEffect(() => onValue(ref(rtdb,'.info/serverTimeOffset'),s=>{offset.current=s.val()||0}),[]);
  useEffect(() => {
    if(!me||!owner)return;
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
      if(next?.url!==latest.current?.url){setClock({time:0,length:0,paused:true,ready:false});if(owner&&next?.url)setUrl(next.url)}
      latest.current=next;setState(next);
    },lost);
    const b=onChildAdded(query(ref(rtdb,`watch/${room}/chat`),limitToLast(200)),s=>{
      if(active)setChat(c=>[...c.filter(x=>x.key!==s.key),{key:s.key!,...s.val()}].slice(-200));
    },lost);
    const c=owner?onValue(ref(rtdb,`watchTickets/${room}`),s=>setMembers(Object.keys(s.val()??{})),lost):()=>{};
    const membership=!owner&&invite?onValue(ref(rtdb,`watch/${room}/members/${me}`),s=>{
      if(s.val()!==invite.ticket)lost();
    },lost):()=>{};
    return()=>{active=false;a();b();c();membership()};
  },[room,owner,invite,me]);
  useEffect(()=>{const el=chatBox.current;if(el)el.scrollTop=el.scrollHeight},[chat]);

  const publish=(s: State): void=>{
    const id=currentRoom.current;if(!id||!owner)return;
    latest.current=s;setState(s);
    attempt(update(ref(rtdb,`watch/${id}/state`),{playing:s.playing,pos:s.pos,length:player.current?.p.length()||0,at:serverTimestamp()}));
  };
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
    if(s.playing&&p.paused()&&atVideoEnd(time,length)&&atVideoEnd(targetTime(s,Date.now(),offset.current,length),length)){
      if(owner){leader.current=false;publish({...s,playing:false,pos:length,at:Date.now()+offset.current})}
      return;
    }
    if(owner&&leader.current&&s.playing&&!p.paused()&&Date.now()-heartbeat.current>2000){
      heartbeat.current=Date.now();publish({...s,pos:clampTime(time,length),at:Date.now()+offset.current});return;
    }
    const want=targetTime(s,Date.now(),offset.current,length);
    const limit=parseVideo(s.url)?.kind==='vk'?(s.playing?2.5:1.1):(s.playing?1:0.35);
    if(Math.abs(time-want)>limit&&Date.now()-lastSeek.current>2500){lastSeek.current=Date.now();p.seek(want)}
    if(s.playing&&p.paused())p.play();
    if(!s.playing&&!p.paused())p.pause();
  };
  useEffect(()=>{const i=window.setInterval(()=>tick.current(),500);return()=>window.clearInterval(i)},[]);
  useEffect(()=>{tick.current()},[state]);

  const control=(kind:'toggle'|'seek',value=0):void=>{
    const p=player.current?.p,s=latest.current;if(!owner||!p?.ready()||p.ad?.()||!s)return;
    const playing=kind==='toggle'?!s.playing:s.playing;
    const replay=kind==='toggle'&&playing&&atVideoEnd(p.time(),p.length());
    const pos=replay?0:clampTime(kind==='seek'?value:p.time(),p.length());
    leader.current=playing;heartbeat.current=lastSeek.current=Date.now();restore.current=false;
    if(kind==='seek')p.seek(pos);else if(playing){if(replay)p.seek(0);p.play()}else p.pause();
    publish({...s,pos,playing,at:Date.now()+offset.current});
  };
  const enter=async(id:string):Promise<void>=>{
    if(!owner)return;
    currentRoom.current=id;restore.current=owner;leader.current=false;setNote('');setRoom(id);
  };
  const open=async(id?:string):Promise<void>=>{
    if(busy)return;setBusy(true);
    try{
      if(id)await enter(id);
      else{
        const key=push(ref(rtdb,'watch')).key!,name=title.trim()||'Комната';
        await update(ref(rtdb),{[`watch/${key}`]:{owner:me,name,members:{[me]:true}},[`watchInvites/${me}/${key}`]:name});
        await enter(key);
      }
    }catch{error('Не удалось открыть комнату. Проверьте доступ и правила Firebase.')}finally{setBusy(false)}
  };
  const show=():void=>{
    if(!room||!owner||!parseVideo(url))return error('Вставьте поддерживаемую ссылку на видео.');
    setNote('');leader.current=false;restore.current=false;
    attempt(set(ref(rtdb,`watch/${room}/state`),{url:url.trim(),playing:false,pos:0,at:serverTimestamp()}));
  };
  const say=async():Promise<void>=>{
    const t=text.trim();if(!room||!t||sending)return;
    setSending(true);setText('');
    try{await push(ref(rtdb,`watch/${room}/chat`),{uid:me,name:S.name,text:t})}
    catch{if(currentRoom.current===room)setText(v=>v||t);error('Не удалось отправить сообщение.')}
    finally{setSending(false)}
  };
  const syncable=video&&video.kind!=='reddit';
  return <div className="cinema-page">
    <header className="cinema-header">
      <div><Film size={24}/><div><h2>Кинозал</h2>{room&&<small>{rooms.find(([id])=>id===room)?.[1]||'Комната'}</small>}</div></div>
      <button type="button" className="cinema-btn" onClick={()=>room&&!invite?exit():onClose()}><ArrowLeft size={17}/>{room?'Выйти из зала':'Закрыть'}</button>
    </header>
    {note&&<p role="status" className="cinema-note">{note}</p>}
    {!room&&!owner?(!note&&<p>Проверяем приглашение…</p>):!room?<div className="cinema-lobby">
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
        <section className="hall" ref={hall}/>
        <section className="cinema-card cinema-player" ref={fullBox}>
          <div className="cinema-stage">
            {video?<Screen key={video.src} video={video} onPlayer={onPlayer} onError={setNote}/>:<div className="cinema-empty"><Film size={36}/><p>Пока нет видео</p></div>}
            {video?.kind==='file'&&<div className="cinema-cover" onClick={()=>owner?control('toggle'):state?.playing&&player.current?.p.play()}/>}
          </div>
          {syncable&&<div className="cinema-controls">
            {owner&&<>
              <button type="button" disabled={!clock.ready} aria-label="Воспроизвести или поставить на паузу" onClick={()=>control('toggle')}>{state?.playing?<Pause size={20}/>:<Play size={20}/>}</button>
              <button type="button" disabled={!clock.ready} aria-label="Назад на 10 секунд" onClick={()=>control('seek',clock.time-10)}><SkipBack size={18}/></button>
              <button type="button" disabled={!clock.ready} aria-label="Вперёд на 10 секунд" onClick={()=>control('seek',clock.time+10)}><SkipForward size={18}/></button>
            </>}
            <input aria-label="Позиция видео" type="range" min={0} step={0.1} max={clock.length||1} value={Math.min(clock.time,clock.length||1)} disabled={!owner||!clock.ready} onChange={e=>control('seek',Number(e.target.value))}/>
            <small>{format(clock.time)} / {format(clock.length)}</small>
            {!owner&&<button type="button" disabled={!state?.playing} onClick={()=>player.current?.p.play()}><Volume2 size={18}/> Подключить</button>}
            <button type="button" aria-label="На весь экран" onClick={()=>{const el=fullBox.current;if(!el)return;if(document.fullscreenElement){void document.exitFullscreen();return}if(!el.requestFullscreen||el.classList.contains('wide')){el.classList.toggle('wide');return}void el.requestFullscreen().catch(()=>el.classList.toggle('wide'))}}><Maximize size={18}/></button>
          </div>}
        </section>
        {owner&&<section className="cinema-card">
          <h3>Видео</h3><form className="cinema-form" onSubmit={e=>{e.preventDefault();show()}}><input placeholder="YouTube, VK Видео, Rutube, Reddit, MP4" value={url} onChange={e=>setUrl(e.target.value)}/><button className="cinema-primary">Показать всем</button></form>
          <h3>Доступ в зал</h3><div className="cinema-invites">
            {members.filter(uid=>!S.friends.some(f=>f.state==='friend'&&f.otherUid===uid)).map(uid=>
              <button type="button" className="cinema-danger" key={uid} onClick={()=>attempt(changeInvite(D,rtdb,room,uid,'',true,async()=>{}))}>Закрыть доступ · {uid}</button>)}
            {S.friends.filter(f=>f.state==='friend').map(f=>{
              const has=members.includes(f.otherUid);
              return <button type="button" className={has?'cinema-danger':'cinema-btn'} key={f.id} onClick={e=>{
                const btn=e.currentTarget;btn.disabled=true;
                void changeInvite(D,rtdb,room,f.otherUid,rooms.find(([id])=>id===room)?.[1]||'Комната',has,t=>S.send(f,t))
                  .then(()=>setNote(has?'Доступ закрыт.':'Приглашение отправлено в личный чат.'),()=>error('Не удалось изменить доступ.'))
                  .finally(()=>{btn.disabled=false});
              }}>{has?'Забрать: ':'Пригласить: '}{f.name}</button>
            })}
          </div>
        </section>}
      </div>
      <aside className="cinema-card cinema-side">
        <h3>Голос</h3><CinemaVoice key={room} room={room} me={me} name={S.name} button={voiceButton}/>
        {state?.url&&video&&<div className="cinema-pin"><Pin size={17}/><div><b>Закреплённое видео</b><a href={state.url} target="_blank" rel="noopener noreferrer" title={state.url}>{state.url}</a></div><button type="button" aria-label="Копировать ссылку" onClick={()=>void navigator.clipboard.writeText(state.url).then(()=>setNote('Ссылка скопирована.'),()=>setNote('Не удалось скопировать ссылку.'))}><Copy size={17}/></button></div>}
        <h3>Чат</h3><div className="cinema-chat" ref={chatBox}>{chat.map(c=><div key={c.key} className="cinema-message"><b>{c.name}</b><span>{c.text}</span></div>)}{!chat.length&&<p>Пока нет сообщений.</p>}</div>
        <form className="cinema-form" onSubmit={e=>{e.preventDefault();void say()}}><input aria-label="Сообщение" placeholder="Сообщение…" maxLength={500} value={text} onChange={e=>setText(e.target.value)}/><button className="cinema-primary" aria-label="Отправить" disabled={sending||!text.trim()}><Send size={18}/></button></form>
      </aside>
    </div>}
  </div>;
}

export function useCinemaAccess(): boolean {
  const me=useSocial().uid;
  return !!me&&me===auth.currentUser?.uid&&isOwner();
}
