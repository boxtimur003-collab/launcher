import { useEffect, useRef, useState } from 'react';
import { createCallFullscreen, type CallFullscreenController } from '../../../web/assets/call-fullscreen.mjs';
import {
  Ellipsis,
  Maximize,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  PhoneOff,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useVoice } from '../social/VoiceProvider';
import { CallLayout, CallTile, ScreenPicker, VideoStage } from './VideoStage';
import { useLauncher } from '../store';
import { useGroups } from '../social/GroupsProvider';
import { useSocial } from '../social/SocialProvider';
import { Avatar, GroupTile } from './Avatar';
import { clockText, people } from '../../mobile/clock';
import { MOD_CALL_OPEN_EVENT } from './modCameraAction';

interface Tile {
  id: string;
  uid: string;
  name: string;
  stream: MediaStream | null;
  kind: 'camera' | 'screen' | null;
  speaking: boolean;
  muted: boolean;
  state: string;
  mine: boolean;
}

/**
 * Звонок: на весь экран (плитки участников, нижняя панель, список участников)
 * или свёрнутая панель снизу, чтобы пользоваться приложением во время разговора.
 * Логика звонка (voice.ts, VoiceProvider) не менялась: здесь только разметка.
 */
export function VoiceDock(): JSX.Element | null {
  const V = useVoice();
  const S = useSocial();
  const G = useGroups();
  const L = useLauncher();
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState(true);
  const [panel, setPanel] = useState(false);
  const [menu, setMenu] = useState(false);
  const [full,setFull]=useState(false);
  const fullscreen=useRef<CallFullscreenController|null>(null);
  const toast=useRef(L.toast);
  toast.current=L.toast;
  const [since, setSince] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const roomKey = V.room ? `${V.room.gid}/${V.room.cid}` : '';
  const isDm = V.room?.gid === 'dm';
  const peers = V.state?.peers ?? [];
  const connected = peers.filter((p) => p.state === 'connected').length;
  useEffect(()=>{
    setFull(false);
    if(!roomKey||!open)return;
    const controller=createCallFullscreen(document,setFull,()=>toast.current('error','Не удалось открыть полный экран звонка.'));
    fullscreen.current=controller;
    return()=>{fullscreen.current=null;controller.dispose();};
  },[roomKey,open]);
  const toggleFull=():void=>{void fullscreen.current?.toggle();};

  // личный звонок открываем сразу на весь экран, голосовой канал сворачиваем: из него удобно писать в чат
  useEffect(() => {
    setOpen(Boolean(roomKey) && isDm);
    setPanel(false);
    setMenu(false);
    setSince(null);
  }, [roomKey, isDm]);

  useEffect(()=>{
    const room=V.room;if(!room)return;
    const reveal=(event:Event)=>{
      if((event as CustomEvent<unknown>).detail!==room)return;
      setOpen(true);setPanel(false);setMenu(false);
    };
    window.addEventListener(MOD_CALL_OPEN_EVENT,reveal);
    return()=>window.removeEventListener(MOD_CALL_OPEN_EVENT,reveal);
  },[V.room]);

  // время разговора идёт с того момента, когда кто-то действительно на связи
  useEffect(() => {
    if (connected > 0) setSince((old) => old ?? Date.now());
  }, [connected, roomKey]);
  useEffect(() => {
    if (since === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [since]);

  if (!V.room) return null;

  const video = V.state?.video ?? null;
  const show = (kind: 'camera' | 'screen' | null): void => {
    void V.setVideo(kind).catch(() =>
      L.toast('error', kind === 'camera' ? 'Камера недоступна.' : 'Не удалось показать экран.'),
    );
  };
  const muted = V.state?.muted ?? false;
  const deaf = V.state?.deafened ?? false;
  const micOff = muted || deaf;
  const failed = peers.find((p) => p.state === 'failed');
  const clock = since === null ? '' : clockText(Math.max(0, Math.floor((now - since) / 1000)));
  const count = peers.length + 1;
  const status = failed
    ? 'Нет связи'
    : V.calling
      ? `Звоним: ${V.calling.name}…`
      : V.joining
        ? 'Подключение…'
        : connected > 0
          ? `${people(count)} · ${clock}`
          : isDm
            ? 'Соединение…'
            : 'Вы одни в канале';
  const title = V.calling?.name ?? V.room.label;

  const tiles: Tile[] = [
    {
      id: 'me',
      uid: S.uid ?? '',
      name: S.name,
      stream: video ? (V.state?.stream ?? null) : null,
      kind: video,
      speaking: V.state?.selfSpeaking ?? false,
      muted: micOff,
      state: 'connected',
      mine: true,
    },
    ...peers.map((p) => ({
      id: p.uid,
      uid: p.uid,
      name: p.name,
      stream: p.video ? (p.stream ?? null) : null,
      kind: p.video,
      speaking: p.speaking,
      muted: false,
      state: p.state,
      mine: false,
    })),
  ];

  const picker = picking && (
    <ScreenPicker
      onClose={() => setPicking(false)}
      onPick={(id) => {
        setPicking(false);
        void window.timor.screen.select(id).then(() => show('screen'));
      }}
    />
  );

  // ---------- свёрнутый звонок ----------
  if (!open) {
    return (
      <>
        {tiles.some(t=>t.stream&&t.kind)&&<div className="call-mini-stage"><VideoStage /></div>}
        {picker}
        <div className="call-mini" role="region" aria-label="Звонок">
          {isDm ? (
            <Avatar uid={V.calling?.uid ?? peers[0]?.uid} name={title} size={46} />
          ) : (
            <GroupTile
              id={`${V.room.gid}/${V.room.cid}`}
              icon={G.groups.find((g) => g.id === V.room?.gid)?.icon}
              size={46}
            />
          )}
          <div className="cm-info">
            <b>{title}</b>
            <small className={failed ? 'bad' : ''} title={failed?.note}>
              {status}
            </small>
          </div>
          <div className="cm-faces">
            {tiles.slice(0, 4).map((f) => (
              <Avatar key={f.id} uid={f.uid} name={f.name} size={32} speaking={f.speaking} />
            ))}
          </div>
          <div className="cm-btns">
            <button
              className={`cm-btn${micOff ? ' off' : ' live'}`}
              title={muted ? 'Включить микрофон' : 'Выключить микрофон'}
              aria-pressed={micOff}
              onClick={V.toggleMute}
            >
              {micOff ? <MicOff size={22} /> : <Mic size={22} />}
            </button>
            <button
              className={`cm-btn${deaf ? ' off' : ''}`}
              title={deaf ? 'Включить звук' : 'Выключить звук'}
              aria-pressed={deaf}
              onClick={V.toggleDeafen}
            >
              {deaf ? <VolumeX size={22} /> : <Volume2 size={22} />}
            </button>
            <button
              className={`cm-btn${video === 'camera' ? ' live' : ''}`}
              title={video === 'camera' ? 'Выключить камеру' : 'Включить камеру'}
              onClick={() => show(video === 'camera' ? null : 'camera')}
            >
              {video === 'camera' ? <Video size={22} /> : <VideoOff size={22} />}
            </button>
            <button className="cm-btn" title="Развернуть звонок" onClick={() => setOpen(true)}>
              <Maximize size={22} />
            </button>
            <button className="cm-btn hang" title="Выйти из звонка" onClick={() => void V.leave()}>
              <PhoneOff size={22} />
            </button>
          </div>
        </div>
      </>
    );
  }

  // ---------- звонок на весь экран ----------
  const one = (t: Tile): JSX.Element => (
    <CallTile
      key={t.id}
      layoutId={t.id}
      uid={t.uid}
      name={t.name}
      stream={t.stream}
      kind={t.kind}
      speaking={t.speaking}
      muted={t.muted}
      state={t.state}
      mine={t.mine}
    />
  );

  return (
    <>
      {picker}
      <div className="call-view" role="region" aria-label="Звонок">
        <div className="cv-main">
          <div className="cv-top">
            <button className="cv-icon" title="Свернуть звонок" onClick={() => setOpen(false)}>
              <Minimize2 size={20} />
            </button>
            <div className="cv-title">
              <b>{title}</b>
              <small className={failed ? 'bad' : ''} title={failed?.note}>
                {status}
              </small>
            </div>
            <button type="button" className="cv-icon" aria-pressed={full} aria-label={full?'Выйти из полного экрана':'Во весь экран'}
              title={full?'Выйти из полного экрана':'Во весь экран'} onClick={toggleFull}>
              {full?<Minimize2 size={20}/>:<Maximize size={20}/>}
            </button>
          </div>

          <CallLayout sessionKey={roomKey}>{tiles.map(one)}</CallLayout>

          <div className="cv-bar">
            <div className="cv-group">
              <button
                className={`cv-btn round ${micOff ? 'off' : 'live'}`}
                title={muted ? 'Включить микрофон' : 'Выключить микрофон'}
                aria-pressed={micOff}
                onClick={V.toggleMute}
              >
                {micOff ? <MicOff size={22} /> : <Mic size={22} />}
              </button>
              <button
                className={`cv-btn round ${video === 'camera' ? 'live' : ''}`}
                title={video === 'camera' ? 'Выключить камеру' : 'Включить камеру'}
                aria-pressed={video === 'camera'}
                onClick={() => show(video === 'camera' ? null : 'camera')}
              >
                {video === 'camera' ? <Video size={22} /> : <VideoOff size={22} />}
              </button>
              <button
                className={`cv-btn round ${deaf ? 'off' : ''}`}
                title={deaf ? 'Включить звук' : 'Выключить звук'}
                aria-pressed={deaf}
                onClick={V.toggleDeafen}
              >
                {deaf ? <VolumeX size={22} /> : <Volume2 size={22} />}
              </button>
            </div>

            <div className="cv-center">
              <button
                className={`cv-btn${video === 'screen' ? ' share' : ''}`}
                title={video === 'screen' ? 'Остановить демонстрацию' : 'Демонстрация экрана'}
                onClick={() => (video === 'screen' ? show(null) : setPicking(true))}
              >
                <MonitorUp size={22} />
                <span className="lbl">{video === 'screen' ? 'Остановить' : 'Демонстрация'}</span>
              </button>
              <button
                className="cv-btn"
                title="Участники"
                aria-pressed={panel}
                onClick={() => setPanel(!panel)}
              >
                <Users size={22} />
                <span className="lbl">Участники</span>
                <span className="cv-count">{count}</span>
              </button>
              <button
                className="cv-btn"
                title="Свернуть звонок и открыть чат"
                onClick={() => setOpen(false)}
              >
                <MessageSquare size={22} />
                <span className="lbl">Чат</span>
              </button>
              <div className="cv-more">
                <button
                  className="cv-btn round"
                  title="Ещё"
                  aria-haspopup="menu"
                  aria-expanded={menu}
                  onClick={() => setMenu(!menu)}
                >
                  <Ellipsis size={22} />
                </button>
                {menu && (
                  <>
                    <div className="cv-menu-back" onClick={() => setMenu(false)} />
                    <div className="cv-menu" role="menu">
                      <button
                        role="menuitem"
                        onClick={() => {
                          setMenu(false);
                          setOpen(false);
                        }}
                      >
                        <Minimize2 size={20} /> Свернуть звонок
                      </button>
                      <button
                        role="menuitem"
                        onClick={() => {
                          setMenu(false);
                          toggleFull();
                        }}
                      >
                        {full?<Minimize2 size={20}/>:<Maximize size={20}/>} {full?'Выйти из полного экрана':'Во весь экран'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            <button
              className="cv-btn round hang"
              title="Выйти из звонка"
              onClick={() => void V.leave()}
            >
              <PhoneOff size={24} />
            </button>
          </div>
        </div>

        {panel && (
          <aside className="cv-panel" aria-label="Участники">
            <header>
              <h2>Участники</h2>
              <span className="cv-count">{count}</span>
              <button className="cv-icon" title="Закрыть" onClick={() => setPanel(false)}>
                <X size={20} />
              </button>
            </header>
            <ul className="cv-people">
              {tiles.map((t) => (
                <li key={t.id}>
                  <Avatar uid={t.uid} name={t.name} size={40} speaking={t.speaking} />
                  <span className="grow">
                    <b>{t.mine ? `${t.name} (вы)` : t.name}</b>
                    <small
                      className={t.state === 'failed' ? 'bad' : t.speaking ? 'talk' : undefined}
                    >
                      {t.state === 'failed'
                        ? 'Нет связи'
                        : t.state === 'connecting'
                          ? 'Соединение…'
                          : t.speaking
                            ? 'Говорит'
                            : t.kind === 'screen'
                              ? 'Показывает экран'
                              : t.kind === 'camera'
                                ? 'С камерой'
                                : 'На связи'}
                    </small>
                  </span>
                  {t.muted && <MicOff size={18} aria-label="Микрофон выключен" />}
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>
    </>
  );
}
