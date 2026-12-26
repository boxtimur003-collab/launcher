import {resetLocalAssistantAccount} from './localAssistantAccountBoundary';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { get, onValue, ref, set, update } from 'firebase/database';
import { doc, getDocFromServer, setDoc } from 'firebase/firestore';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { auth, db, rtdb } from './firebase';
import {resetLocalVpnAccountAccess,beginLocalVpnGateVerification,completeLocalVpnGateVerification} from './localVpnAccountBoundary';
import { withTimeout } from './connection';
import './gate.css';

const isOwner = (u: User): boolean => u.email === 'boxtimur003@gmail.com' && u.emailVerified;
const validPin = (pin: string): boolean => pin.length >= 6 && pin.length <= 20;
const denied = (e: unknown): boolean => /permission[-_ ]denied/i.test(String((e as { code?: string })?.code ?? e));
type Access = 'checking' | 'open' | 'locked' | 'error' | 'deleted';

async function checkAccess(user: User): Promise<Access> {
  if (isOwner(user)) return 'open';
  const checks = await Promise.allSettled([
    withTimeout(get(ref(rtdb, 'gate/probe'))),
    withTimeout(getDocFromServer(doc(db, 'users', user.uid))),
  ]);
  if (checks.some((c) => c.status === 'rejected' && !denied(c.reason))) return 'error';
  return checks.some((c) => c.status === 'rejected') ? 'locked' : 'open';
}

function PinInput({ pin, setPin, disabled, autoFocus = false, label = 'ПИН-код' }: {
  pin: string; setPin(value: string): void; disabled?: boolean; autoFocus?: boolean; label?: string;
}): JSX.Element {
  const [visible, setVisible] = useState(false);
  return (
    <label className="pin-label">
      {label}
      <span className="pin-input">
        <input type={visible ? 'text' : 'password'} value={pin} maxLength={20} autoFocus={autoFocus}
          autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={disabled}
          onChange={(e) => setPin(e.target.value)} />
        <button type="button" className="pin-eye" aria-label={visible ? 'Скрыть код' : 'Показать код'}
          onClick={() => setVisible((v) => !v)}>{visible ? <EyeOff size={19} /> : <Eye size={19} />}</button>
      </span>
    </label>
  );
}

export function GatePin(): JSX.Element | null {
  const [pin, setPin] = useState('');
  const [note, setNote] = useState('');
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const user = auth.currentUser;
  const owner = !!user && isOwner(user);
  useEffect(() => {
    if (!owner) return;
    let active = true;
    void Promise.all([
      withTimeout(get(ref(rtdb, 'gate/on'))),
      withTimeout(getDocFromServer(doc(db, 'gate', 'main'))),
    ]).then(
      ([r, f]) => {
        if (!active) return;
        const on = r.val() === true;
        if (on !== (f.data()?.on === true)) {
          setEnabled(null);
          setNote('Настройки баз отличаются. Сохраните новый код или отключите проверку.');
        } else setEnabled(on);
      },
      () => { if (active) setNote('Не удалось проверить состояние ПИН-кода.'); },
    );
    return () => { active = false; };
  }, [owner]);
  if (!owner) return null;

  const save = async (on: boolean): Promise<void> => {
    if (busy) return;
    if (on && !validPin(pin)) { setNote('Введите от 6 до 20 символов.'); return; }
    if (!on && !window.confirm('Отключить проверку ПИН-кода для всех пользователей?')) return;
    setBusy(true);
    setNote('');
    try {
      await withTimeout(setDoc(doc(db, 'gate', 'main'), on ? { on, pin } : { on }));
      await withTimeout(update(ref(rtdb, 'gate'), on ? { on, pin } : { on }));
      setEnabled(on);
      setPin('');
      setNote(on ? 'ПИН сохранён.' : 'Проверка ПИН-кода отключена.');
    } catch {
      setNote('Не удалось сохранить в обеих базах. Проверьте связь и правила Firebase, повторите действие.');
    } finally { setBusy(false); }
  };
  return (
    <form className="pin-settings" onSubmit={(e) => { e.preventDefault(); void save(true); }}>
      <div className="pin-settings-head"><b>ПИН-код для входа</b><span>{enabled === null ? 'Статус неизвестен' : enabled ? 'Включён' : 'Выключен'}</span></div>
      <p>Новый код (6–20 символов). При смене кода пользователи введут его при следующем входе.</p>
      <PinInput pin={pin} setPin={setPin} disabled={busy} label="Новый ПИН-код" />
      <div className="pin-actions">
        <button className="pin-primary" disabled={busy || !validPin(pin)} type="submit">{busy ? 'Сохраняем…' : enabled ? 'Сменить код' : 'Установить код'}</button>
        <button className="pin-secondary" disabled={busy || enabled === false} type="button" onClick={() => void save(false)}>Отключить</button>
      </div>
      {note && <p role="status">{note}</p>}
    </form>
  );
}

