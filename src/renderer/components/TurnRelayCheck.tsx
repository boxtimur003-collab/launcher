import { useEffect, useRef, useState } from 'react';
import { useTurn } from '../social/TurnProvider';
import { auth } from '../social/firebase';
import { canRunTurnSelfTest, selfTestServers, testTurnRelay, turnTestLabel } from '../../../web/assets/turn-selftest.mjs';

/** Tests the currently published owner VPS config, never unsaved settings or real calls. */
export function TurnRelayCheck({ className = 'btn' }: { className?: string }): JSX.Element | null {
  const T = useTurn();
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    active.current?.abort(); active.current = null;
    setBusy(false); setNote('');
    return () => { active.current?.abort(); active.current = null; };
  }, [T.isAdmin, T.account?.uid, T.cloud]);
  if (!T.isAdmin || !canRunTurnSelfTest(T.account, auth.currentUser)) return null;
  const available = !!selfTestServers(T.cloud).length;
  const run = async (): Promise<void> => {
    if (active.current || !T.isAdmin || !canRunTurnSelfTest(T.account, auth.currentUser) || !available) return;
    const controller = new AbortController(); active.current = controller;
    setBusy(true); setNote('Проверка…');
    const result = await testTurnRelay(T.cloud, { signal: controller.signal });
    if (active.current !== controller) return;
    active.current = null;
    setBusy(false); setNote(turnTestLabel(result));
  };
  return <section aria-label="Проверка передачи TURN" className="stack">
    <small className="muted">Тест действующего TURN: два тестовых соединения, без звонков и микрофона. До 12 секунд.</small>
    <div className="row wrap"><button type="button" className={className} disabled={!available || busy} onClick={() => void run()}>Проверить передачу TURN</button>
      {busy && <button type="button" className={className} onClick={() => active.current?.abort()}>Отменить</button>}</div>
    <small role="status" aria-live="polite">{note || (!available ? 'Действующий TURN этого сервера не настроен.' : '')}</small>
  </section>;
}
