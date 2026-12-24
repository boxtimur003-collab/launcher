import {parseInvite} from '../../../web/assets/invites.js';
import {Cinema} from './Cinema';
import { Fragment, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Copy, Mic, Paperclip, Pencil, Reply, Send, Smile, Square, Trash2, X } from 'lucide-react';
import { MAX_MESSAGE } from '../social/model';
import { nameColor } from '../social/avatars';
import { flipOn } from '../social/audioDevices';
import { Avatar } from './Avatar';
import { MsgBody, upload, type Kind } from './media';
import { BuildCard } from './BuildCard';
import type { BuildManifest } from '../../shared/buildManifest';

export const time = (ms: number): string =>
  new Date(ms).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

export function dayLabel(ms: number): string {
  const d = new Date(ms);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Сегодня';
  if (d.toDateString() === yesterday.toDateString()) return 'Вчера';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}


export const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🔥'];
const URL_RE = /(https?:\/\/[^\s<>]+)/g;
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f|\s){1,3}$/u;

/** Ссылки в тексте кликабельны (только http и https). */
function Linkified({ text }: { text: string }): JSX.Element {
  const [accepted,setAccepted]=useState<ReturnType<typeof parseInvite>>(null);
  const invite=parseInvite(text);
  if(invite)return <><button type="button" onClick={e=>{e.stopPropagation();setAccepted(invite)}}>🎬 Войти в кинозал</button>
    {accepted&&createPortal(<Cinema invite={accepted} onClose={()=>setAccepted(null)}/>,document.body)}</>;
  return (
    <>
      {text.split(URL_RE).map((part, i) =>
        i % 2 ? (
          <a key={i} href={part} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()}>
            {part}
          </a>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

export interface MsgAction {
  label: string;
  icon: JSX.Element;
  danger?: boolean;
  run: () => void;
}

/** Меню сообщения как в Телеграме: быстрые реакции сверху, ниже действия. Правый клик или долгое нажатие. */
function MsgMenu(props: {
  x: number;
  y: number;
  mine?: string;
  onReact?: (e: string) => void;
  actions: MsgAction[];
  onClose: () => void;
}): JSX.Element {
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      props.onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [props]);
  const left = Math.max(8, Math.min(props.x, window.innerWidth - 230));
  const top = Math.max(8, Math.min(props.y, window.innerHeight - 60 - props.actions.length * 44 - 56));
  return createPortal(
    <div className="msg-menu-back" onClick={props.onClose} onContextMenu={(e) => (e.preventDefault(), props.onClose())}>
      <div className="msg-menu" style={{ left, top }} onClick={(e) => e.stopPropagation()}>
        {props.onReact && (
          <div className="msg-react-row">
            {QUICK.map((e) => (
              <button
                key={e}
                className={props.mine === e ? 'on' : ''}
                onClick={() => (props.onReact?.(e), props.onClose())}
              >
                {e}
              </button>
            ))}
          </div>
        )}
        {props.actions.map((a) => (
          <button
            key={a.label}
            className={`msg-menu-item${a.danger ? ' danger' : ''}`}
            onClick={() => (a.run(), props.onClose())}
          >
            {a.icon} {a.label}
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}

/** Сообщение: у чужих слева аватар и цветной ник (только у первого в серии), свои справа акцентным цветом. */
export function MessageRow(props: {
  mine: boolean;
  uid: string;
  name: string;
  text: string;
  at: number;
  pending?: boolean;
  build?: BuildManifest;
  onOpenBuild?: (build: BuildManifest) => void;
  /** Показать аватар и ник (первое сообщение серии). */
  head: boolean;
  day?: string;
  onDelete?: () => void;
  /** Только в личных чатах. */
  id?: string;
  me?: string;
  reply?: { id: string; name: string; text: string };
  edited?: boolean;
  reactions?: Record<string, string>;
  onReply?: () => void;
  onEdit?: () => void;
  onReact?: (emoji: string) => void;
  onJump?: (id: string) => void;
  /** Только в личных чатах: собеседник прочитал до этого времени. */
  peerRead?: number;
}): JSX.Element {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const press = useRef(0);
  const plain = !props.build && !/^\[\[file:/.test(props.text);
  const actions: MsgAction[] = [];
  if (props.onReply) actions.push({ label: 'Ответить', icon: <Reply size={16} />, run: props.onReply });
  if (plain)
    actions.push({
      label: 'Копировать',
      icon: <Copy size={16} />,
      run: () => void navigator.clipboard?.writeText(props.text).catch(() => undefined),
    });
  if (props.onEdit && plain) actions.push({ label: 'Изменить', icon: <Pencil size={16} />, run: props.onEdit });
  if (props.onDelete) actions.push({ label: 'Удалить', icon: <Trash2 size={16} />, danger: true, run: props.onDelete });
  const open = (x: number, y: number): void => {
    if (!props.pending && actions.length) setMenu({ x, y });
  };
  const counts = new Map<string, number>();
  for (const e of Object.values(props.reactions ?? {})) counts.set(e, (counts.get(e) ?? 0) + 1);
  const bigEmoji = plain && EMOJI_ONLY.test(props.text);
  return (
    <div className="chat-row">
      {props.day && <div className="chat-day">{props.day}</div>}
      <div id={props.id ? `m-${props.id}` : undefined} className={`msg${props.mine ? ' mine' : ''}`}>
        {!props.mine && (
          <span className="msg-av">
            {props.head && <Avatar uid={props.uid} name={props.name} size={36} />}
          </span>
        )}
        <div className="msg-col">
          {!props.mine && props.head && (
            <small className="msg-author" style={{ color: nameColor(props.uid) }}>
              {props.name}
            </small>
          )}
          <div
            className={`bubble${props.mine ? ' mine' : ''}${props.pending ? ' pending' : ''}${bigEmoji ? ' big-emoji' : ''}`}
            data-mid={props.id}
            onContextMenu={(e) => {
              e.preventDefault();
              open(e.clientX, e.clientY);
            }}
            onDoubleClick={() => props.onReact?.('👍')}
            onTouchStart={(e) => {
              const t = e.touches[0]!;
              press.current = window.setTimeout(() => open(t.clientX, t.clientY), 450);
            }}
            onTouchMove={() => window.clearTimeout(press.current)}
            onTouchEnd={() => window.clearTimeout(press.current)}
          >
            {props.reply && (
              <button className="bubble-quote" onClick={() => props.onJump?.(props.reply!.id)}>
                <b>{props.reply.name}</b>
                <span>{props.reply.text}</span>
              </button>
            )}
            {props.build ? <BuildCard build={props.build} onOpen={props.onOpenBuild} /> :
              <span className="bubble-text">{plain ? <Linkified text={props.text} /> : <MsgBody text={props.text} />}</span>}
            <small className="bubble-meta">
              {props.edited && <em>изм.</em>}
              {props.at ? time(props.at) : ''}
              {props.mine && props.peerRead !== undefined && !props.pending && (
                <span className={`ticks${props.at <= props.peerRead ? ' read' : ''}`}>{props.at <= props.peerRead ? '✓✓' : '✓'}</span>
              )}
              {!props.pending && props.onDelete && (
                <button className="bubble-del" title="Удалить сообщение" onClick={props.onDelete}>
                  <Trash2 size={12} />
                </button>
              )}
            </small>
          </div>
          {counts.size > 0 && (
            <div className="msg-reactions">
              {[...counts].map(([e, n]) => (
                <button
                  key={e}
                  className={props.me && props.reactions?.[props.me] === e ? 'mine' : ''}
                  onClick={() => props.onReact?.(e)}
                >
                  {e} {n > 1 && <small>{n}</small>}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {menu && (
        <MsgMenu
          x={menu.x}
          y={menu.y}
          mine={props.me ? props.reactions?.[props.me] : undefined}
          onReact={props.onReact}
          actions={actions}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}

/** Полный набор эмодзи с поиском и категориями (emoji-mart), данные лежат внутри лаунчера. */
function EmojiPicker(props: { onPick: (e: string) => void; onClose: () => void }): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef(props);
  cb.current = props;
  useEffect(() => {
    let dead = false;
    let node: HTMLElement | null = null;
    void Promise.all([
      import('emoji-mart'),
      import('@emoji-mart/data'),
      import('@emoji-mart/data/i18n/ru.json'),
    ]).then(([mart, data, ru]) => {
      if (dead || !box.current) return;
      node = new mart.Picker({
        data: data.default,
        i18n: ru.default,
        set: 'native',
        previewPosition: 'none',
        onEmojiSelect: (e: { native: string }) => cb.current.onPick(e.native),
      }) as unknown as HTMLElement;
      box.current.appendChild(node);
    });
    const key = (e: globalThis.KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      cb.current.onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => {
      dead = true;
      node?.remove();
      window.removeEventListener('keydown', key, true);
    };
  }, []);
  return <div className="emoji-pop" ref={box} />;
}

/** Поле ввода: вложения, смайлики, кружок, голосовое. Поле очищается сразу, не дожидаясь сервера. */
export function ChatInput(props: {
  placeholder: string;
  autoFocus?: boolean;
  onSend: (text: string) => Promise<void>;
  /** Черновик хранится на устройстве отдельно для каждого чата. */
  draftKey?: string;
  /** Плашка над полем: ответ или правка. */
  banner?: { kind: 'reply' | 'edit'; title: string; text: string };
  onCancelBanner?: () => void;
  /** Вызывается при наборе текста (для «печатает…»). */
  onTyping?: (on: boolean) => void;
  /** Текст, который нужно подставить в поле (правка сообщения). */
  prefill?: { text: string; n: number };
}): JSX.Element {
  const dk = props.draftKey ? `timor.draft.${props.draftKey}` : '';
  const [text, setText] = useState(() => (dk ? (localStorage.getItem(dk) ?? '') : ''));
  useEffect(() => {
    if (!dk) return;
    if (text) localStorage.setItem(dk, text);
    else localStorage.removeItem(dk);
  }, [dk, text]);
  useEffect(() => {
    if (props.prefill) setText(props.prefill.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.prefill?.n]);
  const [emoji, setEmoji] = useState(false);
  const [menu, setMenu] = useState(false);
  const [note, setNote] = useState('');
  const [rec, setRec] = useState<{ r: MediaRecorder; kind: Kind } | null>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const media = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  // ушли из чата во время записи: выключаем микрофон и камеру, ничего не отправляя
  useEffect(
    () => () => {
      if (!rec) return;
      rec.r.stream.getTracks().forEach((t) => t.stop());
    },
    [rec],
  );
  useEffect(() => {
    if (preview.current && rec) preview.current.srcObject = rec.r.stream;
  }, [rec]);

  const submit = (): void => {
    const value = text;
    if (!value.trim()) return;
    setText('');
    props.onTyping?.(false);
    props.onSend(value).catch(() => setText((t) => t || value));
  };

  const sendFile = (blob: Blob, kind: Kind, name: string): void => {
    setNote('Отправляю…');
    upload(blob, kind, name)
      .then(props.onSend)
      .then(
        () => setNote(''),
        (e: Error) =>
          setNote(
            /permission.denied/i.test(e.message)
              ? 'База отклонила файл: не загружены правила Firebase.'
              : e.message,
          ),
      );
  };

  const record = async (kind: 'voice' | 'circle'): Promise<MediaRecorder | undefined> => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: kind === 'circle' ? { width: 320, height: 320, facingMode: 'user' } : false,
      });
      const r = new MediaRecorder(stream, { videoBitsPerSecond: 300_000, audioBitsPerSecond: 32_000 });
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        // дорожки уже остановлены только при уходе из чата: такую запись не отправляем
        const live = stream.getTracks().some((t) => t.readyState === 'live');
        stream.getTracks().forEach((t) => t.stop());
        setRec(null);
        if (live) sendFile(new Blob(chunks, { type: r.mimeType }), kind, kind);
      };
      r.start();
      window.setTimeout(() => r.state === 'recording' && r.stop(), 60_000);
      setRec({ r, kind });
      return r;
    } catch {
      setNote('Нет доступа к микрофону или камере.');
    }
  };

  /** Держите кнопку и отпустите для отправки, смахните влево для отмены. Короткое нажатие — запись без удержания. */
  const hold = (kind: 'voice' | 'circle') => (e: { clientX: number }) => {
    const x = e.clientX;
    const from = Date.now();
    const started = record(kind);
    const finish = (cancel: boolean): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      if (!cancel && Date.now() - from < 400) return;
      void started.then((r) => {
        if (!r) return;
        if (cancel) r.stream.getTracks().forEach((t) => t.stop());
        if (r.state === 'recording') r.stop();
        if (cancel) setRec(null);
      });
    };
    const onMove = (m: PointerEvent): void => {
      if (x - m.clientX > 80) finish(true);
    };
    const onUp = (): void => finish(false);
    const onCancel = (): void => finish(true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  const pick = (kind: Kind) => (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) sendFile(f, kind, f.name);
    e.target.value = '';
    setMenu(false);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div
      className="composer"
      onPaste={(e) => {
        const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/'));
        if (f) {
          e.preventDefault();
          sendFile(f, 'media', f.name || 'image.png');
        }
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        const f = e.dataTransfer.files[0];
        if (!f) return;
        e.preventDefault();
        sendFile(f, f.type.startsWith('image/') || f.type.startsWith('video/') ? 'media' : 'file', f.name);
      }}
    >
      {props.banner && (
        <div className="composer-banner">
          {props.banner.kind === 'edit' ? <Pencil size={16} /> : <Reply size={16} />}
          <div>
            <b>{props.banner.title}</b>
            <span>{props.banner.text}</span>
          </div>
          <button aria-label="Отмена" onClick={props.onCancelBanner}>
            <X size={16} />
          </button>
        </div>
      )}
      {emoji && (
        <EmojiPicker
          onPick={(em) => setText((t) => (t + em).slice(0, MAX_MESSAGE))}
          onClose={() => setEmoji(false)}
        />
      )}
      {rec?.kind === 'circle' && <video ref={preview} className="att-circle" style={{transform:flipOn()?'scaleX(-1)':undefined}} autoPlay muted playsInline />}
      {menu && (
        <div className="att-menu">
          <button onClick={() => media.current?.click()}>Фото или видео</button>
          <button onClick={() => file.current?.click()}>Файл</button>
        </div>
      )}
      <input ref={media} type="file" accept="image/*,video/*" hidden onChange={pick('media')} />
      <input ref={file} type="file" hidden onChange={pick('file')} />
      {(note || rec) && <small>{rec ? 'Идёт запись: отпустите или нажмите квадрат для отправки, смахните влево для отмены' : note}</small>}
      <div className="composer-bar">
        <button title="Прикрепить" onClick={() => setMenu(!menu)}>
          <Paperclip size={20} />
        </button>
        <textarea
          ref={area}
          rows={1}
          placeholder={props.placeholder}
          maxLength={MAX_MESSAGE}
          value={text}
          autoFocus={props.autoFocus}
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value) props.onTyping?.(true);
          }}
          onKeyDown={onKey}
        />
        <button title="Смайлики" onClick={() => setEmoji(!emoji)}>
          <Smile size={20} />
        </button>
        {rec ? (
          <button title="Отправить запись" onClick={() => rec.r.stop()}>
            <Square size={20} />
          </button>
        ) : text.trim() ? (
          <button title="Отправить" onClick={submit}>
            <Send size={20} />
          </button>
        ) : (
          <>
            <button title="Кружок" style={{ touchAction: 'none' }}
              onPointerDown={hold('circle')}
              onContextMenu={(e) => e.preventDefault()}
              onClick={(e) => e.detail === 0 && void record('circle')}>
              <Camera size={20} />
            </button>
            <button title="Голосовое" style={{ touchAction: 'none' }}
              onPointerDown={hold('voice')}
              onContextMenu={(e) => e.preventDefault()}
              onClick={(e) => e.detail === 0 && void record('voice')}>
              <Mic size={20} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