export function Gate({ children, initialLoading }: { children: ReactNode; initialLoading?: ReactNode }): JSX.Element {
  const [access, setAccess] = useState<Access>('checking');
  const [pin, setPin] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const generation = useRef(0);

  const verify = async (u: User, current: number): Promise<void> => {
    const vpnEpoch=beginLocalVpnGateVerification(u);
    const result = await checkAccess(u);
    if(current===generation.current&&auth.currentUser===u&&result==='open'&&vpnEpoch!==null)completeLocalVpnGateVerification(u,vpnEpoch);
    if (current === generation.current) setAccess(old=>old==='deleted'?'deleted':result);
  };
  useEffect(() => {
    // Это счётчик запросов, не DOM-узел: фиксируем сам объект ref для cleanup.
    const epoch = generation;
    const off = onAuthStateChanged(auth, (u) => {
      const current = ++epoch.current;
      resetLocalVpnAccountAccess();
      if(u&&isOwner(u)){const vpnEpoch=beginLocalVpnGateVerification(u);if(vpnEpoch!==null)completeLocalVpnGateVerification(u,vpnEpoch);}
      setUser(u);
      setPin('');
      setNote('');
      setBusy(false);
      const proceed=()=>{if(current!==epoch.current)return;setAccess(u&&!isOwner(u)?'checking':'open');if(u&&!isOwner(u))void verify(u,current);};
      if(window.timor?.assistant){setAccess('checking');void resetLocalAssistantAccount().then(proceed);}else proceed();
    });
    return () => { ++epoch.current; off(); };
  }, []);
  useEffect(()=>{
    if(!user||isOwner(user))return;
    return onValue(ref(rtdb,`deletedAccounts/${user.uid}`),s=>{
      if(s.val()===true){resetLocalVpnAccountAccess();void resetLocalAssistantAccount();++generation.current;setAccess('deleted');setPin('');setBusy(false)}
    },()=>undefined);
  },[user]);

  const enter = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!user || busy) return;
    if (!validPin(pin)) { setNote('Введите от 6 до 20 символов.'); return; }
    const current = generation.current;
    setBusy(true);
    setNote('');
    try {
      await withTimeout(set(ref(rtdb, `gate/ok/${user.uid}`), pin));
      await withTimeout(setDoc(doc(db, 'gateOk', user.uid), { pin }));
      if (current === generation.current) {
        if(auth.currentUser===user){const vpnEpoch=beginLocalVpnGateVerification(user);if(vpnEpoch!==null)completeLocalVpnGateVerification(user,vpnEpoch);}
        setPin('');
        setAccess('open');
      }
    } catch (e) {
      if (current === generation.current) setNote(denied(e) ? 'Неверный ПИН-код или код был изменён.' : 'Нет связи с Firebase. Попробуйте ещё раз.');
    } finally {
      if (current === generation.current) setBusy(false);
    }
  };

  if (access === 'checking' && !user && initialLoading) return <>{initialLoading}</>;
  if (access === 'open') return <>{children}</>;
  return (
    <div className="pin-gate">
      <form className="pin-card" onSubmit={(e) => void enter(e)}>
        <span className="pin-icon"><LockKeyhole size={28} /></span>
        <h1>{access === 'deleted'?'Аккаунт удалён':access === 'locked' ? 'Введите ПИН-код' : access === 'error' ? 'Нет связи' : 'Проверяем доступ'}</h1>
        <p>{access === 'deleted'?'Доступ к этой учётной записи закрыт администратором.':access === 'locked' ? 'Код доступа можно получить у администратора.' : access === 'error' ? 'Не удалось проверить доступ. Проверьте подключение к интернету.' : 'Подключаемся к серверу…'}</p>
        {access === 'locked' && <>
          <PinInput pin={pin} setPin={setPin} autoFocus disabled={busy} />
          <button type="submit" className="pin-primary" disabled={busy || !validPin(pin)}>{busy ? 'Проверяем…' : 'Войти'}</button>
        </>}
        {access === 'error' && <button type="button" className="pin-primary" onClick={() => {
          if (user) { setAccess('checking'); void verify(user, generation.current); }
        }}>Повторить</button>}
        {note && <p className="pin-error" role="alert">{note}</p>}
        {user && <button className="pin-secondary" type="button" onClick={() => {resetLocalVpnAccountAccess();void resetLocalAssistantAccount().then(()=>signOut(auth)).catch(() => setNote('Не удалось выйти.'));}}>Выйти из аккаунта</button>}
      </form>
    </div>
  );
}
