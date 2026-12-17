import { useState } from 'react';
import { checkFirebase, reconnect, type Check } from '../social/connection';

export function ConnectionSection({ className }: { className: string }): JSX.Element {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Check[]>([]);
  const run = async (again: boolean): Promise<void> => {
    setBusy(true);
    setResult([]);
    if (again) await reconnect().catch(() => undefined);
    setResult(await checkFirebase());
    setBusy(false);
  };
  return (
    <div className={className}>
      <h2>Подключение к Firebase</h2>
      <button className="btn" disabled={busy} onClick={() => void run(false)}>
        Проверить подключение
      </button>
      <button className="btn" disabled={busy} onClick={() => void run(true)}>
        Переподключиться
      </button>
      {busy && <p>Проверяю…</p>}
      {result.map((c) => (
        <p key={c.name}>
          {c.ok ? '✅' : '❌'} {c.name}: {c.detail}
        </p>
      ))}
      <small>Переподключение во время звонка может прервать его.</small>
    </div>
  );
}
