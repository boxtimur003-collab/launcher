import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { User } from 'firebase/auth';
import { OwnGuidanceSurface } from '../renderer/components/OwnGuidanceSurface';
import type { GuidanceClient, GuidanceView } from '../renderer/social/helpGuidance';
import { TURN_ADMIN_EMAIL } from '../shared/turnConfig';
import {
  ENABLE_FIRST_PARTY_GUIDANCE_ROUTE,
  HELP_APP_ORIGIN,
  isExactGuidanceRoute,
} from './routePolicy';
import {
  ENABLE_PRIVATE_GUIDANCE_ROUTE_UI,
  guidanceRouteUiChoice,
  privateRouteMayAct,
  privateRouteMayApply,
  type GuidanceRoutePresence,
} from './privateRouteUiPolicy';
import './style.css';
const privateUi = ENABLE_PRIVATE_GUIDANCE_ROUTE_UI;
const uiChoice = guidanceRouteUiChoice(privateUi);
const privatePresence = (): GuidanceRoutePresence => ({
  href: location.href,
  secure: isSecureContext,
  topLevel: window.top === window.self,
  visible: !document.hidden,
  focused: document.hasFocus(),
});
const ready =
  ENABLE_FIRST_PARTY_GUIDANCE_ROUTE &&
  isExactGuidanceRoute(location.href, isSecureContext, window.top === window.self);
