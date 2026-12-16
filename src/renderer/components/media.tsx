/** Файлы, голосовые и кружки: содержимое лежит в files/{id}, в сообщении только метка. */
import { useEffect, useState } from 'react';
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
  await set(node, { data });
  return `[[file:${node.key}:${kind}:${name.replace(/[\][:]/g, '_').slice(0, 60)}]]`;
}

function Attachment({ id, kind, name }: { id: string; kind: Kind; name: string }): JSX.Element {
  const [src, setSrc] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    get(ref(rtdb, `files/${id}/data`)).then(
      (s) => (s.exists() ? setSrc(String(s.val())) : setError(true)),
      () => setError(true),
    );
  }, [id]);
  if (!src) return <span>{error ? 'Файл недоступен' : 'Загрузка…'}</span>;
  if (kind === 'voice') return <audio className="att-audio" controls src={src} />;
  if (kind === 'circle') return <video className="att-circle" controls playsInline src={src} />;
  if (kind === 'media' && src.startsWith('data:image/'))
    return <img className="att-media" src={src} alt={name} />;
  if (kind === 'media') return <video className="att-media" controls playsInline src={src} />;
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
