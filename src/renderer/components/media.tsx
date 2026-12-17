import { withTimeout } from '../social/connection';
/** Файлы, голосовые и кружки: содержимое лежит в files/{id}, в сообщении только метка. */
import { useEffect, useRef, useState } from 'react';
import { get, push, ref, set } from 'firebase/database';
import { rtdb } from '../social/firebase';

export type Kind = 'voice' | 'circle' | 'media' | 'file';
const MARK = /^\[\[file:([\w-]+):(voice|circle|media|file):([^\]]*)\]\]$/;
const LABEL = { voice: 'Голосовое сообщение', circle: 'Видеосообщение', media: 'Фото или видео', file: 'Файл' };

export function previewText(text: string): string {
  const m = MARK.exec(text);
  return m ? LABEL[m[2] as Kind] : text;
}

/** Загружает файл и возвращает метку для сообщения. */
export async function upload(blob: Blob, kind: Kind, name: string): Promise<string> {
  if (blob.size > 3 * 1024 * 1024) throw new Error('Файл больше 3 МБ.');
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Не удалось прочитать файл.'));
    r.readAsDataURL(blob);
  });
  const node = push(ref(rtdb, 'files'));
  await withTimeout(set(node, { data }), 30000);
  return `[[file:${node.key}:${kind}:${name.replace(/[\][:]/g, '_').slice(0, 60)}]]`;
}

const cache = new Map<string, Promise<string>>();
function load(id: string): Promise<string> {
  let p = cache.get(id);
  if (!p) {
    p = get(ref(rtdb, `files/${id}/data`)).then((s) => {
      if (!s.exists()) throw new Error('нет файла');
      const data = String(s.val());
      // файл присылает другой человек: ссылку вида javascript: или http: не открываем
      if (!data.startsWith('data:')) throw new Error('недопустимый файл');
      return data;
    });
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

function Attachment({ id, kind, name }: { id: string; kind: Kind; name: string }): JSX.Element {
  const [src, setSrc] = useState('');
  const [error, setError] = useState(false);
  const holder = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    // грузим только то, что скоро окажется на экране
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        seen.disconnect();
        load(id).then(setSrc, () => setError(true));
      },
      { rootMargin: '300px' },
    );
    if (holder.current) seen.observe(holder.current);
    return () => seen.disconnect();
  }, [id]);
  if (!src) return <span ref={holder}>{error ? 'Файл недоступен' : 'Загрузка…'}</span>;
  if (kind === 'voice') return <audio className="att-audio" controls src={src} />;
  if (kind === 'circle') return <video className="att-circle" controls playsInline preload="metadata" src={src} />;
  if (kind === 'media' && src.startsWith('data:image/'))
    return <img className="att-media" src={src} alt={name} />;
  if (kind === 'media') return <video className="att-media" controls playsInline preload="metadata" src={src} />;
  return (
    <a href={src} download={name}>
      📄 {name}
    </a>
  );
}

export function MsgBody({ text }: { text: string }): JSX.Element {
  const m = MARK.exec(text);
  return m ? <Attachment id={m[1]!} kind={m[2] as Kind} name={m[3]!} /> : <>{text}</>;
}
