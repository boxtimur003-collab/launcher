import { withTimeout } from '../social/connection';
/** Files/voice/circles retain the existing marker; new enabled uploads use authenticated VPS storage. */
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileText, Pause, Play, X } from 'lucide-react';
import { get, push, ref, set } from 'firebase/database';
import { auth, db, rtdb } from '../social/firebase';
import { doc, getDocFromServer } from 'firebase/firestore';
import { createChatStorage, enabledConfig, isVpsId, VPS_CLIENT_PILOT, type ChatScope } from '../../../web/assets/chat-storage.mjs';
export type { ChatScope };
const storage = createChatStorage(() => auth.currentUser);
import { attachmentPreviewSize,isAttachmentSticker,parseAttachmentMarker,type AttachmentKind } from '../../shared/chatAttachment';

export type Kind=AttachmentKind;
const LABEL = { voice: 'Голосовое сообщение', circle: 'Видеосообщение', media: 'Фото или видео', file: 'Файл' };

export function previewText(text: string): string {
  const m=parseAttachmentMarker(text);
  return m?LABEL[m.kind]:text;
}

/** Загружает файл и возвращает метку для сообщения. */
export async function upload(blob: Blob, kind: Kind, name: string, scope?: ChatScope): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Войдите в аккаунт.');
  const enabled = VPS_CLIENT_PILOT && enabledConfig(await withTimeout(getDocFromServer(doc(db, 'config', 'chatMedia'))));
  if (auth.currentUser?.uid !== uid) throw new Error('Аккаунт изменился.');
  if (enabled) {
    if (!scope) throw new Error('Не указан чат.');
    return storage.upload(blob, kind, name, scope);
  }
  if (blob.size > 3 * 1024 * 1024) throw new Error('Файл больше 3 МБ.');
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Не удалось прочитать файл.'));
    r.readAsDataURL(blob);
  });
  if (auth.currentUser?.uid !== uid) throw new Error('Аккаунт изменился.');
  const node = push(ref(rtdb, 'files'));
  await withTimeout(set(node, { data }), 30000);
  if (auth.currentUser?.uid !== uid) throw new Error('Аккаунт изменился.');
  return `[[file:${node.key}:${kind}:${name.replace(/[\][:]/g, '_').slice(0, 60)}]]`;
}


/* ---------- кэш на устройстве: память + IndexedDB (браузер, APK, .exe) ---------- */
const mem = new Map<string, Promise<string>>();
let idb: Promise<IDBDatabase | null> | null = null;
function openDb(): Promise<IDBDatabase | null> {
  idb ??= new Promise((resolve) => {
    try {
      const r = indexedDB.open('timor-media', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idb;
}
async function idbGet(id: string): Promise<string | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const q = db.transaction('files').objectStore('files').get(id);
    q.onsuccess = () => resolve(typeof q.result === 'string' ? q.result : null);
    q.onerror = () => resolve(null);
  });
}
async function idbPut(id: string, data: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    db.transaction('files', 'readwrite').objectStore('files').put(data, id);
  } catch {
    /* кэш необязателен */
  }
}
/** В типе вида codecs=vp8,opus запятая ломает data-ссылку: оставляем только тип. */
const clean = (s: string): string => s.replace(/^data:([^;,]*)[^]*?;base64,/, 'data:$1;base64,');
function load(id: string): Promise<string> {
  let p = mem.get(id);
  if (!p) {
    p = idbGet(id).then(async (hit) => {
      if (hit?.startsWith('data:')) return clean(hit);
      const s = await get(ref(rtdb, `files/${id}/data`));
      if (!s.exists()) throw new Error('нет файла');
      const data = String(s.val());
      // файл присылает другой человек: ссылку вида javascript: или http: не открываем
      if (!data.startsWith('data:')) throw new Error('недопустимый файл');
      void idbPut(id, data);
      return clean(data);
    });
    p.catch(() => mem.delete(id));
    mem.set(id, p);
  }
  return p;
}

export const autoMedia = (): boolean => localStorage.getItem('timor.autoMedia') !== '0';
/** Стирает файлы и сообщения, сохранённые на устройстве. */
export async function clearChatCache(): Promise<void> {
  mem.clear();
  const db = await openDb();
  if (db) db.transaction('files', 'readwrite').objectStore('files').clear();
  Object.keys(localStorage)
    .filter((k) => k.startsWith('timor.msgs.'))
    .forEach((k) => localStorage.removeItem(k));
}

const fmt = (t: number): string =>
  Number.isFinite(t) && t > 0 ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '0:00';
