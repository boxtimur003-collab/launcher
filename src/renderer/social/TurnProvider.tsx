/**
 * Настройки TURN для звонков. Все вошедшие пользователи в реальном времени читают документ config/turn
 * из Firestore; применяются они при следующем звонке. Писать в него может только создатель лаунчера
 * (проверяют правила firebase/firestore.rules, проверка здесь нужна лишь для удобства).
 * Логин и пароль TURN нигде не пишутся в журнал.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { onIdTokenChanged, sendEmailVerification } from 'firebase/auth';
import { deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { socialError } from './errors';
import { resolveTurn, type TurnSource } from './ice';
import type { TurnServer } from '../../shared/turn';
import {
  isTurnAdmin,
  isTurnAdminEmail,
  parseTurnDoc,
  type TurnCloud,
} from '../../shared/turnConfig';

interface Account {
  uid: string;
  email: string | null;
  /** Берётся из токена, то есть ровно то, что увидят правила Firestore. */
  emailVerified: boolean;
}

interface Turn {
  /** Что действует при звонках прямо сейчас. */
  servers: TurnServer[];
  source: TurnSource;
  /** Документ config/turn как он лежит в базе; null — документа нет или он неверный. */
  cloud: TurnCloud | null;
  /** Документ config/turn существует в базе (даже если его содержимое неверно). */
  hasDoc: boolean;
  /** Ответ от Firestore уже получен. */
  loaded: boolean;
  /** Почему не удалось прочитать config/turn (например, правила ещё не опубликованы). */
  readError: string;
  account: Account | null;
  /** Почта создателя, но она не подтверждена: раздел показывает подсказку вместо формы. */
  needsVerify: boolean;
  isAdmin: boolean;
  publish(cfg: TurnServer): Promise<void>;
  /** Удаляет config/turn: у всех остаётся запасной вариант из turn.ts (по умолчанию только STUN). */
  disable(): Promise<void>;
  sendVerification(): Promise<void>;
  /** Перечитывает аккаунт и обновляет токен после подтверждения почты. */
  recheckEmail(): Promise<boolean>;
}

const Ctx = createContext<Turn | null>(null);

export function useTurn(): Turn {
  const v = useContext(Ctx);
  if (!v) throw new Error('useTurn вне TurnProvider');
  return v;
}

async function readAccount(user: NonNullable<typeof auth.currentUser>): Promise<Account> {
  const token = await user.getIdTokenResult();
  const email = typeof token.claims['email'] === 'string' ? token.claims['email'] : user.email;
  return { uid: user.uid, email, emailVerified: token.claims['email_verified'] === true };
}

export function TurnProvider({ children }: { children: ReactNode }): JSX.Element {
  const [account, setAccount] = useState<Account | null>(null);
  // undefined — ответа ещё нет, null — документа нет
  const [raw, setRaw] = useState<Record<string, unknown> | null | undefined>(undefined);
  const [readError, setReadError] = useState('');

  useEffect(
    () =>
      onIdTokenChanged(auth, (user) => {
        if (!user) {
          setAccount(null);
          return;
        }
        void readAccount(user)
          .then((a) => {
            if (auth.currentUser?.uid === a.uid) setAccount(a);
          })
          .catch(() => setAccount({ uid: user.uid, email: user.email, emailVerified: false }));
      }),
    [],
  );

  const uid = account?.uid ?? null;
  useEffect(() => {
    setRaw(undefined);
    setReadError('');
    if (!uid) return;
    return onSnapshot(
      doc(db, 'config', 'turn'),
      (snap) => {
        setReadError('');
        setRaw(snap.exists() ? (snap.data() as Record<string, unknown>) : null);
      },
      // не прочитали (правила не опубликованы, нет сети): звонки идут с запасным вариантом
      (e) => {
        setReadError(socialError(e));
        setRaw(null);
      },
    );
  }, [uid]);

  const value = useMemo<Turn>(() => {
    const resolved = resolveTurn(raw ?? null);
    const admin = isTurnAdmin(account?.email, account?.emailVerified);
    return {
      ...resolved,
      cloud: raw ? parseTurnDoc(raw) : null,
      hasDoc: Boolean(raw),
      loaded: raw !== undefined,
      readError,
      account,
      isAdmin: admin,
      needsVerify: isTurnAdminEmail(account?.email) && !admin,
      async publish(cfg) {
        const user = auth.currentUser;
        if (!user || !admin)
          throw new Error('Менять сеть звонков может только создатель лаунчера.');
        await setDoc(doc(db, 'config', 'turn'), {
          urls: cfg.urls,
          username: cfg.username,
          credential: cfg.credential,
          updatedAt: serverTimestamp(),
          updatedBy: user.uid,
        });
      },
      async disable() {
        if (!admin) throw new Error('Менять сеть звонков может только создатель лаунчера.');
        await deleteDoc(doc(db, 'config', 'turn'));
      },
      async sendVerification() {
        const user = auth.currentUser;
        if (!user) throw new Error('Войдите в аккаунт.');
        await sendEmailVerification(user);
      },
      async recheckEmail() {
        const user = auth.currentUser;
        if (!user) return false;
        await user.reload();
        // новый токен: правила Firestore смотрят на email_verified именно в нём
        await user.getIdToken(true);
        const next = await readAccount(user);
        setAccount(next);
        return isTurnAdmin(next.email, next.emailVerified);
      },
    };
  }, [raw, readError, account]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
