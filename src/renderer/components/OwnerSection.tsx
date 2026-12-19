/**
 * Раздел настроек «Шутки создателя». Виден только создателю с подтверждённой почтой; запись в базу
 * всё равно разрешают только правила Realtime Database, так что это лишь удобство.
 */
import { useEffect, useState } from 'react';
import { get, limitToLast, query, ref, remove, serverTimestamp, set } from 'firebase/database';
import { useLauncher } from '../store';
import { useSocial } from '../social/SocialProvider';
import { useTurn } from '../social/TurnProvider';
import { useOwner } from '../social/OwnerProvider';
import { useStats } from '../social/StatsProvider';
import { STYLES } from '../../shared/styles';
import { formatDuration, formatHours } from '../../shared/stats';
import { rtdb } from '../social/firebase';
import { socialError } from '../social/errors';
import type { StyleName } from '../../shared/types';
import {
  ANNOUNCE_MAX,
  EVENT_KINDS,
  EVENT_LABEL,
  NICK_ANIMS,
  NICK_ANIM_LABEL,
  THEME_MAX_MS,
  type NickAnim,
  TITLE_MAX,
  cleanTitle,
  type EventKind,
} from '../../shared/owner';

export function OwnerSection(): JSX.Element | null {
  const L = useLauncher();
  const S = useSocial();
  const T = useTurn();
  const O = useOwner();
  const [friend, setFriend] = useState('');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [cool, setCool] = useState(false);
  const [color, setColor] = useState(O.data.nickStyle?.color ?? '#ffc94d');
  const [anim, setAnim] = useState<NickAnim>(O.data.nickStyle?.anim ?? 'rainbow');
  const [themeStyle, setThemeStyle] = useState<StyleName>('neon');
  const [hours, setHours] = useState(3);

  const friends = S.friends.filter((f) => f.state === 'friend');
  const target = friend || S.uid || '';
  const uid = S.uid;
  const isAdmin = T.isAdmin;

  // корона рисуется по uid, записанному в базе: создатель записывает его сам
  useEffect(() => {
    if (isAdmin && uid && O.data.uid !== uid) {
      void set(ref(rtdb, 'owner/uid'), uid).catch(() => undefined);
    }
  }, [isAdmin, uid, O.data.uid]);

  if (!isAdmin || !uid) return null;

  const run = async (fn: () => Promise<unknown>, ok: string): Promise<void> => {
    setBusy(true);
    try {
      await fn();
      L.toast('success', ok);
    } catch (e) {
      L.toast('error', socialError(e));
    }
    setBusy(false);
  };

  const pickCape = async (slot: 'all' | 'owner'): Promise<void> => {
    const nick = L.settings?.nickname ?? '';
    if (slot === 'owner' && !/^[A-Za-z0-9_]{3,16}$/.test(nick)) {
      return void L.toast('error', 'Ник должен быть из 3–16 латинских букв, цифр и «_».');
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const rd = new FileReader();
      rd.onload = () => {
        const url = String(rd.result);
        const img = new Image();
        img.onload = () => {
          const b64 = url.slice(url.indexOf(',') + 1);
          if (img.naturalWidth !== 64 || img.naturalHeight !== 32 || b64.length > 29_000) {
            return L.toast('error', 'Нужен PNG ровно 64×32 и не больше ~20 КБ.');
          }
          void run(
            () =>
              set(ref(rtdb, `capes/${slot}`), slot === 'all' ? { png: b64 } : { png: b64, nick }),
            slot === 'all'
              ? 'Общий плащ загружен: у игроков появится при следующем запуске игры.'
              : 'Ваш плащ загружен.',
          );
        };
        img.onerror = () => L.toast('error', 'Не удалось прочитать PNG.');
        img.src = url;
      };
      rd.readAsDataURL(file);
    };
    input.click();
  };

  const fire = (kind: EventKind): void => {
    setCool(true);
    setTimeout(() => setCool(false), 6_000);
    void run(
      () => set(ref(rtdb, 'owner/event'), { kind, at: serverTimestamp() }),
      `«${EVENT_LABEL[kind]}» отправлено всем, кто в сети.`,
    );
  };

  return (
    <section className="card">
      <h2>Шутки создателя</h2>
      <p className="muted small">
        Видят только те, у кого включён тумблер «Шутки и объявления создателя». Ничего не
        запускается на чужом компьютере: это только картинка и короткий звук.
      </p>

      <h3 className="owner-h">События на экране</h3>
      <div className="row wrap">
        {EVENT_KINDS.map((k) => (
          <button key={k} className="btn" disabled={busy || cool} onClick={() => fire(k)}>
            {EVENT_LABEL[k]}
          </button>
        ))}
      </div>
      <div className="row wrap">
        {EVENT_KINDS.map((k) => (
          <button key={k} className="btn ghost small" onClick={() => O.preview(k)}>
            Показать у себя: {EVENT_LABEL[k]}
          </button>
        ))}
      </div>

      <h3 className="owner-h">Мой ник</h3>
      <div className="row wrap">
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        <select value={anim} onChange={(e) => setAnim(e.target.value as NickAnim)}>
          {NICK_ANIMS.map((a) => (
            <option key={a} value={a}>
              {NICK_ANIM_LABEL[a]}
            </option>
          ))}
        </select>
        <button
          className="btn primary"
          disabled={busy}
          onClick={() =>
            void run(
              () => set(ref(rtdb, 'owner/nickStyle'), { color, anim }),
              'Ник обновлён у всех.',
            )
          }
        >
          Применить
        </button>
      </div>

      <h3 className="owner-h">Тема для всех</h3>
      <div className="row wrap">
        <select value={themeStyle} onChange={(e) => setThemeStyle(e.target.value as StyleName)}>
          {STYLES.filter((x) => x.id !== 'classic').map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
        <select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
          {[1, 3, 12, 24, 72].map((h) => (
            <option key={h} value={h}>
              {h} ч
            </option>
          ))}
        </select>
        <button
          className="btn primary"
          disabled={busy}
          onClick={() =>
            void run(
              () =>
                set(ref(rtdb, 'owner/theme'), {
                  style: themeStyle,
                  until: Math.min(
                    Date.now() + hours * 3_600_000,
                    Date.now() + THEME_MAX_MS - 60_000,
                  ),
                  at: serverTimestamp(),
                }),
              'Тема включена у всех. Каждый может вернуть свою кнопкой.',
            )
          }
        >
          Включить
        </button>
        <button
          className="btn"
          disabled={busy || !O.data.theme}
          onClick={() =>
            void run(() => remove(ref(rtdb, 'owner/theme')), 'Тема от создателя снята.')
          }
        >
          Снять
        </button>
      </div>

      <h3 className="owner-h">Плащ</h3>
      <p className="muted small">
        PNG 64×32. «Общий» получают все, у кого есть лаунчер; «мой» только вы (по нику «
        {L.settings?.nickname}»). Виден в игре со сборками на Fabric, Forge, Quilt и NeoForge.
      </p>
      <div className="row wrap">
        <button className="btn" disabled={busy} onClick={() => void pickCape('all')}>
          Загрузить общий
        </button>
        <button className="btn" disabled={busy} onClick={() => void pickCape('owner')}>
          Загрузить мой
        </button>
        <button
          className="btn ghost"
          disabled={busy}
          onClick={() => void run(() => remove(ref(rtdb, 'capes/all')), 'Общий плащ убран.')}
        >
          Убрать общий
        </button>
        <button
          className="btn ghost"
          disabled={busy}
          onClick={() => void run(() => remove(ref(rtdb, 'capes/owner')), 'Мой плащ убран.')}
        >
          Убрать мой
        </button>
      </div>

      <h3 className="owner-h">Скрытый режим</h3>
      <label className="check">
        <input
          type="checkbox"
          checked={L.settings?.ownerHidden === true}
          onChange={(e) => void L.updateSettings({ ownerHidden: e.target.checked })}
        />
        Друзья видят меня не в сети (я их вижу как обычно)
      </label>

      <Report />

      <h3 className="owner-h">Титул другу</h3>
      <div className="row wrap">
        <select value={friend} onChange={(e) => setFriend(e.target.value)}>
          <option value="">Себе</option>
          {friends.map((f) => (
            <option key={f.otherUid} value={f.otherUid}>
              {f.name}
            </option>
          ))}
        </select>
        <input
          className="grow"
          value={title}
          maxLength={TITLE_MAX}
          placeholder="Например: Главный строитель"
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="row wrap">
        <button
          className="btn primary"
          disabled={busy || !cleanTitle(title)}
          onClick={() =>
            void run(async () => {
              await set(ref(rtdb, `owner/titles/${target}`), cleanTitle(title));
              setTitle('');
            }, 'Титул выдан.')
          }
        >
          Выдать
        </button>
        <button
          className="btn"
          disabled={busy || !O.data.titles[target]}
          onClick={() => void run(() => remove(ref(rtdb, `owner/titles/${target}`)), 'Титул снят.')}
        >
          Снять
        </button>
      </div>

      <h3 className="owner-h">Объявление</h3>
      <input
        value={text}
        maxLength={ANNOUNCE_MAX}
        placeholder="Что сообщить всем"
        onChange={(e) => setText(e.target.value)}
      />
      <div className="row wrap">
        <button
          className="btn primary"
          disabled={busy || !text.trim()}
          onClick={() =>
            void run(async () => {
              await set(ref(rtdb, 'owner/announce'), {
                text: text.trim(),
                at: serverTimestamp(),
              });
              setText('');
            }, 'Объявление отправлено.')
          }
        >
          Отправить
        </button>
        <button
          className="btn"
          disabled={busy || !O.data.announce}
          onClick={() => void run(() => remove(ref(rtdb, 'owner/announce')), 'Объявление убрано.')}
        >
          Убрать
        </button>
      </div>
    </section>
  );
}

interface Sess {
  start: number;
  end: number;
  name: string;
  nick?: string;
  game: string;
}

/** Кто, когда и во что играл. Читать журнал может только создатель (правила базы). */
function Report(): JSX.Element {
  const { users, totalSeconds } = useStats();
  const [open, setOpen] = useState<string | null>(null);
  const [rows, setRows] = useState<Sess[]>([]);
  const [err, setErr] = useState('');

  const list = Object.entries(users).sort((a, b) => (b[1].last ?? 0) - (a[1].last ?? 0));

  const show = (id: string): void => {
    if (open === id) return setOpen(null);
    setOpen(id);
    setRows([]);
    setErr('');
    void get(query(ref(rtdb, `sessions/${id}`), limitToLast(100)))
      .then((snap) => {
        const v = (snap.val() as Record<string, Sess> | null) ?? {};
        setRows(Object.values(v).sort((a, b) => b.start - a.start));
      })
      .catch((e) => setErr(socialError(e)));
  };

  const fmt = (t: number): string =>
    new Date(t).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <>
      <h3 className="owner-h">Отчётность: {formatHours(totalSeconds)} всего</h3>
      <table className="rep">
        <thead>
          <tr>
            <th>Игрок</th>
            <th>Всего</th>
            <th>Последний раз</th>
          </tr>
        </thead>
        <tbody>
          {list.map(([id, u]) => (
            <tr key={id} className="pick" onClick={() => show(id)}>
              <td>{u.name || id.slice(0, 6)}</td>
              <td>{formatHours(u.seconds)}</td>
              <td>{u.last ? fmt(u.last) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {open && (
        <div className="rep-sessions">
          {err && <p className="muted small">{err}</p>}
          <table className="rep">
            <thead>
              <tr>
                <th>Начало</th>
                <th>Длительность</th>
                <th>Во что</th>
                <th>Ник</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>{fmt(r.start)}</td>
                  <td>{formatDuration(r.end - r.start)}</td>
                  <td>{r.game}</td>
                  <td>{r.nick ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