const sizeOf = (src: string): string => {
  const b = Math.round(((src.length - src.indexOf(',') - 1) * 3) / 4);
  return b > 1048576 ? `${(b / 1048576).toFixed(1)} МБ` : `${Math.max(1, Math.round(b / 1024))} КБ`;
};

/** MediaRecorder пишет webm без длительности: заставляем браузер её досчитать. */
function fixDuration(el: HTMLMediaElement, set: (d: number) => void): void {
  const done = (): void => set(el.duration);
  if (Number.isFinite(el.duration)) return done();
  el.addEventListener(
    'durationchange',
    () => {
      if (!Number.isFinite(el.duration)) return;
      el.currentTime = 0;
      done();
    },
    { once: true },
  );
  el.currentTime = 1e101;
}

let playing: HTMLMediaElement | null = null;
function only(el: HTMLMediaElement): void {
  if (playing && playing !== el) playing.pause();
  playing = el;
}

/** Голосовое как в Телеграме: кнопка, волна, длительность, скорость 1× / 1.5× / 2×. */
function Voice({ id, src }: { id: string; src: string }): JSX.Element {
  const a = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [rate, setRate] = useState(1);
  const bars = useMemo(() => {
    let h = 0;
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return Array.from({ length: 34 }, () => {
      h = (h * 1664525 + 1013904223) >>> 0;
      return 20 + (h % 80);
    });
  }, [id]);
  const pct = dur ? t / dur : 0;
  const seek = (e: MouseEvent<HTMLDivElement>): void => {
    const el = a.current;
    if (!el || !dur) return;
    const r = e.currentTarget.getBoundingClientRect();
    el.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * dur;
  };
  return (
    <div className="att-voice">
      <audio
        ref={a}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => fixDuration(e.currentTarget, setDur)}
        onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
        onPlay={(e) => {
          only(e.currentTarget);
          setOn(true);
        }}
        onPause={() => setOn(false)}
        onEnded={() => {
          setOn(false);
          setT(0);
        }}
      />
      <button
        className="att-play"
        aria-label={on ? 'Пауза' : 'Воспроизвести'}
        onClick={() => (on ? a.current?.pause() : void a.current?.play())}
      >
        {on ? <Pause size={18} /> : <Play size={18} />}
      </button>
      <div className="att-wave-col">
        <div className="att-wave" onClick={seek}>
          {bars.map((h, i) => (
            <i key={i} className={i / bars.length < pct ? 'on' : ''} style={{ height: `${h}%` }} />
          ))}
        </div>
        <small>{fmt(on || t ? t : dur)}</small>
      </div>
      <button
        className="att-rate"
        title="Скорость"
        onClick={() => {
          const n = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
          setRate(n);
          if (a.current) a.current.playbackRate = n;
        }}
      >
        {rate}×
      </button>
    </div>
  );
}

/** Кружок: нажатие запускает со звуком, кольцо показывает прогресс. */
function Circle({ src }: { src: string }): JSX.Element {
  const v = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const C = 2 * Math.PI * 48;
  return (
    <button type="button" aria-label={on ? 'Пауза' : 'Воспроизвести видеосообщение'}
      className={`att-circle-box${on ? ' playing' : ''}`}
      onClick={() => {
        const el = v.current;
        if (!el) return;
        if (el.paused) void el.play().catch(() => undefined);
        else el.pause();
      }}
    >
      <video
        ref={v}
        className="att-circle"
        playsInline
        preload="metadata"
        src={src}
        onLoadedMetadata={(e) => fixDuration(e.currentTarget, setDur)}
        onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
        onPlay={(e) => {
          only(e.currentTarget);
          setOn(true);
        }}
        onPause={() => setOn(false)}
        onEnded={() => {
          setOn(false);
          setT(0);
        }}
      />
      <svg viewBox="0 0 100 100" className="att-ring">
        <circle
          cx="50"
          cy="50"
          r="48"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - (dur ? t / dur : 0))}
        />
      </svg>
      {!on && (
        <span className="att-circle-play">
          <Play size={26} />
        </span>
      )}
      <small className="att-circle-time">{fmt(on || t ? t : dur)}</small>
    </button>
  );
}

/** Фото открывается во весь экран, закрыть — клик или Esc. */
function Lightbox({ src, name, onClose }: { src: string; name: string; onClose: () => void }): JSX.Element {
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  return createPortal(
    <div className="lightbox" onClick={onClose}>
      <img src={src} alt={name} onClick={(e) => e.stopPropagation()} />
      <a className="lightbox-save" href={src} download={name} aria-label="Скачать фото" title="Скачать фото" onClick={(e) => e.stopPropagation()}>
        <Download size={18} />
      </a>
      <button className="lightbox-x" aria-label="Закрыть" onClick={onClose}>
        <X size={22} />
      </button>
    </div>,
    document.body,
  );
}

