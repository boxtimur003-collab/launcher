import {parseInvite} from '../../../web/assets/invites.js';
import {Cinema} from './Cinema';
import { Fragment, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Clapperboard, Check, CheckCheck, Clock3, Copy, Forward, Lock, Mic, MoreHorizontal, Paperclip, Pencil, Reply, Send, Smile, Trash2, X } from 'lucide-react';
import { MAX_MESSAGE } from '../social/model';
import { nameColor } from '../social/avatars';
import { flipOn } from '../social/audioDevices';
import { Avatar } from './Avatar';
import { attachmentBubbleClass,isAttachmentSticker,parseAttachmentMarker } from '../../shared/chatAttachment';
import { MsgBody, upload, type Kind, type ChatScope } from './media';
import { BuildCard } from './BuildCard';
import { ChatContextMenu } from './ChatContextMenu';
import { ChatConfirm } from './ChatConfirm';
import { animateChatRemoval } from './chatExit';
import { canForwardText } from '../../shared/contextMenu';
import type { BuildManifest } from '../../shared/buildManifest';
import { MobileMessageMenu, useMobileMessagePress } from '../../mobile/messageMenu';
import type { WorldChatInvite } from '../../shared/invite';
import { isEmojiMessage, recordDrag, RECORD_HOLD_MS, releaseRecording, switchRecordingKind, type RecordingKind } from '../../shared/chatInteraction';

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

