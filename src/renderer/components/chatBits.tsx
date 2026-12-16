import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { Camera, Mic, Paperclip, Send, Smile, Square, Trash2 } from 'lucide-react';
import { MAX_MESSAGE } from '../social/model';
import { nameColor } from '../social/avatars';
import { Avatar } from './Avatar';
import { MsgBody, upload, type Kind } from './media';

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

/** Сообщение: у чужих слева аватар и цветной ник (только у первого в серии), свои справа акцентным цветом. */
export function MessageRow(props: {
  mine: boolean;
  uid: string;
  name: string;
  text: string;
  at: number;
  pending?: boolean;
  /** Показать аватар и ник (первое сообщение серии). */
  head: boolean;
  day?: string;
  onDelete?: () => void;
}): JSX.Element {
  return (
    <div className="chat-row">
      {props.day && <div className="chat-day">{props.day}</div>}
      <div className={`msg${props.mine ? ' mine' : ''}`}>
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
          <div className={`bubble${props.mine ? ' mine' : ''}${props.pending ? ' pending' : ''}`}>
            <span className="bubble-text">
              <MsgBody text={props.text} />
            </span>
            <small className="bubble-meta">
              {props.at ? time(props.at) : ''}
              {!props.pending && props.onDelete && (
                <button className="bubble-del" title="Удалить сообщение" onClick={props.onDelete}>
                  <Trash2 size={12} />
                </button>
              )}
            </small>
          </div>
        </div>
      </div>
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
}): JSX.Element {
  const [text, setText] = useState('');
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
    <div className="composer">
      {emoji && (
        <EmojiPicker
          onPick={(em) => setText((t) => (t + em).slice(0, MAX_MESSAGE))}
          onClose={() => setEmoji(false)}
        />
      )}
      {rec?.kind === 'circle' && <video ref={preview} className="att-circle" autoPlay muted />}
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
          onChange={(e) => setText(e.target.value)}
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
