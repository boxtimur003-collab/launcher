import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { MENU, type Activity, type JoinTarget } from '../shared/activity';
import type { ErrorOperation } from '../shared/errorReport';
import type {
  GameExitEvent,
  Instance,
  MrpackPreview,
  PrismScan,
  ProgressEvent,
  Settings,
} from '../shared/types';

export interface Toast {
  id: number;
  kind: 'info' | 'error' | 'success';
  text: string;
  operation?:ErrorOperation;
}

export type ModalName = 'create' | 'prism' | 'launchers' | 'mrpack' | 'nickname' | null;

export type Page =
  'home' | 'library' | 'modrinth' | 'friends' | 'groups' | 'skin' | 'settings' | 'about';

export interface Launcher {
  settings: Settings | null;
  instances: Instance[];
  selectedId: string | null;
  selected: Instance | null;
  running: Set<string>;
  tasks: ProgressEvent[];
  prism: PrismScan | null;
  online: boolean;
  page: Page;
  toasts: Toast[];
  crash: GameExitEvent | null;
  modal: ModalName;
  mrpackPreview: MrpackPreview | null;
  /** Catalog follows the active launcher instance. */
  modrinthTarget: string | null;
  /** Открытое окно настроек инстанса. */
  detailsId: string | null;
  openDetails: (id: string | null) => void;
  /** Вывод запущенных игр (последние строки). */
  logs: Record<string, string[]>;
  /** Где игрок в запущенной игре: меню, мир, сервер (по id инстанса). */
  activity: Record<string, Activity>;
  setPage: (p: Page) => void;
  setModal: (m: ModalName) => void;
  setPrism: (p: PrismScan | null) => void;
  select: (id: string) => void;
  refresh: () => Promise<void>;
  /** Перечитать настройки (например, после операций с группами) и список инстансов. */
  reloadSettings: () => Promise<void>;
  /** Открыть окно импорта .mrpack (без аргумента — сначала диалог выбора файла). */
  openMrpack: (file?: string) => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<boolean>;
  /** `join` — сразу зайти на сервер или в мир по сети. */
  play: (id?: string, join?: JoinTarget) => Promise<void>;
  stop: (id: string) => Promise<void>;
  toast: (kind: Toast['kind'], text: string, operation?:ErrorOperation) => void;
  dismissToast: (id:number)=>void;
  dismissTask: (key: string) => void;
  closeCrash: () => void;
  openMods: (instanceId: string) => void;
}

const Ctx = createContext<Launcher | null>(null);

export function useLauncher(): Launcher {
  const v = useContext(Ctx);
  if (!v) throw new Error('LauncherProvider отсутствует');
  return v;
}

