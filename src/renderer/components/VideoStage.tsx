/** Окна с камерами и экранами участников звонка, а также выбор, что показывать. */
import { useEffect, useRef, useState } from 'react';
import { useVoice } from '../social/VoiceProvider';
import { Modal } from './ui';
import { flipOn } from '../social/audioDevices';
import type { ScreenSource } from '../../shared/types';

function Tile(props: { stream: MediaStream; label: string; camera: boolean }): JSX.Element {
  const el = useRef<HTMLVideoElement>(null);
  const [full, setFull] = useState(false);
  const [flip, setFlip] = useState(() => props.camera && flipOn());
  useEffect(() => {
    if (el.current) el.current.srcObject = props.stream;
  }, [props.stream]);
  return (
    <figure className={`video-tile${full ? ' full' : ''}${flip ? ' flip' : ''}`}>
      <div className="video-tools">
        <button onClick={() => setFlip(!flip)}>Отразить</button>
        <button
          onClick={(e) => {
            // в WebView на телефоне системного полного экрана нет, растягиваем сами
            if (/Android/.test(navigator.userAgent)) return setFull(!full);
            void (document.fullscreenElement
              ? document.exitFullscreen()
              : e.currentTarget.closest('figure')?.requestFullscreen());
          }}
        >
          На весь экран
        </button>
      </div>
      <video ref={el} autoPlay playsInline muted />
      <figcaption>{props.label}</figcaption>
    </figure>
  );
}

export function VideoStage(): JSX.Element | null {
  const V = useVoice();
  const s = V.state;
  if (!V.room || !s) return null;
  const tiles = [
    ...(s.video && s.stream ? [{ id: 'me', stream: s.stream, label: 'Вы', camera: s.video === 'camera' }] : []),
    ...s.peers.flatMap((p) =>
      p.video && p.stream ? [{ id: p.uid, stream: p.stream, label: p.name, camera: p.video === 'camera' }] : [],
    ),
  ];
  if (tiles.length === 0) return null;
  return (
    <div className="video-stage">
      {tiles.map((t) => (
        <Tile key={`${t.id}-${t.camera}`} camera={t.camera} stream={t.stream} label={t.label} />
      ))}
    </div>
  );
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
