/**
 * Раздел Настроек «Сеть звонков (TURN)». Виден только создателю лаунчера (почта подтверждена);
 * у остальных его нет. Это лишь удобство: запись в config/turn разрешают только правила Firestore.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Eye, EyeOff, RefreshCw, X } from 'lucide-react';
import { useLauncher } from '../store';
import { useTurn } from '../social/TurnProvider';
import { socialError } from '../social/errors';
import { probeTurn } from '../social/turnProbe';
import { Modal } from './ui';
import {
  summarizeProbes,
  turnFingerprint,
  validateTurnForm,
  type ProbeLine,
} from '../../shared/turnConfig';

type Confirm = 'unchecked' | 'partial' | 'fail' | 'disable' | null;

const SOURCE_TEXT = {
  cloud: 'Сейчас у всех действует сервер из этих настроек.',
  fallback: 'Сейчас TURN не настроен: звонки идут напрямую (только STUN).',
} as const;

function dateText(ms: number | null): string {
  return ms ? new Date(ms).toLocaleString('ru-RU') : 'неизвестно';
}

/** Подсказка для создателя, который вошёл по почте и паролю, но ещё не подтвердил почту. */
function VerifyHint(): JSX.Element {
  const L = useLauncher();
  const T = useTurn();
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>): Promise<void> => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      L.toast('error', socialError(e));
    }
    setBusy(false);
  };

  return (
    <section className="card">
      <h2>Сеть звонков (TURN)</h2>
      <p className="muted small">
        Чтобы управлять сетью звонков, подтвердите почту аккаунта. Отправьте письмо, перейдите по
        ссылке в нём (загляните и в «Спам»), затем нажмите «Я подтвердил почту». Проще всего войти
        через Google: там почта подтверждена автоматически.
      </p>
      <div className="row wrap">
        <button
          className="btn"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await T.sendVerification();
              L.toast('info', 'Письмо отправлено. Проверьте почту и папку «Спам».');
            })
          }
        >
          Отправить письмо
        </button>
        <button
          className="btn primary"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const ok = await T.recheckEmail();
              L.toast(
                ok ? 'success' : 'info',
                ok ? 'Почта подтверждена.' : 'Почта пока не подтверждена.',
              );
            })
          }
        >
          Я подтвердил почту
        </button>
      </div>
    </section>
  );
}

