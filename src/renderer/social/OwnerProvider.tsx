/**
 * «Шутки создателя»: слушает узел `owner` и показывает короны, титулы, объявление и события.
 * Всё это только картинка на экране: ничего не запускается и не меняется на компьютере.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onValue, ref, remove, set } from 'firebase/database';
import { Megaphone, X } from 'lucide-react';
import { useLauncher } from '../store';
import { useSocial } from './SocialProvider';
import { useTurn } from './TurnProvider';
import { rtdb } from './firebase';
import { OwnerFx } from '../components/OwnerFx';
import { StyleFx } from '../components/StyleFx';
import { useFxSpeed, useHasChatFxSurface, useInitializeChatPreferences, useFxEconomy } from '../bubblePreference';
import { useDecorationKind } from '../components/DecorationSettings';
import { useLandscapeRuntime } from '../liveLandscape';
import {
  emptyOwner,
  isAnnounceFresh,
  isEventFresh,
  parseNickStyle,
  parseNickStyles,
  parseOwner,
  type OwnerNickStyle,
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
  /** Стиль ника игрока: свой выбор, а у создателя ещё и прежний общий стиль. */
  styleOf(uid: string): OwnerNickStyle | null;
  /**
   * Применить свой стиль ника. Сразу виден у вас, а друзьям уходит через базу. Если правила базы
   * не обновлены, стиль остаётся у вас и возвращается `'local'`.
   */
  setMyStyle(style: OwnerNickStyle | null): Promise<'saved' | 'local'>;
}

const Ctx = createContext<OwnerCtx>({
  data: emptyOwner(),
  tagOf: () => null,
  preview: () => undefined,
  styleOf: () => null,
  setMyStyle: () => Promise.resolve('local'),
});

export const useOwner = (): OwnerCtx => useContext(Ctx);

const DISMISSED_KEY = 'timor.owner.announce';
const NICK_KEY = 'timor.owner.nick';
const MY_NICK_KEY = 'timor.nick.self';

function readMine(): OwnerNickStyle | null {
  try {
    return parseNickStyle(JSON.parse(localStorage.getItem(MY_NICK_KEY) ?? 'null'));
  } catch {
    return null;
  }
}
function saveMine(n: OwnerNickStyle | null): void {
  try {
    if (n) localStorage.setItem(MY_NICK_KEY, JSON.stringify(n));
    else localStorage.removeItem(MY_NICK_KEY);
  } catch {
    // без хранилища стиль просто не переживёт перезапуск
  }
}

/** Последний стиль ника создателя: показываем сразу, не дожидаясь базы и не завися от того, кто в сети. */
function readNick(): OwnerData['nickStyle'] {
  try {
    const v = parseOwner({ nickStyle: JSON.parse(localStorage.getItem(NICK_KEY) ?? 'null') });
    return v.nickStyle;
  } catch {
    return null;
  }
}
function saveNick(n: OwnerData['nickStyle']): void {
  try {
    if (n) localStorage.setItem(NICK_KEY, JSON.stringify(n));
    else localStorage.removeItem(NICK_KEY);
  } catch {
    // без хранилища просто ждём базу
  }
}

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
  const T = useTurn();
  const uid = S.uid;
  const isAdmin = T.isAdmin;
  const on = Boolean(uid);

  const [data, setData] = useState<OwnerData>(() => ({ ...emptyOwner(), nickStyle: readNick() }));
  const [styles, setStyles] = useState<Record<string, OwnerNickStyle>>({});
  const [mine, setMine] = useState<OwnerNickStyle | null>(readMine);
  const [fx, setFx] = useState<{ kind: EventKind; id: number } | null>(null);
  const [dismissed, setDismissed] = useState(readDismissed);
  const offset = useRef(0);
  const handled = useRef<number | null>(null);

  useEffect(() => {
    if (!on) {
      setData({ ...emptyOwner(), nickStyle: readNick() });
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
    const unsubStyles = onValue(
      ref(rtdb, 'nickStyles'),
      (snap) => setStyles(parseNickStyles(snap.val())),
      () => undefined,
    );
    const unsub = onValue(
      ref(rtdb, 'owner'),
      (snap) => {
        const next = parseOwner(snap.val());
        saveNick(next.nickStyle);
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
      unsubStyles();
      unsub();
    };
  }, [on]);

  // корона рисуется по uid из базы: создатель записывает его сам, как только вошёл (не только из настроек)
  useEffect(() => {
    if (isAdmin && uid && data.uid !== uid) {
      void set(ref(rtdb, 'owner/uid'), uid).catch(() => undefined);
    }
  }, [isAdmin, uid, data.uid]);

  const value = useMemo<OwnerCtx>(
    () => ({
      data,
      tagOf(id) {
        if (!on) return null;
        // у самого создателя корона есть всегда, даже пока uid ещё не записался в базу
        const crown = data.uid === id || (isAdmin && uid === id);
        const title = data.titles[id] ?? null;
        return crown || title ? { crown, title } : null;
      },
      preview(kind) {
        setFx({ kind, id: Date.now() });
      },
      styleOf(id) {
        if (!id) return null;
        // свой стиль берём с диска: он виден сразу, даже если база ещё не ответила или не пускает запись
        if (id === uid && mine) return mine;
        const own = styles[id];
        if (own) return own;
        return data.uid === id ? data.nickStyle : null;
      },
      async setMyStyle(style) {
        saveMine(style);
        setMine(style);
        if (!uid) return 'local';
        try {
          if (style) await set(ref(rtdb, `nickStyles/${uid}`), style);
          else await remove(ref(rtdb, `nickStyles/${uid}`));
          // у создателя дублируем в прежний узел: у друзей на старых версиях лаунчера цвет тоже виден
          if (isAdmin) {
            if (style) await set(ref(rtdb, 'owner/nickStyle'), style).catch(() => undefined);
            else await remove(ref(rtdb, 'owner/nickStyle')).catch(() => undefined);
          }
          return 'saved';
        } catch {
          return 'local';
        }
      },
    }),
    [data, on, isAdmin, uid, styles, mine],
  );

  // «тема для всех» отключена: оформление каждый выбирает себе сам
  const style = L.settings?.style ?? 'classic';
  useInitializeChatPreferences(L.settings?.style);
  useEffect(() => {
    document.documentElement.dataset.style = style;
  }, [style]);
  const fxKind = useDecorationKind(style);
  const [effectSpeed] = useFxSpeed(style);
  const chatFx=useHasChatFxSurface();
  const [landscapeEconomy] = useFxEconomy();
  const landscapeSelected = useLandscapeRuntime(landscapeEconomy, chatFx);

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
      {fxKind && !chatFx && !landscapeSelected && <StyleFx kind={fxKind} speed={effectSpeed} />}
      {fx && <OwnerFx key={fx.id} kind={fx.kind} onDone={() => setFx(null)} />}
      {props.children}
    </Ctx.Provider>
  );
}
