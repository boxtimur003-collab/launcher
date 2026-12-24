/** Окна с камерами и экранами участников звонка, а также выбор, что показывать. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { attachCallLayout } from '../../../web/assets/call-layout.mjs';
import '../../../web/assets/call-layout.css';
import { useVoice } from '../social/VoiceProvider';
import { Maximize2, MicOff, FlipHorizontal2, Grip, MoveDiagonal, RotateCcw, Scan } from 'lucide-react';
import { Modal } from './ui';
import { Avatar } from './Avatar';
import { flipOn } from '../social/audioDevices';
import type { ScreenSource } from '../../shared/types';

export function CallLayout({children,sessionKey}:{children:ReactNode;sessionKey:string}):JSX.Element {
  const root=useRef<HTMLDivElement>(null);
  useEffect(()=>root.current?attachCallLayout(root.current):undefined,[sessionKey]);
  return <div className="call-layout" ref={root}>
    <div className="call-layout-header"><span>Камеры и экран</span><button type="button" data-call-reset title="Сбросить расположение" aria-label="Сбросить расположение"><RotateCcw size={15}/> Сбросить</button></div>
    <div className="call-layout-stage" data-call-stage>{children}</div>
  </div>;
}
function LayoutHandles({label}:{label:string}):JSX.Element {
  return <><button type="button" data-call-move className="call-layout-handle call-layout-move" title="Переместить (перетащите или используйте стрелки)" aria-label={`Переместить: ${label}`}><Grip size={20}/></button><button type="button" data-call-resize className="call-layout-handle call-layout-resize" title="Размер (перетащите или используйте стрелки)" aria-label={`Изменить размер: ${label}`}><MoveDiagonal size={19}/></button></>;
}

/** Плитка участника в экране звонка: видео, если оно есть, иначе большой аватар. */
export function CallTile(props: {
  uid: string | null | undefined;
  name: string;
  stream?: MediaStream | null;
  kind?: 'camera' | 'screen' | null;
  speaking?: boolean;
  muted?: boolean;
  state?: string;
  mine?: boolean;
  layoutId: string;
}): JSX.Element {
  const el = useRef<HTMLVideoElement>(null);
  const camera = props.kind === 'camera';
  const [crop, setCrop] = useState(false);
  const [flip, setFlip] = useState(() => camera && flipOn());
  const hasVideo = Boolean(props.stream && props.kind);
  useEffect(() => {
    if (el.current) el.current.srcObject = hasVideo ? (props.stream ?? null) : null;
  }, [props.stream, hasVideo]);
  const note =
    props.state === 'connecting' ? 'Соединение…' : props.state === 'failed' ? 'Нет связи' : '';
  return (
    <figure
      data-call-item={props.layoutId} data-call-primary={props.kind==='screen'&&hasVideo?'true':undefined}
      className={`cv-tile${props.speaking ? ' speaking' : ''}${props.kind === 'screen' ? ' screen' : ''}${flip&&camera ? ' flip' : ''}${crop ? ' call-layout-crop' : ''}`}
    >
      {hasVideo ? (
        <video ref={el} autoPlay playsInline muted />
      ) : (
        <Avatar uid={props.uid} name={props.name} size={160} />
      )}
      {note && <span className="cv-state">{note}</span>}
      <LayoutHandles label={props.mine?'Вы':props.name}/>
      {hasVideo && (
        <div className="cv-tools">
          {camera && (
            <button aria-label="Отразить" title="Отразить" onClick={() => setFlip(!flip)}>
              <FlipHorizontal2 size={18} />
            </button>
          )}
          {camera&&<button type="button" aria-label={crop?'Показать полностью':'Заполнить плитку'} title={crop?'Показать полностью':'Заполнить плитку'} aria-pressed={crop} onClick={()=>setCrop(!crop)}><Scan size={18}/></button>}
          <button type="button" data-call-focus aria-label="Увеличить плитку" title="Увеличить плитку" aria-pressed={false}><Maximize2 size={18}/></button>
        </div>
      )}
      <figcaption className="cv-name">
        <span>{props.mine ? 'Вы' : props.name}</span>
        {props.muted && <MicOff size={14} aria-label="Микрофон выключен" />}
      </figcaption>
    </figure>
  );
}

export function VideoStage(): JSX.Element | null {
  const V = useVoice();
  const s = V.state;
  if (!V.room || !s) return null;
  const tiles = [
    ...(s.video && s.stream
      ? [{ id: 'me', stream: s.stream, label: 'Вы', camera: s.video === 'camera' }]
      : []),
    ...s.peers.flatMap((p) =>
      p.video && p.stream
        ? [{ id: p.uid, stream: p.stream, label: p.name, camera: p.video === 'camera' }]
        : [],
    ),
  ];
  if (tiles.length === 0) return null;
  return <CallLayout sessionKey={`${V.room.gid}/${V.room.cid}`}>{tiles.map(t=><CallTile key={t.id} layoutId={t.id} uid={t.id==='me'?null:t.id} name={t.label} mine={t.id==='me'} kind={t.camera?'camera':'screen'} stream={t.stream}/>)}</CallLayout>;
}

export function ScreenPicker(props: {
  onPick: (id: string) => void;
  onClose: () => void;
}): JSX.Element {
  const [list, setList] = useState<ScreenSource[] | null>(null);
  useEffect(() => {
    void window.timor.screen
      .sources()
      .then(setList)
      .catch(() => setList([]));
  }, []);
  return (
    <Modal title="Что показать" onClose={props.onClose}>
      {!list && <p className="muted">Ищу окна…</p>}
      {list?.length === 0 && <p className="muted">Не удалось получить список окон.</p>}
      <div className="screen-list">
        {list?.map((x) => (
          <button key={x.id} className="screen-item" onClick={() => props.onPick(x.id)}>
            <img src={x.thumb} alt="" />
            <span>{x.name}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
