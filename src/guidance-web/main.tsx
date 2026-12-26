import { useEffect, useRef, useState, type MouseEvent } from 'react';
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
import './style.css';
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
      serial.current++;
      boundary.current?.stopOwnGuidanceBeforeAuthChange();
    };
    window.addEventListener('pagehide', stop);
    return () => {
      closed = true;
      stop();
      off?.();
      unsubView.current?.();
      window.removeEventListener('pagehide', stop);
    };
  }, []);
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
        document.hidden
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
          setNote('Действие не подтверждено. Повторите официальный вход при необходимости.');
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
        <p>
          Войдите на <a href={HELP_APP_ORIGIN + '/'}>сайте Timor Launcher</a> обычным способом и
          вернитесь сюда.
        </p>
      ) : (
        <div className="card">
          {!ctx && (
            <button
              disabled={busy}
              onClick={action(async (b, u, epoch) => {
                const c = await b.connectOwnGuidance(u.uid);
                if (epoch !== serial.current) {
                  c?.close();
                  return;
                }
                if (!c) throw Error('refused');
                unsubView.current?.();
                setClient(c);
                unsubView.current = c.subscribe(setView);
                c.start();
              })}
            >
              Открыть помощь
            </button>
          )}
          {owner && !ctx && (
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
          {ctx && <OwnGuidanceSurface ctx={ctx} />}
          <p role="status">{note}</p>
        </div>
      )}
      <a href={HELP_APP_ORIGIN + '/'}>Вернуться к сайту</a>
    </section>
  );
}
createRoot(document.getElementById('root')!).render(<GuidancePage />);
