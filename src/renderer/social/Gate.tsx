import { useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { get, ref, set } from 'firebase/database';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db, rtdb } from './firebase';

const isOwner = (u: User): boolean => u.email === 'boxtimur003@gmail.com' && u.emailVerified;
const box = { position: 'fixed', inset: 0, zIndex: 99999, display: 'grid', placeContent: 'center', gap: 12, background: '#1a1f3c', color: '#fff', textAlign: 'center' } as const;

/** Настройка ПИН-кода, видна только админу. Пустое поле выключает проверку. */
export function GatePin(): JSX.Element | null {
  const [pin, setPin] = useState('');
  const [note, setNote] = useState('');
  const u = auth.currentUser;
  if (!u || !isOwner(u)) return null;
  const save = async (): Promise<void> => {
    const on = pin.length > 0;
    if (on && (pin.length < 6 || pin.length > 20)) return setNote('От 6 до 20 символов.');
    try {
      await setDoc(doc(db, 'gate', 'main'), on ? { on, pin } : { on });
      if (on) await set(ref(rtdb, 'gate/pin'), pin);
      await set(ref(rtdb, 'gate/on'), on);
      setNote(on ? 'ПИН сохранён.' : 'ПИН выключен.');
    } catch {
      setNote('Не сохранилось. Загружены ли новые правила?');
    }
  };
  return (
    <div>
      <b>ПИН-код для входа</b>
      <input value={pin} maxLength={20} placeholder="Новый ПИН (пусто = выключить)" onChange={(e) => setPin(e.target.value)} />
      <button onClick={() => void save()}>Сохранить</button> <small>{note}</small>
    </div>
  );
}

export function Gate({ children, floating }: { children: ReactNode; floating?: boolean }): JSX.Element {
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState('');
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setUser(u);
        setLocked(false);
        if (!u) return;
        void get(ref(rtdb, 'gate/on')).then(async (s) => {
          if (s.val() !== true) return;
          await get(ref(rtdb, 'gate/probe')).catch(() => setLocked(true));
        }, () => undefined);
      }),
    [],
  );
  const enter = async (): Promise<void> => {
    if (!user) return;
    try {
      await set(ref(rtdb, `gate/ok/${user.uid}`), pin);
      await setDoc(doc(db, 'gateOk', user.uid), { pin });
      location.reload();
    } catch {
      setNote('Неверный ПИН-код.');
    }
  };
  return (
    <>
      {children}
      {locked && (
        <div style={box}>
          <b>Введите ПИН-код админа</b>
          <input type="password" value={pin} maxLength={20} onChange={(e) => setPin(e.target.value)} />
          <button onClick={() => void enter()}>Войти</button>
          <button onClick={() => void signOut(auth)}>Выйти из аккаунта</button>
          <small>{note}</small>
        </div>
      )}
      {floating && user && isOwner(user) && (
        <div style={{ position: 'fixed', left: 8, bottom: 80, zIndex: 9999 }}>
          <button onClick={() => setOpen(!open)}>ПИН</button>
          {open && <GatePin />}
        </div>
      )}
    </>
  );
}