export function LauncherProvider({ children }: { children: ReactNode }): JSX.Element {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [instances, setInstances] = useState<Instance[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [running, setRunning] = useState<Set<string>>(new Set());
  const [tasks, setTasks] = useState<ProgressEvent[]>([]);
  const [prism, setPrism] = useState<PrismScan | null>(null);
  const [online, setOnline] = useState<boolean>(navigator.onLine);
  const [page, setPage] = useState<Page>('home');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [crash, setCrash] = useState<GameExitEvent | null>(null);
  const [modal, setModal] = useState<ModalName>(null);
  const [mrpackPreview, setMrpackPreview] = useState<MrpackPreview | null>(null);

  const toastId = useRef(0);
  const [detailsId, openDetails] = useState<string | null>(null);
  const [logs, setLogs] = useState<Record<string, string[]>>({});
  const [activity, setActivity] = useState<Record<string, Activity>>({});

  const toast = useCallback((kind: Toast['kind'], text: string, operation?:ErrorOperation) => {
    const id = ++toastId.current;
    setToasts((t) => {
      if(kind==='error'){
        if(t.some(x=>x.kind==='error'&&x.text===text&&x.operation===operation))return t;
        // Keep at most five outstanding errors for review; newer errors never accumulate unboundedly.
        const errors=t.filter(x=>x.kind==='error').slice(-4);
        return [...t.filter(x=>x.kind!=='error'),...errors,{id,kind,text,operation}];
      }
      return [...t,{id,kind,text}];
    });
    window.setTimeout(()=>setToasts(t=>t.filter(x=>x.id!==id)),kind==='error'?60000:4500);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const list = await window.timor.instances.list();
      setInstances(list);
      setSelectedId((cur) => (cur && list.some((i) => i.id === cur) ? cur : (list[0]?.id ?? null)));
    } catch (e) {
      toast('error', (e as Error).message);
    }
  }, [toast]);

  const reloadSettings = useCallback(async () => {
    try {
      setSettings(await window.timor.settings.get());
      await refresh();
    } catch (e) {
      toast('error', (e as Error).message);
    }
  }, [refresh, toast]);

  const openMrpack = useCallback(
    async (file?: string) => {
      try {
        const f = file ?? (await window.timor.mrpack.pick());
        if (!f) return;
        setMrpackPreview(await window.timor.mrpack.inspect(f));
        setModal('mrpack');
      } catch (e) {
        toast('error', (e as Error).message, 'import');
      }
    },
    [toast],
  );

  // начальная загрузка
  useEffect(() => {
    void (async () => {
      try {
        const s = await window.timor.settings.get();
        setSettings(s);
        setSelectedId(s.lastInstanceId);
        await refresh();
        setRunning(new Set(await window.timor.instances.running()));
        const found = await window.timor.prism.detect();
        setPrism(found);
      } catch (e) {
        toast('error', (e as Error).message);
      }
    })();
  }, [refresh, toast]);

  // тема и акцент → <html>
  useEffect(() => {
    if (!settings) return;
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.dataset.accent = settings.accent;
  }, [settings]);

  useEffect(() => {
    const on = (): void => setOnline(true);
    const off = (): void => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  // события из main
  useEffect(() => {
    const offProgress = window.timor.on.progress((e) => {
      setTasks((prev) => {
        const i = prev.findIndex((t) => t.key === e.key);
        if (i === -1) return [...prev, e];
        const next = [...prev];
        next[i] = { ...e, percent: e.percent ?? prev[i]?.percent ?? null };
        return next;
      });
      if (e.status === 'done' || e.status === 'error') {
        void refresh();
        if (e.status === 'done') {
          window.setTimeout(
            () => setTasks((p) => p.filter((t) => !(t.key === e.key && t.status === 'done'))),
            5000,
          );
        }
      }
    });
    // игра пишет тысячи строк: копим и обновляем интерфейс пачками
    let pending: Record<string, string[]> = {};
    let flushTimer: number | null = null;
    const flush = (): void => {
      flushTimer = null;
      const batch = pending;
      pending = {};
      setLogs((l) => {
        const next = { ...l };
        for (const [id, lines] of Object.entries(batch)) {
          next[id] = [...(next[id] ?? []), ...lines].slice(-1000);
        }
        return next;
      });
    };
    const offStart = window.timor.on.gameStart((e) => {
      delete pending[e.instanceId];
      setRunning((r) => new Set(r).add(e.instanceId));
      setLogs((l) => ({ ...l, [e.instanceId]: [] }));
      setActivity((a) => ({ ...a, [e.instanceId]: { ...MENU, startedAt: e.startedAt ?? Date.now() } }));
    });
    const offActivity = window.timor.on.gameActivity((e) =>
      setActivity((a) => ({ ...a, [e.instanceId]: e.activity })),
    );
    const offLog = window.timor.on.gameLog((e) => {
      (pending[e.instanceId] ??= []).push(e.line);
      flushTimer ??= window.setTimeout(flush, 200);
    });
    const offExit = window.timor.on.gameExit((e) => {
      setActivity((a) => {
        const rest = { ...a };
        delete rest[e.instanceId];
        return rest;
      });
      setRunning((r) => {
        const n = new Set(r);
        n.delete(e.instanceId);
        return n;
      });
      if (e.phase==='preflight'||(e.code !== 0 && (e.code !== null || e.signal !== null))) setCrash(e);
      void refresh();
    });
    const offChanged = window.timor.on.instancesChanged(() => {
      void reloadSettings();
    });
    return () => {
      offProgress();
      offStart();
      offActivity();
      offLog();
      if (flushTimer !== null) window.clearTimeout(flushTimer);
      flush();
      offExit();
      offChanged();
    };
  }, [refresh, reloadSettings]);

  const select = useCallback((id: string) => {
    setSelectedId(id);
    void window.timor.settings
      .set({ lastInstanceId: id })
      .then(setSettings)
      .catch(() => undefined);
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<Settings>): Promise<boolean> => {
      try {
        const next = await window.timor.settings.set(patch);
        setSettings(next);
        if (patch.instancesDir !== undefined) await refresh();
        return true;
      } catch (e) {
        toast('error', (e as Error).message);
        return false;
      }
    },
    [refresh, toast],
  );

  const play = useCallback(
    async (id?: string, join?: JoinTarget) => {
      if (!settings?.nicknameConfigured) { setModal('nickname'); return; }
      const target = id ?? selectedId;
      if (!target) {
        setModal('create');
        return;
      }
      try {
        await window.timor.instances.launch(target, join);
      } catch (e) {
        toast('error', (e as Error).message, 'launch');
      }
    },
    [selectedId, settings?.nicknameConfigured, toast],
  );

  const stop = useCallback(
    async (id: string) => {
      try {
        await window.timor.instances.stop(id);
        toast('info', 'Закрываю игру. Если не закрылась — нажмите ещё раз.');
      } catch (e) {
        toast('error', (e as Error).message);
      }
    },
    [toast],
  );

  const value = useMemo<Launcher>(
    () => ({
      settings,
      instances,
      selectedId,
      selected: instances.find((i) => i.id === selectedId) ?? null,
      running,
      tasks,
      prism,
      online,
      page,
      toasts,
      crash,
      modal,
      mrpackPreview,
      modrinthTarget: selectedId,
      detailsId,
      openDetails,
      logs,
      activity,
      setPage,
      setModal,
      setPrism,
      select,
      refresh,
      reloadSettings,
      openMrpack,
      updateSettings,
      play,
      stop,
      toast,
      dismissToast: (id) => setToasts(t=>t.filter(x=>x.id!==id)),
      dismissTask: (key) => setTasks((p) => p.filter((t) => t.key !== key)),
      closeCrash: () => setCrash(null),
      openMods: (instanceId) => {
        select(instanceId);
        setPage('modrinth');
      },
    }),
    [
      settings,
      instances,
      selectedId,
      running,
      tasks,
      prism,
      online,
      page,
      toasts,
      crash,
      modal,
      mrpackPreview,
      detailsId,
      logs,
      activity,
      select,
      refresh,
      reloadSettings,
      openMrpack,
      updateSettings,
      play,
      stop,
      toast,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
