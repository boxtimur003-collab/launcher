import { getIdToken } from 'firebase/auth';
import { goOffline, goOnline, onValue, ref } from 'firebase/database';
import { disableNetwork, doc, enableNetwork, getDocFromServer } from 'firebase/firestore';
import { auth, db, rtdb } from './firebase';

/** Ждёт не дольше ms. Саму операцию не отменяет: Firebase может отправить её, когда связь вернётся. */
export function withTimeout<T>(p: Promise<T>, ms = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(
      () => reject(new Error('Firebase не отвечает. Проверьте подключение в настройках.')),
      ms,
    );
    p.then(resolve, reject).finally(() => clearTimeout(t));
  });
}

const rtdbConnected = (): Promise<void> =>
  new Promise((resolve) => {
    const off = onValue(ref(rtdb, '.info/connected'), (s) => {
      if (s.val() !== true) return;
      setTimeout(() => off());
      resolve();
    });
  });

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

async function check(name: string, run: () => Promise<unknown>): Promise<Check> {
  const start = Date.now();
  try {
    await withTimeout(run());
    return { name, ok: true, detail: `${Date.now() - start} мс` };
  } catch (e) {
    const code = (e as { code?: string }).code;
    // отказ по правилам тоже ответ сервера: связь есть
    if (code === 'permission-denied') return { name, ok: true, detail: `${Date.now() - start} мс` };
    return { name, ok: false, detail: code ?? 'нет ответа' };
  }
}

export function checkFirebase(): Promise<Check[]> {
  const user = auth.currentUser;
  return Promise.all([
    check('Вход в аккаунт', () => (user ? getIdToken(user, true) : Promise.reject(new Error()))),
    check('Профили и друзья', () => getDocFromServer(doc(db, 'users', user?.uid ?? '-'))),
    check('Сообщения и звонки', rtdbConnected),
  ]);
}

export async function reconnect(): Promise<void> {
  goOffline(rtdb);
  goOnline(rtdb);
  await withTimeout(disableNetwork(db).then(() => enableNetwork(db)));
}

// если связь с базой пропала надолго, пробуем подключиться заново
let retry: ReturnType<typeof setInterval> | undefined;
onValue(ref(rtdb, '.info/connected'), (s) => {
  clearInterval(retry);
  if (s.val() !== true) retry = setInterval(() => void reconnect().catch(() => undefined), 30000);
});