type Boundary = typeof import('../renderer/social/helpGuidanceBoundary');
function GuidancePage() {
  const [user, setUser] = useState<User | null>(null),
    [loaded, setLoaded] = useState(false),
    [client, setClient] = useState<GuidanceClient | null>(null),
    [view, setView] = useState<GuidanceView | null>(null),
    [note, setNote] = useState(''),
    [challenge, setChallenge] = useState<number | null>(null),
    [busy, setBusy] = useState(false);
  const boundary = useRef<Boundary | null>(null),
    current = useRef<User | null>(null),
    serial = useRef(0),
    working = useRef(false),
    unsubView = useRef<(() => void) | null>(null);
  const clearPrivateConnection = useCallback((updateUi = true) => {
    serial.current++;
    working.current = false;
    boundary.current?.stopOwnGuidanceBeforeAuthChange();
    unsubView.current?.();
    unsubView.current = null;
    if (updateUi) {
      setClient(null);
      setView(null);
      setChallenge(null);
      setBusy(false);
      setNote('');
    }
  }, []);
  useEffect(() => {
    if (!ready) return;
    let closed = false,
      off: (() => void) | null = null;
    void Promise.all([
      import('./auth'),
      import('firebase/auth'),
      import('../renderer/social/helpGuidanceBoundary'),
    ])
      .then(([a, fb, b]) => {
        if (closed) return;
        boundary.current = b;
        off = fb.onAuthStateChanged(a.auth, (next) => {
          if (current.current !== next) {
            serial.current++;
            working.current = false;
            b.stopOwnGuidanceBeforeAuthChange();
            unsubView.current?.();
            unsubView.current = null;
            setClient(null);
            setView(null);
            setChallenge(null);
            setBusy(false);
            if (privateUi) setNote('');
            current.current = next;
          }
          setUser(next);
          setLoaded(true);
        });
      })
      .catch(() => {
        if (!closed) setLoaded(true);
      });
    const stop = () => {
      if (privateUi) clearPrivateConnection();
      else {
        serial.current++;
        boundary.current?.stopOwnGuidanceBeforeAuthChange();
      }
    };
    const hidden = () => { if (document.hidden) clearPrivateConnection(); };
    window.addEventListener('pagehide', stop);
    if (privateUi) {
      window.addEventListener('blur', stop);
      document.addEventListener('visibilitychange', hidden);
    }
    return () => {
      closed = true;
      if (privateUi) clearPrivateConnection(false);
      else stop();
      off?.();
      unsubView.current?.();
      window.removeEventListener('pagehide', stop);
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [clearPrivateConnection]);
  const action =
    (fn: (b: Boundary, u: User, epoch: number) => Promise<void>) =>
    async (e: MouseEvent<HTMLButtonElement>) => {
      const b = boundary.current,
        u = current.current;
      if (
        !e.nativeEvent.isTrusted ||
        working.current ||
        !b ||
        !u ||
        !document.hasFocus() ||
        document.hidden ||
        (privateUi && !privateRouteMayAct(privatePresence(), e.nativeEvent.isTrusted, navigator.userActivation?.isActive === true))
      )
        return;
      working.current = true;
      setBusy(true);
      setNote('');
      const epoch = serial.current;
      try {
        await fn(b, u, epoch);
      } catch {
        if (epoch === serial.current)
          setNote(privateUi
            ? 'Сервис собственных подсказок недоступен. Повторный вход не запрашивается.'
            : 'Действие не подтверждено. Повторите официальный вход при необходимости.');
      } finally {
        if (epoch === serial.current) {
          working.current = false;
          setBusy(false);
        }
      }
    };
  if (!ready)
    return (
      <section className="card">
        <h1>Помощь Timor Launcher</h1>
        <p role="status">Функция ещё не активирована.</p>
        <a href={HELP_APP_ORIGIN + '/'}>Вернуться к сайту</a>
      </section>
    );
  const owner = !!user && user.emailVerified && user.email === TURN_ADMIN_EMAIL,
    ctx =
      client && view?.identity.verified && view.identity.uid === user?.uid
        ? { client, view }
        : null;
  return (
    <section>
      <h1>Помощь Timor Launcher</h1>
      <p>Общая схема подсказок. Без доступа к рабочему столу, файлам и системному вводу.</p>
      {!loaded ? (
        <p role="status">Проверяется вход…</p>
      ) : !user ? (
        uiChoice.existingSessionOnly ? (
          <p>Для собственных подсказок нужен уже существующий официальный вход. Здесь новый вход не запрашивается.</p>
        ) : (
          <p>
            Войдите на <a href={HELP_APP_ORIGIN + '/'}>сайте Timor Launcher</a> обычным способом и
            вернитесь сюда.
          </p>
        )
      ) : (
        <div className="card">
          {!ctx && (
            <button
              disabled={busy}
              onClick={action(async (b, u, epoch) => {
                const c = privateUi
                  ? await b.connectOwnGuidance(u.uid, uiChoice.transport)
                  : await b.connectOwnGuidance(u.uid);
                if (epoch !== serial.current || (privateUi && !privateRouteMayApply(
                  privatePresence(), epoch === serial.current, current.current === u,
                ))) {
                  c?.close();
                  if (privateUi && epoch === serial.current) clearPrivateConnection();
                  return;
                }
                if (!c) throw Error('refused');
                unsubView.current?.();
                setClient(c);
                unsubView.current = c.subscribe(setView);
                c.start();
              })}
            >
              {privateUi ? 'Открыть собственные подсказки' : 'Открыть помощь'}
            </button>
          )}
          {uiChoice.legacyEnrollment && owner && !ctx && (
            <>
              <p>
                Привязка владельца требует недавнего подтверждённого входа через Google.
                Подтверждение отдельным действием.
              </p>
              {challenge === null ? (
                <button
                  disabled={busy}
                  onClick={action(async (b, u, epoch) => {
                    const r = await b.beginOwnGuidanceEnrollment(u.uid);
                    if (epoch !== serial.current) return;
                    if (!r) throw Error('refused');
                    if (r.status === 'confirm-required') setChallenge(r.expiresAt);
                    else setNote('Привязка владельца уже подтверждена.');
                  })}
                >
                  Запросить привязку владельца
                </button>
              ) : (
                <button
                  disabled={busy || challenge <= Date.now()}
                  onClick={action(async (b, u, epoch) => {
                    setChallenge(null);
                    const r = await b.confirmOwnGuidanceEnrollment(u.uid);
                    if (epoch !== serial.current) return;
                    if (!r) throw Error('refused');
                    setNote('Привязка подтверждена. Теперь можно открыть помощь.');
                  })}
                >
                  Подтвердить привязку владельца
                </button>
              )}
              {challenge !== null && (
                <button
                  disabled={busy}
                  onClick={action(async (b) => {
                    b.stopOwnGuidanceBeforeAuthChange();
                    setChallenge(null);
                    setNote('Привязка отменена локально.');
                  })}
                >
                  Отменить привязку
                </button>
              )}
            </>
          )}
          {ctx && !ctx.view.snapshot && ctx.view.identity.uid !== ctx.view.identity.ownerUid && (
            <button
              disabled={busy || ctx.view.pending}
              onClick={action(async (_b, _u, epoch) => {
                await ctx.client.request(ctx.view.identity.ownerUid);
                if (epoch === serial.current) setNote('Запрос отправлен, доступ пока закрыт.');
              })}
            >
              Попросить помощь владельца (дружба проверяется сервером)
            </button>
          )}
          {privateUi && !ctx && (
            <p className="muted">Доступность владельца и возможность запроса подтверждаются сервером. Старый протокол не используется.</p>
          )}
          {privateUi && ctx && !ctx.view.snapshot && (
            <button type="button" className="btn" onClick={(e) => {
              if (privateRouteMayAct(privatePresence(), e.nativeEvent.isTrusted, navigator.userActivation?.isActive === true))
                clearPrivateConnection();
            }}>
              Отключить соединение подсказок
            </button>
          )}
          {ctx && <OwnGuidanceSurface ctx={ctx} />}
          <p role="status">{note}</p>
        </div>
      )}
      <a href={HELP_APP_ORIGIN + '/'}>Вернуться к сайту</a>
    </section>
  );
}
createRoot(document.getElementById('root')!).render(<GuidancePage />);