/** Ссылки в тексте кликабельны (только http и https). */
function Linkified({ text }: { text: string }): JSX.Element {
  const [accepted,setAccepted]=useState<ReturnType<typeof parseInvite>>(null);
  const invite=parseInvite(text);
  if(invite)return <><button type="button" className="cinema-entry-button" onClick={e=>{e.stopPropagation();setAccepted(invite)}}><Clapperboard size={18} aria-hidden="true" /> Войти в кинозал</button>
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
function MsgMenu(props:{x:number;y:number;anchor:HTMLElement;mine?:string;onReact?:(e:string)=>void;actions:MsgAction[];onClose():void}):JSX.Element{
 return <ChatContextMenu point={{x:props.x,y:props.y,anchor:props.anchor}} label="Сообщение" actions={props.actions}
 reactions={props.onReact?{choices:QUICK,active:props.mine,choose:props.onReact}:undefined} onClose={props.onClose}/>
}
/** Сообщение: у чужих слева аватар и цветной ник (только у первого в серии), свои справа акцентным цветом. */
export function MessageRow(props: {
  mine: boolean;
  uid: string;
  name: string;
  text: string;
  at: number;
  pending?: boolean;
  /** Android uses a touch-aware message menu and compact timestamps. */
  mobile?: boolean;
  removing?: boolean;
  build?: BuildManifest;
  worldInvite?: WorldChatInvite;
  onOpenWorldInvite?: () => void;
  onOpenRequest?: () => void;
  onOpenBuild?: (build: BuildManifest) => void;
  /** Показать аватар и ник (первое сообщение серии). */
  head: boolean;
  day?: string;
  onDelete?: () => void | Promise<void>;
  onForward?: () => void;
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
  const [confirmDelete,setConfirmDelete]=useState(false),[deleteError,setDeleteError]=useState('');
  const deleting=useRef(false),row=useRef<HTMLDivElement>(null),bubble=useRef<HTMLDivElement>(null);
  const remove=()=>{if(!props.onDelete||deleting.current)return;setConfirmDelete(false);setDeleteError('');deleting.current=true;
    void animateChatRemoval(row.current,async()=>{await props.onDelete?.();}).catch(e=>{setDeleteError((e as Error).message||'Не удалось удалить сообщение.');deleting.current=false;});};

  const press = useRef(0);
  const touchOrigin = useRef<{ x: number; y: number } | null>(null);
  const lastLongPress = useRef(0);
  useEffect(() => () => window.clearTimeout(press.current), []);
  const plain = !props.build && !props.worldInvite && !/^\[\[file:/.test(props.text);
  const actions: MsgAction[] = [];
  if (props.onReply) actions.push({ label: 'Ответить', icon: <Reply size={16} />, run: props.onReply });
  if (plain)
    actions.push({
      label: 'Копировать',
      icon: <Copy size={16} />,
      run: () => void navigator.clipboard?.writeText(props.text).catch(() => undefined),
    });
  if(props.onForward&&(props.build||(plain&&canForwardText(props.text))))actions.push({label:'Переслать',icon:<Forward size={16}/>,run:props.onForward});
  if (props.onEdit && plain) actions.push({ label: 'Изменить', icon: <Pencil size={16} />, run: props.onEdit });
  if(props.onDelete)actions.push({label:'Удалить',icon:<Trash2 size={16}/>,danger:true,run:()=>{if(props.mobile)void props.onDelete?.();else if(!deleting.current)setConfirmDelete(true);}});
  const open = (x: number, y: number): void => {
    if (!props.pending && !props.removing && !deleting.current && (actions.length || props.onReact)) setMenu({ x, y });
  };
  const mobilePress = useMobileMessagePress(Boolean(props.mobile && !props.pending && !props.removing && (actions.length || props.onReact)), open);
  const counts = new Map<string, number>();
  for (const e of Object.values(props.reactions ?? {})) counts.set(e, (counts.get(e) ?? 0) + 1);
  const bigEmoji = plain && isEmojiMessage(props.text);
  const attachment=parseAttachmentMarker(props.text);
  const stickerMedia=isAttachmentSticker(attachment);
  const circleMedia=attachment?.kind==='circle';
  const attachmentLayout=attachmentBubbleClass(attachment);
  const textMessage = plain && !bigEmoji && !props.onOpenRequest && !parseInvite(props.text);
  return (
    <div className="chat-row" ref={row}>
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
            className={`bubble${props.mobile ? ' mobile-chat-bubble' : ''}${props.mine ? ' mine' : ''}${props.pending ? ' pending' : ''}${bigEmoji ? ' big-emoji' : ''}${stickerMedia ? ' sticker-media' : ''}${circleMedia ? ' circle-media' : ''}${attachmentLayout}${textMessage ? ' text-message' : ''}`}
            data-mid={props.id}
            ref={bubble}
            aria-haspopup={!props.pending&&(actions.length||props.onReact)?"menu":undefined}
            tabIndex={!props.pending && actions.length ? 0 : undefined}
            onKeyDown={(e) => {
              if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
              e.preventDefault();
              const rect = e.currentTarget.getBoundingClientRect();
              open(rect.left + 12, rect.top + 12);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              if (Date.now() - lastLongPress.current > 750) open(e.clientX, e.clientY);
            }}
            onDoubleClick={() => props.onReact?.('👍')}
            onTouchStart={(e) => {
              if (e.touches.length !== 1 || (e.target as Element).closest("button,input,textarea,video,audio")) return;
              const t = e.touches[0]!;
              const point = { x: t.clientX, y: t.clientY };
              touchOrigin.current = point;
              window.clearTimeout(press.current);
              press.current = window.setTimeout(() => {
                lastLongPress.current = Date.now();
                open(point.x, point.y);
              }, 450);
            }}
            onTouchMove={(e) => {
              const t = e.touches[0], from = touchOrigin.current;
              if (!t || !from || Math.hypot(t.clientX - from.x, t.clientY - from.y) > 10) {
                window.clearTimeout(press.current);
                touchOrigin.current = null;
              }
            }}
            onTouchEnd={(e) => {
              window.clearTimeout(press.current);
              if (touchOrigin.current && Date.now() - lastLongPress.current < 750) {
                e.preventDefault();
                e.stopPropagation();
              }
              touchOrigin.current = null;
            }}
            onTouchCancel={() => { window.clearTimeout(press.current); touchOrigin.current = null; }}
            {...(props.mobile ? mobilePress : {})}
          >
            {props.reply && (
              <button className="bubble-quote" onClick={() => props.onJump?.(props.reply!.id)}>
                <b>{props.reply.name}</b>
                <span>{props.reply.text}</span>
              </button>
            )}
            {props.onOpenRequest ? <button className="btn primary" onClick={props.onOpenRequest}>Предлагает открыть мир · Выбрать друзей</button> : props.worldInvite ? <div className="stack">
              <b>Приглашение в мир</b>
              <span>«{props.worldInvite.world}»</span>
              {!props.mine && <button className="btn primary" disabled={!props.onOpenWorldInvite}
                onClick={props.onOpenWorldInvite}>{props.onOpenWorldInvite?'Присоединиться':'Доступ закрыт / нужен EXE'}</button>}
            </div> : props.build ? <BuildCard build={props.build} onOpen={props.onOpenBuild} /> :
              <span className="bubble-text">{plain ? <Linkified text={props.text} /> : <MsgBody text={props.text} />}</span>}
            <small className="bubble-meta">
              {props.edited && <em>изм.</em>}
              {props.at ? time(props.at) : ''}
              {props.mine && (
                <span className={`receipt${!props.pending && props.peerRead !== undefined && props.at <= props.peerRead ? ' read' : ''}`}
                  role="img" aria-label={props.pending ? 'Отправляется' : props.peerRead !== undefined && props.at <= props.peerRead ? 'Прочитано' : 'Отправлено'}
                  title={props.pending ? 'Отправляется' : props.peerRead !== undefined && props.at <= props.peerRead ? 'Прочитано' : 'Отправлено'}>
                  {props.pending ? <Clock3 size={14} /> : props.peerRead !== undefined && props.at <= props.peerRead ? <CheckCheck size={16} /> : <Check size={16} />}
                </span>
              )}
            </small>
            {!props.mobile&&!props.pending&&(actions.length>0||props.onReact)&&<button type="button" className="bubble-context-trigger" aria-label="Действия с сообщением" onClick={e=>{e.stopPropagation();const r=e.currentTarget.getBoundingClientRect();open(r.left,r.bottom);}}><MoreHorizontal size={15}/></button>}
          </div>
          {deleteError&&<p className="error-text small" role="alert">{deleteError}</p>}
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
      {menu && !props.removing && bubble.current && (props.mobile ? (
        <MobileMessageMenu
          x={menu.x}
          y={menu.y}
          mine={props.me ? props.reactions?.[props.me] : undefined}
          reactions={QUICK}
          onReact={props.onReact}
          actions={actions}
          onClose={() => setMenu(null)}
        />
      ) : (
        <MsgMenu
          x={menu.x}
          y={menu.y}
          anchor={bubble.current}
          mine={props.me ? props.reactions?.[props.me] : undefined}
          onReact={props.onReact}
          actions={actions}
          onClose={() => setMenu(null)}
        />
      ))}
      {!props.mobile&&confirmDelete&&<ChatConfirm title="Удалить сообщение?" description="Сообщение исчезнет из переписки у участников. Это действие нельзя отменить." onCancel={()=>setConfirmDelete(false)} onConfirm={remove}/>}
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
  attachmentScope?: ChatScope;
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
  type Session = { kind: RecordingKind; recorder?: MediaRecorder; stream?: MediaStream; decision?: 'send' | 'cancel'; timeout?: number };
  const [mode, setMode] = useState<RecordingKind>('voice');
  const [rec, setRec] = useState<{ r: MediaRecorder; kind: RecordingKind } | null>(null);
  const [recording, setRecording] = useState(false);
  const [locked, setLocked] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const session = useRef<Session | null>(null);
  const disposeGesture = useRef<() => void>(() => {});
  const mounted = useRef(true);
  const pointerReleasedAt = useRef(0);
  const preview = useRef<HTMLVideoElement>(null);
  const media = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  // Stop a live/pending recording and remove pointer listeners on unmount or chat change.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      disposeGesture.current();
      const current = session.current;
      if (current) {
        current.decision = 'cancel';
        window.clearTimeout(current.timeout);
        if (current.recorder?.state === 'recording') current.recorder.stop();
        current.stream?.getTracks().forEach((track) => track.stop());
        session.current = null;
      }
    };
  }, [dk]);
  useEffect(() => {
    if (!rec) return;
    const began = Date.now();
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - began) / 1000)), 250);
    return () => window.clearInterval(timer);
  }, [rec]);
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
    upload(blob, kind, name, props.attachmentScope)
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

  const finish = (decision: 'send' | 'cancel'): void => {
    const current = session.current;
    if (!current || current.decision) return;
    current.decision = decision;
    window.clearTimeout(current.timeout);
    if (current.recorder?.state === 'recording') current.recorder.stop();
    if (decision === 'cancel') current.stream?.getTracks().forEach((track) => track.stop());
    setRecording(false);
    setLocked(false);
  };

  const record = async (kind: RecordingKind): Promise<void> => {
    if (session.current) return;
    const current: Session = { kind };
    session.current = current;
    setRecording(true);
    setElapsed(0);
    setEmoji(false);
    setMenu(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: kind === 'circle' ? { width: 320, height: 320, facingMode: 'user' } : false,
      });
      current.stream = stream;
      // The gesture may have finished while Android was asking for permission.
      if (session.current !== current || current.decision || !mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        if (session.current === current) session.current = null;
        return;
      }
      const r = new MediaRecorder(stream, { videoBitsPerSecond: 300_000, audioBitsPerSecond: 32_000 });
      current.recorder = r;
      const chunks: Blob[] = [];
      r.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      r.onstop = () => {
        window.clearTimeout(current.timeout);
        stream.getTracks().forEach((track) => track.stop());
        if (session.current !== current) return;
        session.current = null;
        if (!mounted.current) return;
        setRec(null);
        setRecording(false);
        setLocked(false);
        const blob = new Blob(chunks, { type: r.mimeType });
        if (current.decision !== 'cancel' && blob.size) sendFile(blob, kind, kind);
      };
      r.onerror = () => {
        current.decision = 'cancel';
        window.clearTimeout(current.timeout);
        if (r.state === 'recording') r.stop();
        stream.getTracks().forEach((track) => track.stop());
        if (session.current === current) {
          session.current = null;
          setRec(null);
          setRecording(false);
          setLocked(false);
          setNote('Не удалось записать сообщение.');
        }
      };
      r.start();
      current.timeout = window.setTimeout(() => finish('send'), 60_000);
      setRec({ r, kind });
    } catch {
      current.stream?.getTracks().forEach((track) => track.stop());
      if (session.current !== current) return;
      session.current = null;
      setRecording(false);
      setLocked(false);
      if (!current.decision && mounted.current) setNote('Нет доступа к микрофону или камере.');
    }
  };

  // A tap only changes mode. A long hold starts the recorder, up locks and left cancels.
  const hold = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    if (e.button !== 0 || !e.isPrimary || session.current) return;
    e.preventDefault();
    disposeGesture.current();
    const { clientX: x, clientY: y, pointerId } = e;
    let started = false, fixed = false;
    const begin = (): void => {
      started = true;
      void record(mode);
      if (fixed) setLocked(true);
    };
    const timer = window.setTimeout(begin, RECORD_HOLD_MS);
    const cleanup = (): void => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onBlur);
      disposeGesture.current = () => {};
    };
    const onMove = (event: PointerEvent): void => {
      if (event.pointerId !== pointerId || fixed) return;
      const direction = recordDrag(x - event.clientX, y - event.clientY);
      if (direction === 'cancel') {
        cleanup();
        if (started) finish('cancel');
      } else if (direction === 'lock') {
        fixed = true;
        if (started) setLocked(true);
      }
    };
    const onUp = (event: PointerEvent): void => {
      if (event.pointerId !== pointerId) return;
      cleanup();
      pointerReleasedAt.current = Date.now();
      const action = releaseRecording(started, fixed);
      if (action === 'toggle') setMode(switchRecordingKind);
      else if (action === 'send') finish('send');
    };
    const onCancel = (event: PointerEvent): void => {
      if (event.pointerId !== pointerId) return;
      cleanup();
      if (started && !fixed) finish('cancel');
    };
    const onBlur = (): void => { cleanup(); if (started && !fixed) finish('cancel'); };
    disposeGesture.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onBlur);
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
      {note && !recording && <small role="status">{note}</small>}
      {recording && (
        <div className="recording-status" role="status">
          <span className="recording-dot" /> <b>{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}</b>
          <span>{locked ? 'Запись закреплена' : '← Отмена · ↑ Закрепить'}</span>
          {locked && <Lock size={16} />}
        </div>
      )}
      <div className="composer-bar">
        <button className="compose-tool" type="button" aria-label="Смайлики" aria-expanded={emoji} onClick={() => { setMenu(false); setEmoji(!emoji); }}>
          <Smile size={22} />
        </button>
        <textarea
          ref={area}
          rows={1}
          placeholder={props.placeholder}
          maxLength={MAX_MESSAGE}
          value={text}
          autoFocus={props.autoFocus}
          disabled={recording}
          onChange={(e) => {
            setText(e.target.value);
            props.onTyping?.(Boolean(e.target.value));
          }}
          onKeyDown={onKey}
        />
        <button className="compose-tool" type="button" title="Прикрепить" aria-label="Прикрепить файл" aria-expanded={menu} disabled={recording}
          onClick={() => { setEmoji(false); setMenu(!menu); }}>
          <Paperclip size={22} />
        </button>
        {recording ? (
          <button type="button" className="compose-action recording" aria-label="Отправить запись" aria-disabled={!locked || !rec} onClick={() => { if (locked && rec && Date.now() - pointerReleasedAt.current > 200) finish('send'); }}>
            <Send size={20} />
          </button>
        ) : text.trim() ? (
          <button type="button" className="compose-action" title="Отправить" aria-label="Отправить" onClick={submit}>
            <Send size={20} />
          </button>
        ) : (
          <button type="button" className="compose-action" title={mode === 'voice' ? 'Голосовое: удерживайте для записи, нажмите для кружка' : 'Кружок: удерживайте для записи, нажмите для голосового'}
            aria-label={mode === 'voice' ? 'Голосовое сообщение' : 'Видеокружок'}
            style={{ touchAction: 'none' }}
            onPointerDown={hold}
            onContextMenu={(e) => e.preventDefault()}
            onClick={(e) => { if (e.detail === 0 && !session.current) { setLocked(true); void record(mode); } }}>
            {mode === 'voice' ? <Mic size={22} /> : <Camera size={22} />}
          </button>
        )}
        {recording && locked && <button className="compose-tool cancel-recording" type="button" aria-label="Отменить запись" onClick={() => finish('cancel')}><Trash2 size={20} /></button>}
      </div>
    </div>
  );
}
