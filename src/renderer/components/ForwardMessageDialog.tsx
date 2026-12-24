import { useState } from 'react';
import { Forward } from 'lucide-react';
import { useSocial } from '../social/SocialProvider';
import { useLauncher } from '../store';
import { canForwardText } from '../../shared/contextMenu';
import type { BuildManifest } from '../../shared/buildManifest';
import { Modal } from './ui';
export function ForwardMessageDialog({
  text,
  build,
  sourceId,
  close,
}: {
  text: string;
  build?: BuildManifest;
  sourceId?: string;
  close(): void;
}) {
  const S = useSocial(),
    L = useLauncher(),
    [target, setTarget] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const recipients = S.friends.filter((f) => f.state === 'friend' && f.id !== sourceId);
  const send = async () => {
    const f = recipients.find((f) => f.id === target);
    if (!f || busy) return;
    if (!build && !canForwardText(text)) {
      setError('Это сообщение нельзя переслать.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (build) await S.sendBuild(f, build);
      else await S.send(f, text);
      L.toast('success', `Переслано: ${f.name}`);
      close();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Переслать сообщение"
      onClose={() => {
        if (!busy) close();
      }}
      footer={
        <>
          <button className="btn" disabled={busy} onClick={close}>
            Отмена
          </button>
          <button className="btn primary" disabled={!target || busy} onClick={() => void send()}>
            <Forward size={16} />
            {busy ? 'Отправка…' : 'Переслать'}
          </button>
        </>
      }
    >
      <p className="muted small">
        Будет отправлена только копия выбранного сообщения в личный чат. Остальная переписка
        останется закрытой.
      </p>
      <div className="chat-forward-preview">
        {build ? 'Сборка «' + build.name + '» · Minecraft ' + build.mcVersion : text}
      </div>
      <label className="field">
        Получатель
        <select value={target} disabled={busy} onChange={(e) => setTarget(e.target.value)}>
          <option value="">Выберите друга</option>
          {recipients.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </label>
      {!recipients.length && <p className="muted small">Нет других друзей для пересылки.</p>}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
