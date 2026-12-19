/**
 * Статистика игры. Пока игра запущена и вы вошли в аккаунт, лаунчер раз в пару минут пишет в базу
 * время игры: общий счётчик часов (его видят все) и журнал сессий (читает только создатель).
 * В журнале: кто, когда, сколько и в какую сборку (версия игры и загрузчик). Серверов, миров, чатов и IP нет.
 * Об этом честно сказано в настройках.
 */
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { increment, onValue, push, ref, update } from 'firebase/database';
import { useLauncher } from '../store';
import { useSocial } from './SocialProvider';
import { rtdb } from './firebase';
import { formatHours, sumSeconds, type UserStat } from '../../shared/stats';

const FLUSH_MS = 120_000;

interface Active {
  sid: string;
  start: number;
  flushed: number;
  game: string;
}

interface StatsCtx {
  users: Record<string, UserStat>;
  totalSeconds: number;
}
const Ctx = createContext<StatsCtx>({ users: {}, totalSeconds: 0 });
export const useStats = (): StatsCtx => useContext(Ctx);

export function StatsProvider(props: { children: React.ReactNode }): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const uid = S.uid;
  const ready = S.status === 'ready';
  const [users, setUsers] = useState<Record<string, UserStat>>({});
  const active = useRef(new Map<string, Active>());
  const latest = useRef({ L, S });
  latest.current = { L, S };

  // общий счётчик: сумма по всем игрокам
  useEffect(() => {
    if (!uid || !ready) return;
    return onValue(
      ref(rtdb, 'stats/users'),
      (snap) => setUsers((snap.val() as Record<string, UserStat> | null) ?? {}),
      () => undefined,
    );
  }, [uid, ready]);

  // запись: на каждую запущенную сборку своя сессия
  useEffect(() => {
    if (!uid || !ready) return;
    const flush = (id: string, a: Active, final: boolean): void => {
      const now = Date.now();
      // не больше 6 часов за раз (правила базы режут больше)
      const delta = Math.min(Math.max(0, Math.round((now - a.flushed) / 1000)), 21_600);
      a.flushed = now;
      const { S: social, L: launcher } = latest.current;
      void update(ref(rtdb), {
        [`sessions/${uid}/${a.sid}/end`]: now,
        [`stats/users/${uid}/seconds`]: increment(delta),
        [`stats/users/${uid}/name`]: social.name.slice(0, 32),
        [`stats/users/${uid}/last`]: now,
        [`sessions/${uid}/${a.sid}/nick`]: (launcher.settings?.nickname ?? '').slice(0, 16) || null,
      }).catch(() => undefined);
      if (final) active.current.delete(id);
    };

    const tick = (): void => {
      const { L: launcher, S: social } = latest.current;
      // закрылись
      for (const [id, a] of [...active.current]) {
        if (!launcher.running.has(id)) flush(id, a, true);
      }
      // запустились
      for (const id of launcher.running) {
        if (active.current.has(id)) continue;
        const inst = launcher.instances.find((i) => i.id === id);
        const sid = push(ref(rtdb, `sessions/${uid}`)).key;
        if (!inst || !sid) continue;
        const now = Date.now();
        const game = `${inst.loader} ${inst.mcVersion}`.slice(0, 80);
        active.current.set(id, { sid, start: now, flushed: now, game });
        void update(ref(rtdb), {
          [`sessions/${uid}/${sid}`]: {
            start: now,
            end: now,
            name: social.name.slice(0, 32),
            game,
          },
        }).catch(() => undefined);
      }
    };
    tick();
    const t1 = window.setInterval(tick, 5_000);
    const t2 = window.setInterval(() => {
      for (const [id, a] of active.current) flush(id, a, false);
    }, FLUSH_MS);
    return () => {
      clearInterval(t1);
      clearInterval(t2);
    };
  }, [uid, ready]);

  const total = sumSeconds(users);
  return (
    <Ctx.Provider value={{ users, totalSeconds: total }}>
      {props.children}
      {uid && ready && (
        <div
          className="hours-corner"
          title="Сколько часов в Minecraft отыграли все пользователи лаунчера"
        >
          Все вместе отыграли: <b>{formatHours(total)}</b>
        </div>
      )}
    </Ctx.Provider>
  );
}
