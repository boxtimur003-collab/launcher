/** Actual shared surface and local event gates. No Firebase, IPC or external tool. */
import { useEffect, useRef, useState } from 'react';
import { LifeBuoy } from 'lucide-react';
import { canRequestHelp } from '../social/helpConsent';
import { OwnGuidancePanel } from './OwnGuidancePanel';
import type { GuidanceClient, GuidanceView } from '../social/helpGuidance';
import { createPortal } from 'react-dom';
import './ownGuidance.css';
export type GuidanceContext = { client: GuidanceClient; view: GuidanceView } | null;
export function OwnGuidanceRequestSurface({
  ctx,
  profileUid,
  acceptedFriend,
}: {
  ctx: GuidanceContext;
  profileUid: string;
  acceptedFriend: boolean;
}): JSX.Element | null {
  const [note, setNote] = useState('');
  if (!ctx || ctx.view.snapshot || !canRequestHelp(ctx.view.identity, profileUid, acceptedFriend))
    return null;
  return (
    <div>
      <button
        className="btn"
        type="button"
        disabled={ctx.view.pending}
        onClick={(e) => {
          if (!e.nativeEvent.isTrusted || ctx.view.pending) return;
          setNote('');
          void ctx.client
            .request(profileUid)
            .catch(() => setNote('Владелец недоступен. Запрос не отправлен.'));
        }}
      >
        <LifeBuoy size={16} /> Попросить помощи
      </button>
      {note && <p role="status">{note}</p>}
    </div>
  );
}
export function OwnGuidanceSurface({ ctx }: { ctx: GuidanceContext }): JSX.Element | null {
  const panel = useRef<HTMLElement>(null),
    client = ctx?.client,
    [note, setNote] = useState('');
  useEffect(() => {
    if (!client) return;
    const stop = () => client.stop();
    const visibility = () => {
      if (document.hidden) stop();
    };
    const key = (e: KeyboardEvent) => {
      if (!e.isTrusted) return;
      if (e.shiftKey && e.key === 'Escape') stop();
      else client.pause();
    };
    const pointer = (e: PointerEvent) => {
      if (e.isTrusted) client.pause();
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointermove', pointer, true);
    window.addEventListener('pointerdown', pointer, true);
    window.addEventListener('blur', stop);
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointermove', pointer, true);
      window.removeEventListener('pointerdown', pointer, true);
      window.removeEventListener('blur', stop);
      window.removeEventListener('pagehide', stop);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [client]);
  if (!ctx?.view.snapshot)
    return ctx?.view.message ? (
      <aside
        className="card"
        role="status"
        style={{ position: 'fixed', bottom: 24, right: 24, maxWidth: 320, zIndex: 50 }}
      >
        {ctx.view.message}
      </aside>
    ) : null;
  const scope = ctx.view.snapshot.scope;
  const run = (fn: () => Promise<void>) => {
    setNote('');
    void fn().catch(() => setNote('Не удалось выполнить действие.'));
  };
  const focused = () =>
    !document.hidden &&
    document.hasFocus() &&
    !!panel.current?.isConnected &&
    panel.current.getClientRects().length > 0;
  return createPortal(
    <aside className="own-guidance-dock" aria-label="Совместные подсказки" ref={panel}>
      <div className="own-guidance-dock-head">
        <b>Совместные подсказки</b>
        <button
          type="button"
          className="btn"
          aria-label="Закрыть помощь"
          onClick={() => ctx.client.stop()}
        >
          Закрыть
        </button>
      </div>
      <div>
        <OwnGuidancePanel
          view={ctx.view}
          onAccept={() => {
            if (focused()) run(() => ctx.client.accept(scope));
          }}
          onConsent={() => {
            if (focused()) run(() => ctx.client.consent(scope));
          }}
          onPause={() => ctx.client.pause()}
          onResume={() => {
            if (focused()) run(() => ctx.client.resume(scope));
          }}
          onStop={() => ctx.client.stop()}
          onHint={(tile, op) => {
            if (focused()) run(() => ctx.client.hint(scope, tile, op));
          }}
        />
        {note && <p role="status">{note}</p>}
      </div>
    </aside>,
    document.body,
  );
}