export function TurnSection(): JSX.Element | null {
  const L = useLauncher();
  const T = useTurn();
  const [urlsText, setUrlsText] = useState('');
  const [username, setUsername] = useState('');
  const [credential, setCredential] = useState('');
  const [show, setShow] = useState(false);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checked, setChecked] = useState<{ sig: string; lines: ProbeLine[] } | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const dirty = useRef(false);

  // форма заполняется тем, что сейчас в базе, пока создатель сам ничего не менял
  const cloud = T.cloud;
  useEffect(() => {
    if (dirty.current || !cloud) return;
    setUrlsText(cloud.urls.join('\n'));
    setUsername(cloud.username);
    setCredential(cloud.credential);
  }, [cloud]);

  const form = useMemo(
    () => validateTurnForm({ urlsText, username, credential }),
    [urlsText, username, credential],
  );
  const sig = form.config ? turnFingerprint(form.config) : '';
  // результат проверки относится только к тем данным, которые проверяли
  const fresh = checked && checked.sig === sig ? checked.lines : null;
  const summary = fresh ? summarizeProbes(fresh) : null;

  if (T.needsVerify) return <VerifyHint />;
  if (!T.isAdmin) return null;

  const edit = (fn: () => void): void => {
    dirty.current = true;
    fn();
  };

  const check = async (): Promise<void> => {
    if (!form.config) return;
    setChecking(true);
    try {
      const lines = await probeTurn(form.config);
      setChecked({ sig, lines });
    } catch {
      L.toast('error', 'Не удалось выполнить проверку.');
    }
    setChecking(false);
  };

  const publish = async (): Promise<void> => {
    if (!form.config) return;
    setSaving(true);
    try {
      await T.publish(form.config);
      dirty.current = false;
      L.toast('success', 'Сохранено: новая сеть звонков действует у всех со следующего звонка.');
    } catch (e) {
      L.toast('error', socialError(e));
    }
    setSaving(false);
    setConfirm(null);
  };

  const disable = async (): Promise<void> => {
    setSaving(true);
    try {
      await T.disable();
      dirty.current = false;
      setChecked(null);
      L.toast('info', 'TURN отключён для всех: звонки идут напрямую.');
    } catch (e) {
      L.toast('error', socialError(e));
    }
    setSaving(false);
    setConfirm(null);
  };

  const apply = (): void => {
    if (!form.config) return;
    // сразу сохраняем только после успешной проверки этих же данных, иначе просим подтверждение
    if (summary === 'ok') void publish();
    else setConfirm(summary ?? 'unchecked');
  };

  const failed = fresh?.filter((r) => r.status !== 'ok') ?? [];

  return (
    <section className="card turn-card">
      <h2>Сеть звонков (TURN)</h2>
      <small className="muted">
        {SOURCE_TEXT[T.source]}
        {T.cloud && ` Изменено: ${dateText(T.cloud.updatedAt)}.`}
      </small>
      {T.readError && (
        <small className="error-text">
          Не удалось прочитать настройку из Firestore: {T.readError} Опубликуйте правила Firestore
          (firebase/README.md).
        </small>
      )}

      <label>
        Адреса серверов (по одному в строке, только turn: и turns:)
        <textarea
          className="turn-urls"
          spellCheck={false}
          rows={5}
          placeholder={'turn:1.2.3.4:3478?transport=udp\nturn:1.2.3.4:3478?transport=tcp'}
          value={urlsText}
          onChange={(e) => edit(() => setUrlsText(e.target.value))}
        />
      </label>
      <label>
        Логин
        <input
          value={username}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => edit(() => setUsername(e.target.value))}
        />
      </label>
      <label>
        Пароль
        <div className="row">
          <input
            type={show ? 'text' : 'password'}
            value={credential}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => edit(() => setCredential(e.target.value))}
          />
          <button
            className="btn"
            type="button"
            aria-label={show ? 'Скрыть пароль' : 'Показать пароль'}
            onClick={() => setShow((v) => !v)}
          >
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </label>

      {!form.ok && (urlsText || username || credential) && (
        <ul className="turn-errors">
          {form.errors.map((e) => (
            <li key={e} className="error-text">
              {e}
            </li>
          ))}
        </ul>
      )}

      <div className="row wrap">
        <button className="btn" disabled={!form.ok || checking} onClick={() => void check()}>
          <RefreshCw size={16} className={checking ? 'spin' : ''} /> Проверить
        </button>
        <button className="btn primary" disabled={!form.ok || checking || saving} onClick={apply}>
          Применить
        </button>
        <button
          className="btn danger"
          disabled={saving || !T.hasDoc}
          onClick={() => setConfirm('disable')}
        >
          Отключить TURN для всех
        </button>
      </div>

      {checking && (
        <small className="muted">Проверяем каждый адрес, это займёт до 10 секунд…</small>
      )}
      {fresh && (
        <>
          <b className={summary === 'ok' ? 'probe-ok' : 'probe-bad'}>
            {summary === 'ok' && 'Все адреса работают.'}
            {summary === 'partial' && 'Работают не все адреса.'}
            {summary === 'fail' && 'Ни один адрес не работает.'}
          </b>
          <ul className="probe-list">
            {fresh.map((r) => (
              <li key={r.url} className={r.status === 'ok' ? 'probe-ok' : 'probe-bad'}>
                {r.status === 'ok' ? <Check size={16} /> : <X size={16} />}
                <span>
                  <code>{r.url}</code>
                  <br />
                  {r.message}
                </span>
              </li>
            ))}
          </ul>
          <small className="muted">
            Проверка идёт из вашей сети: если она сама блокирует порт, адрес покажется неработающим,
            хотя у других всё будет в порядке.
          </small>
        </>
      )}

      <div className="turn-note">
        <b>Безопасность.</b> Логин и пароль TURN читают все пользователи лаунчера (иначе звонки не
        заработают). Поэтому заведите для них отдельный аккаунт TURN с лимитами на сервере (его
        создаёт скрипт из server/turn), а не используйте ничего, что защищает что-то другое. Если
        ключи утекли: на сервере запустите <code>rotate-credentials.sh</code>, впишите новые данные
        сюда, нажмите «Проверить» и «Применить».
      </div>
      {T.account && (
        <small className="muted">
          Ваш UID для привязки правил Firestore (по желанию): <code>{T.account.uid}</code>
        </small>
      )}

      {confirm && (
        <Modal
          title={
            confirm === 'disable' ? 'Отключить TURN для всех?' : 'Применить без успешной проверки?'
          }
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button className="btn" onClick={() => setConfirm(null)}>
                Отмена
              </button>
              <button
                className={`btn ${confirm === 'disable' ? 'danger' : 'primary'}`}
                disabled={saving}
                onClick={() => void (confirm === 'disable' ? disable() : publish())}
              >
                {confirm === 'disable' ? 'Отключить' : 'Всё равно применить'}
              </button>
            </>
          }
        >
          {confirm === 'disable' && (
            <p>
              Настройка будет удалена, и у всех звонки пойдут напрямую (только STUN), как до
              настройки TURN. Если у кого-то строгий роутер, звонки у него перестанут соединяться.
            </p>
          )}
          {confirm === 'unchecked' && (
            <p>
              Эти данные ещё не проверены (или вы изменили их после проверки). Если они неверны,
              звонки через сервер-посредник не заработают у всех, прямые соединения останутся.
            </p>
          )}
          {confirm === 'partial' && (
            <p>
              Часть адресов не ответила: {failed.map((r) => r.url).join(', ')}. Возможно, их
              блокирует именно ваша сеть. Применить всё равно?
            </p>
          )}
          {confirm === 'fail' && (
            <p>
              Ни один адрес не ответил. Скорее всего, данные неверны или сервер недоступен.
              Применить всё равно?
            </p>
          )}
        </Modal>
      )}
    </section>
  );
}