function Skeleton({ kind, error }: { kind: Kind; error: boolean }): JSX.Element {
  return (
    <span className={`att-skel ${kind}${error ? ' bad' : ''}`}>
      {error ? 'Файл недоступен' : <i />}
    </span>
  );
}

function Attachment({ id, kind, name }: { id: string; kind: Kind; name: string }): JSX.Element {
  const [src, setSrc] = useState('');
  const [meta, setMeta] = useState<{ mime: string; size: number } | null>(null);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState(false);
  const [big, setBig] = useState(false);
  const [shown, setShown] = useState(false);
  const sticker=isAttachmentSticker({id,kind,name});
  const [preview,setPreview]=useState(()=>attachmentPreviewSize(0,0,sticker));
  const [manual, setManual] = useState(false);
  const mediaError=()=>{setError(true);setSrc('');};
  const holder = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let alive = true;
    let url = '';
    const controller = new AbortController();
    setSrc(''); setError(false); setMeta(null); setManual(false); setShown(false); setBig(false);
    const start = () => {
      if (isVpsId(id)) {
        void storage.download(id, kind, controller.signal).then(result => {
          if (!alive) return;
          url = URL.createObjectURL(result.blob);
          setMeta({mime: result.mime, size: result.size});
          setSrc(url);
        }, () => { if (alive) setError(true); });
      } else {
        void load(id).then(value => { if (alive) setSrc(value); }, () => { if (alive) setError(true); });
      }
    };
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      seen.disconnect();
      if (!retry && !autoMedia() && kind !== 'voice') return setManual(true);
      start();
    }, {rootMargin:'400px'});
    if (holder.current) seen.observe(holder.current);
    return () => { alive = false; controller.abort(); seen.disconnect(); if (url) URL.revokeObjectURL(url); };
  }, [id, kind, retry]);
  if (!src)
    return (
      <span ref={holder}>
        {manual || error ? (
          <button
            className={`att-skel ${kind} manual`}
            onClick={() => {
              setManual(false);
              setRetry(n => n + 1);
            }}
          >
            <Download size={18} /> {error ? 'Повторить загрузку' : 'Загрузить'}
          </button>
        ) : (
          <Skeleton kind={kind} error={error} />
        )}
      </span>
    );
  if (kind === 'voice') return <Voice id={id} src={src} />;
  if (kind === 'circle') return <Circle src={src} />;
  if (kind === 'media' && (meta?.mime.startsWith('image/') || src.startsWith('data:image/')))
    return (
      <>
        <img
          className={`att-media${shown ? ' ready' : ''}`}
          src={src}
          alt={name}
          draggable={false}
          style={{width:preview.width}}
          onLoad={e=>{setPreview(attachmentPreviewSize(e.currentTarget.naturalWidth,e.currentTarget.naturalHeight,sticker));setShown(true);}}
          onError={mediaError}
          onClick={() => setBig(true)}
        />
        {big && <Lightbox src={src} name={name} onClose={() => setBig(false)} />}
      </>
    );
  if(kind==='media')return (
    <span className="att-video-box" style={{width:Math.max(44,preview.width)}}>
      <video className="att-media ready" style={{width:preview.width}} controls playsInline preload="metadata" src={src} onError={mediaError}
        onLoadedMetadata={e=>setPreview(attachmentPreviewSize(e.currentTarget.videoWidth,e.currentTarget.videoHeight))}/>
      <a className="att-video-save" href={src} download={name} aria-label="Скачать видео" title="Скачать видео" onClick={e=>e.stopPropagation()}><Download size={15}/></a>
    </span>
  );
  return (
    <a className="att-file" href={src} download={name} aria-label={`Скачать файл ${name}`}>
      <span className="att-file-ico">
        <FileText size={22} />
      </span>
      <span className="att-file-txt">
        <b title={name}>{name}</b>
        <small>{meta ? (meta.size > 1048576 ? `${(meta.size / 1048576).toFixed(1)} МБ` : `${Math.max(1, Math.round(meta.size / 1024))} КБ`) : sizeOf(src)}</small>
      </span>
      <Download size={18} />
    </a>
  );
}

export function MsgBody({ text }: { text: string }): JSX.Element {
  const m=parseAttachmentMarker(text);
  return m?<Attachment key={m.id+':'+m.kind} id={m.id} kind={m.kind} name={m.name}/>:<>{text}</>;
}
