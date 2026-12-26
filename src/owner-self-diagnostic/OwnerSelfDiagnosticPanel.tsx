import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { Auth, User } from 'firebase/auth';
import { TURN_ADMIN_EMAIL } from '../shared/turnConfig';
import {
  ENABLE_OWNER_SELF_DIAGNOSTIC,
  runOwnerSelfDiagnostic,
  type DiagnosticResult,
} from './ownerSelfDiagnostic';

/** Dormant standalone surface; deliberately not mounted in any product route. */
export function OwnerSelfDiagnostic({ auth }: { auth: Auth }) {
  return ENABLE_OWNER_SELF_DIAGNOSTIC ? <DiagnosticButton auth={auth} /> : null;
}
function DiagnosticButton({ auth }: { auth: Auth }) {
  const [user, setUser] = useState<User | null>(null);
  const [result, setResult] = useState<DiagnosticResult | null>(null);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0), active = useRef(false);
  useEffect(() => {
    const clear = () => { generation.current++; active.current = false; setBusy(false); setResult(null); };
    const off = auth.onAuthStateChanged(next => { clear(); setUser(next); }, clear);
    const hide = () => { if (document.hidden) clear(); };
    window.addEventListener('blur', clear);
    window.addEventListener('pagehide', clear);
    document.addEventListener('visibilitychange', hide);
    return () => {
      generation.current++;
      off();
      window.removeEventListener('blur', clear);
      window.removeEventListener('pagehide', clear);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [auth]);
  const owner = user && user.emailVerified && user.email === TURN_ADMIN_EMAIL &&
    user.providerData.some(p => p.providerId === 'google.com');
  if (!owner) return null;
  const click = async (e: MouseEvent<HTMLButtonElement>) => {
    if (active.current) return;
    active.current = true;
    const g = ++generation.current;
    setBusy(true); setResult(null);
    const answer = await runOwnerSelfDiagnostic(auth, e.nativeEvent);
    if (g === generation.current) {
      setResult(answer); active.current = false; setBusy(false);
    }
  };
  return (
    <section aria-label="Диагностика входа владельца">
      <h2>Проверка текущего входа</h2>
      <p>Один запрос к официальному Firebase с текущим входом. Ничего не меняет и не сохраняет. Повторный вход не запрашивается.</p>
      <button type="button" disabled={busy} onClick={click}>Проверить текущий вход</button>
      {busy && <p role="status">Проверяется…</p>}
      {result && <div role="status">
        {!result.completed ? <p>Проверка не завершена. Данные не получены.</p> :
          <ul>
            <li>Совпадение текущего аккаунта: {result.identityMatches ? 'да' : 'нет'}</li>
            <li>Поле отключения присутствует: {result.disabledFieldPresent ? 'да' : 'нет'}</li>
            <li>Явно активный аккаунт: {result.disabledExplicitFalse ? 'да' : 'нет'}</li>
            <li>Явно отключённый аккаунт: {result.disabledExplicitTrue ? 'да' : 'нет'}</li>
            <li>Поле текущих дополнительных атрибутов присутствует: {result.customAttributesFieldPresent ? 'да' : 'нет'}</li>
            <li>Атрибуты представлены объектом: {result.customAttributesObject ? 'да' : 'нет'}</li>
            <li>Служебный признак отсутствует: {result.workerClaimAbsent ? 'да' : 'нет'}</li>
            <li>Служебный признак установлен: {result.workerClaimTrue ? 'да' : 'нет'}</li>
            <li>Служебный признак явно отключён: {result.workerClaimExplicitFalse ? 'да' : 'нет'}</li>
            <li>Поле порога действительности присутствует: {result.validSinceFieldPresent ? 'да' : 'нет'}</li>
            <li>Формат порога действительности корректный: {result.validSinceValid ? 'да' : 'нет'}</li>
            <li>Время входа соответствует порогу: {result.authTimeMeetsValidSince ? 'да' : 'нет'}</li>
            <li>Идентификатор Google совпадает: {result.googleSubjectMatches ? 'да' : 'нет'}</li>
          </ul>}
        <p>Это диагностика, а не разрешение на помощь.</p>
      </div>}
    </section>
  );
}
