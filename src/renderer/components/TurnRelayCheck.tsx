import { useEffect, useRef, useState } from 'react';
import { useTurn } from '../social/TurnProvider';
import { auth } from '../social/firebase';
import '../../../web/assets/turn-relay-layout.css';
import { canRunTurnSelfTest, selfTestServers, testTurnRelay, turnTestLabel, type TurnTestTransport } from '../../../web/assets/turn-selftest.mjs';

/** Tests the currently published owner VPS config, never unsaved settings or real calls. */
export function TurnRelayCheck({ className = 'btn' }: { className?: string }): JSX.Element | null {
  const T = useTurn();
  const latest = useRef(T); latest.current = T;
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Partial<Record<TurnTestTransport, string>>>({});
  const isOwner = () => latest.current.isAdmin && canRunTurnSelfTest(latest.current.account, auth.currentUser);
  const authorized = isOwner();
  useEffect(() => {
    active.current?.abort(); active.current = null;
    setBusy(false); setNotes({});
    return () => { active.current?.abort(); active.current = null; };
  }, [authorized, T.account?.uid, T.cloud]);
  if (!authorized) return null;
  const available = (transport: TurnTestTransport) => selfTestServers(T.cloud, transport).length > 0;
  const run = async (transport: TurnTestTransport, trusted: boolean): Promise<void> => {
    // Bind this one explicit request to the rendered account and published config.
    // Even before effect cleanup runs, a new render invalidates the old callback.
    const authorize = () => isOwner() && latest.current.account?.uid === T.account?.uid && latest.current.cloud === T.cloud;
    if (!trusted || active.current || !authorize() || !available(transport)) return;
    const controller = new AbortController(); active.current = controller;
    setBusy(true); setNotes(prev => ({ ...prev, [transport]: transport === 'all' ? 'Все настроенные пути: проверка…' : `Проверка пути клиент → TURN: ${transport.toUpperCase()}…` }));
    let message: string;
    try {
      const result = await testTurnRelay(T.cloud, { signal: controller.signal, transport, authorize });
      message = turnTestLabel(result);
    } catch {
      message = (transport === 'all' ? '' : `Клиент → TURN: ${transport.toUpperCase()}. `) + 'Проверка не завершилась.';
    }
    if (active.current !== controller) return;
    active.current = null;
    setBusy(false); setNotes(prev => authorize() ? ({ ...prev, [transport]: (transport === 'all' ? 'Все настроенные пути. ' : '') + message }) : ({}));
  };
  return <section aria-label="Проверка передачи TURN" className="turn-relay-check">
    <small className="muted">Тест действующего TURN: два тестовых соединения, без звонков и микрофона. До 12 секунд. UDP и TCP — отдельные пути от клиента до TURN; проверяются только настроенные пути, без автоматического повтора.</small>
    <div className="turn-relay-actions"><button type="button" data-turn-transport="all" className={className} disabled={!available('all') || busy} onClick={e => void run('all', e.nativeEvent.isTrusted)}>Проверить передачу TURN</button>
      <button type="button" data-turn-transport="udp" className={className} disabled={!available('udp') || busy} onClick={e => void run('udp', e.nativeEvent.isTrusted)}>Проверить UDP</button>
      <button type="button" data-turn-transport="tcp" className={className} disabled={!available('tcp') || busy} onClick={e => void run('tcp', e.nativeEvent.isTrusted)}>Проверить TCP</button>
      {busy && <button type="button" data-turn-action="cancel" className={className} onClick={() => active.current?.abort()}>Отменить</button>}</div>
    <div role="status" aria-live="polite" className="turn-relay-results">
      {(['all','udp','tcp'] as const).map(transport => notes[transport] && <small key={transport}>{notes[transport]}</small>)}
      {!available('all') && <small>Действующий TURN этого сервера не настроен.</small>}
    </div>
  </section>;
}
