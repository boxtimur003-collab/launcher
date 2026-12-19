/**
 * «Шутки создателя»: слушает узел `owner` и показывает короны, титулы, объявление и события.
 * Всё это только картинка на экране: ничего не запускается и не меняется на компьютере.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { Megaphone, X } from 'lucide-react';
import { useLauncher } from '../store';
import { useSocial } from './SocialProvider';
import { rtdb } from './firebase';
import { OwnerFx } from '../components/OwnerFx';
import { StyleFx } from '../components/StyleFx';
import { styleFx } from '../../shared/styles';
import {
  emptyOwner,
  isAnnounceFresh,
  isThemeActive,
  isEventFresh,
  parseOwner,
  type EventKind,
  type OwnerData,
} from '../../shared/owner';

export interface OwnerTagInfo {
  crown: boolean;
  title: string | null;
}

interface OwnerCtx {
  data: OwnerData;
  tagOf(uid: string): OwnerTagInfo | null;
  /** Показать событие у себя (для предпросмотра в панели создателя). */
  preview(kind: EventKind): void;
}

const Ctx = createContext<OwnerCtx>({
  data: emptyOwner(),
  tagOf: () => null,
  preview: () => undefined,
});

export const useOwner = (): OwnerCtx => useContext(Ctx);

const DISMISSED_KEY = 'timor.owner.announce';

function readDismissed(): number {
  try {
    return Number(localStorage.getItem(DISMISSED_KEY) ?? 0);
  } catch {
    return 0;
  }
}

export function OwnerProvider(props: { children: React.ReactNode }): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const uid = S.uid;
  const on = Boolean(uid);

  const [data, setData] = useState<OwnerData>(emptyOwner);
  const [fx, setFx] = useState<{ kind: EventKind; id: number } | null>(null);
  const [dismissed, setDismissed] = useState(readDismissed);
  const offset = useRef(0);
  const handled = useRef<number | null>(null);
  /** Тему от создателя можно вернуть на свою: запоминаем, какую именно отключили. */
  const [themeOff, setThemeOff] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!on) {
      setData(emptyOwner());
      handled.current = null;
      return;
    }
    const offUnsub = onValue(
      ref(rtdb, '.info/serverTimeOffset'),
      (s) => {
        offset.current = Number(s.val() ?? 0) || 0;
      },
      () => undefined,
    );
    const unsub = onValue(
      ref(rtdb, 'owner'),
      (snap) => {
        const next = parseOwner(snap.val());
        setData(next);
        const e = next.event;
        if (!e || handled.current === e.at) return;
        handled.current = e.at;
        if (isEventFresh(e, Date.now(), offset.current)) {
          setFx({ kind: e.kind, id: e.at });
        }
      },
      () => undefined,
    );
    return () => {
      offUnsub();
      unsub();
    };
  }, [on]);

  const value = useMemo<OwnerCtx>(
    () => ({
      data,
      tagOf(id) {
        if (!on) return null;
        const crown = data.uid === id;
        const title = data.titles[id] ?? null;
        return crown || title ? { crown, title } : null;
      },
      preview(kind) {
        setFx({ kind, id: Date.now() });
      },
    }),
    [data, on],
  );

  // тема от создателя истекает сама: перерисовываем в нужный момент
  useEffect(() => {
    const t = data.theme;
    if (!on || !t) return;
    const left = t.until - (Date.now() + offset.current);
    if (left <= 0) return;
    const id = window.setTimeout(() => setTick((n) => n + 1), Math.min(left + 500, 2_000_000_000));
    return () => clearTimeout(id);
  }, [data.theme, on]);

  const forced =
    on &&
    data.theme &&
    themeOff !== data.theme.at &&
    isThemeActive(data.theme, Date.now(), offset.current)
      ? data.theme
      : null;
  void tick;
  const style = forced?.style ?? L.settings?.style ?? 'classic';
  useEffect(() => {
    document.documentElement.dataset.style = style;
  }, [style]);
  const fxKind = styleFx(style);

  const a = on ? data.announce : null;
  const showAnnounce = a && a.at !== dismissed && isAnnounceFresh(a, Date.now(), offset.current);

  return (
    <Ctx.Provider value={value}>
      {showAnnounce && (
        <div className="owner-announce" role="status">
          <Megaphone size={16} />
          <span className="grow">{a.text}</span>
          <button
            className="icon-btn"
            title="Понятно"
            onClick={() => {
              setDismissed(a.at);
              try {
                localStorage.setItem(DISMISSED_KEY, String(a.at));
              } catch {
                // без хранилища баннер просто вернётся после перезапуска
              }
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {forced && (
        <div className="owner-announce theme-note" role="status">
          <span className="grow">
            Тема от создателя до{' '}
            {new Date(forced.until).toLocaleTimeString('ru-RU', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
          <button className="btn small" onClick={() => setThemeOff(forced.at)}>
            Вернуть свою
          </button>
        </div>
      )}
      {fxKind && <StyleFx kind={fxKind} />}
      {fx && <OwnerFx key={fx.id} kind={fx.kind} onDone={() => setFx(null)} />}
      {props.children}
    </Ctx.Provider>
  );
}
