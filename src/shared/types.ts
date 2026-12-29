import type { Activity } from './activity';
import type { BuildArtworkId, BuildIconId } from './buildArtwork';
import type { CrashDiagnosis } from './crashDiagnosis';

export type Loader = 'vanilla' | 'fabric' | 'forge' | 'quilt' | 'neoforge';
export const LOADERS: Loader[] = ['vanilla', 'fabric', 'forge', 'quilt', 'neoforge'];
export const LOADER_LABEL: Record<Loader, string> = {
  vanilla: 'Vanilla',
  fabric: 'Fabric',
  forge: 'Forge',
  quilt: 'Quilt',
  neoforge: 'NeoForge',
};

export type ThemeName = 'dark' | 'light';
export type AccentName = 'green' | 'amber' | 'blue';
export type StyleName =
  | 'classic'
  | 'neon'
  | 'glass'
  | 'macos'
  | 'cyber'
  | 'autumn'
  | 'matrix'
  | 'winter'
  | 'anime'
  | 'minimal'
  | 'gradient'
  | 'bubbles';

export type LibSort = 'name' | 'lastPlayed' | 'version' | 'created';
export type LibSortDir = 'asc' | 'desc';
export const LIB_SORT_LABEL: Record<LibSort, string> = {
  name: 'По названию',
  lastPlayed: 'По дате запуска',
  version: 'По версии Minecraft',
  created: 'По дате создания',
};
export const MAX_GROUP_NAME = 40;

export interface TransferParts {
  controls: boolean;
  game: boolean;
  packs: boolean;
  servers: boolean;
}
export const DEFAULT_PARTS: TransferParts = { controls: true, game: false, packs: false, servers: false };
export interface TransferResult {
  done: string[];
  warnings: string[];
}

export interface Settings {
  nickname: string;
  /** true после явного выбора ника; старые установки Player уточняются один раз. */
  nicknameConfigured?: boolean;
  /** Сохранённые ники для быстрого переключения. */
  nicknames: string[];
  javaPath: string;
  ramMb: number;
  instancesDir: string;
  theme: ThemeName;
  accent: AccentName;
  lastInstanceId: string | null;
  /** Сборки в быстром доступе. */
  pinnedInstanceIds?: string[];
  prismBannerDismissed: boolean;
  /** Порядок групп инстансов (источник истины для пустых групп и их очерёдности). */
  groups: string[];
  collapsedGroups: string[];
  libSort: LibSort;
  libSortDir: LibSortDir;
  /** Крестик сворачивает лаунчер в трей, а не закрывает: так друзья видят вас в сети и звонки доходят. */
  closeToTray: boolean;
  /** Запускать лаунчер при входе в Windows (сразу в трей). */
  autostart: boolean;
  /** Показывать друзьям, где вы играете: сервер, мир, возможность присоединиться. */
  shareActivity: boolean;
  /** Ставить моды лаунчера (скины, игра по сети, панель звонка) перед запуском игры. */
  autoMods: boolean;
  /** Визуальный стиль лаунчера (поверх тёмной/светлой темы и акцента). */
  style: StyleName;
  /** Скрытый режим создателя: друзья видят его не в сети. Включается только в разделе создателя. */
  ownerHidden: boolean;
  /** Сборка, из которой берётся базовое управление. */
  baseInstanceId: string | null;
  /** Переносить его в каждую новую сборку. */
  autoTransfer: boolean;
  transferParts: TransferParts;
}

export interface Instance {
  id: string;
  name: string;
  mcVersion: string;
  loader: Loader;
  loaderVersion: string | null;
  /** id версии для запуска (например fabric-loader-0.15.11-1.20.1) */
  versionId: string | null;
  installed: boolean;
  javaPath: string;
  ramMb: number | null;
  createdAt: number;
  lastPlayed: number | null;
  source: 'manual' | 'prism' | 'mrpack' | 'external';
  /** Название группы или null (без группы). */
  group: string | null;
  /** Папка инстанса Prism, из которой он перенесён. */
  sourceDir?: string | null;
  jvmArgs?: string;
  /** Суммарное время игры, секунды. */
  playSeconds?: number;
  /** Своя иконка (data URL); не сохраняется в метаданных. */
  icon?: string | null;
  /** Необязательная обложка сборки. */
  artwork?: BuildArtworkId | null;
  /** Независимая готовая иконка; собственная иконка остаётся в файле. */
  iconArtwork?: BuildIconId | null;
  /** ID проекта на Modrinth, если инстанс поставлен как модпак. Нужен, чтобы друг мог скачать такую же сборку. */
  packProject?: string | null;
}

export interface ServerEntry {
  name: string;
  address: string;
}

export interface WorldInfo {
  dirName: string;
  lastPlayed: number;
}

export interface ScreenshotInfo {
  fileName: string;
  thumb: string;
}

export interface ModUpdate {
  fileName: string;
  newFileName: string;
  version: string;
  oldSha1: string;
  newSha1: string;
}

export type ContentKind = 'mod' | 'resourcepack' | 'shader' | 'modpack';

export interface InstancePatch {
  name?: string;
  mcVersion?: string;
  loader?: Loader;
  loaderVersion?: string | null;
  ramMb?: number | null;
  javaPath?: string;
  jvmArgs?: string;
}

export interface CreateInstanceInput {
  artwork?: BuildArtworkId | null;
  iconArtwork?: BuildIconId | null;
  /** Откуда перенести настройки; null — не переносить; не задано — как в настройках лаунчера. */
  transfer?: { from: string; parts: TransferParts } | null;
  name: string;
  mcVersion: string;
  loader: Loader;
  loaderVersion: string | null;
}

export type ProgressScope = 'create' | 'import' | 'launch' | 'modrinth' | 'assistant';

export interface ProgressEvent {
  key: string;
  assistantFailureId?:string;
  scope: ProgressScope;
  instanceId?: string;
  title: string;
  message: string;
  percent: number | null;
  status: 'running' | 'done' | 'error' | 'warning';
}

export interface GameLogEvent {
  instanceId: string;
  line: string;
}

export interface GameStartEvent {
  instanceId: string;
  startedAt?: number;
}

export interface GameActivityEvent {
  instanceId: string;
  activity: Activity;
}

export interface GameExitEvent {
  instanceId: string;
  assistantFailureId?:string;
  code: number | null;
  signal: string | null;
  tail: string[];
  diagnosis?: CrashDiagnosis;
  phase?: 'preflight' | 'runtime';
}

export interface McVersionInfo {
  id: string;
  type: 'release' | 'snapshot' | 'old_beta' | 'old_alpha';
  releaseTime: string;
}

export interface JavaInfo {
  path: string;
  major: number;
  version: string;
}

export interface PrismCandidate {
  folder: string;
  dirName: string;
  name: string;
  mcVersion: string | null;
  loader: Loader;
  loaderVersion: string | null;
  /** Группа из instgroups.json Prism. */
  group: string | null;
  error: string | null;
}

export interface PrismScan {
  root: string;
  instancesDir: string;
  instances: PrismCandidate[];
  /** Группы Prism в исходном порядке (только те, где есть инстансы). */
  groups: string[];
}

export interface ImportResult {
  imported: string[];
  /** Уже перенесённые раньше: в них докопированы новые данные. */
  updated: string[];
  /** Какие группы Prism перенесены. */
  groups: string[];
  warnings: string[];
  failed: { name: string; error: string }[];
}

export interface ModrinthHit {
  project_id: string;
  slug: string;
  title: string;
  description: string;
  icon_url: string | null;
  downloads: number;
  author: string;
  categories: string[];
}

export interface ModrinthSearchResult {
  hits: ModrinthHit[];
  total: number;
}

export interface ModFile {
  fileName: string;
  size: number;
  legacyLan?: boolean;
}

export interface ModrinthInstallResult {
  installed: string[];
  skipped: string[];
}

export interface MrpackPreview {
  path: string;
  name: string;
  versionId: string;
  summary: string;
  mcVersion: string;
  loader: Loader;
  loaderVersion: string | null;
  /** Файлов для скачивания (без серверных). */
  fileCount: number;
  /** Файлов в overrides / client-overrides. */
  overridesCount: number;
}

/** Result of explicit, handle-confined Windows updater cleanup. */
export interface CleanupResult {freed:number;removed:number;skipped:number;cancelled:boolean;limited:boolean}

export interface UpdateState {
  status:
    | 'idle'
    | 'checking'
    | 'latest'
    | 'available'
    | 'downloading'
    | 'ready'
    | 'error'
    | 'unsupported';
  version: string | null;
  percent: number | null;
  transferred?: number;
  total?: number;
  bytesPerSecond?: number;
  message: string | null;
  /** Portable: обновление можно только скачать вручную. */
  manual: boolean;
}

export interface CommitInfo {
  sha: string;
  title: string;
  body: string;
  author: string;
  date: string;
  url: string;
  /** Из этого коммита собрано приложение. */
  current: boolean;
}

export interface CommitPage {
  commits: CommitInfo[];
  hasMore: boolean;
}

export type LauncherKind = 'tlauncher' | 'rich' | 'folder';

export interface ExternalCandidate {
  folder: string;
  name: string;
  mcVersion: string | null;
  loader: Loader;
  loaderVersion: string | null;
  worlds: number;
  mods: number;
  servers: boolean;
}

/** События TCP-сокетов туннеля в мир друга. */
export type TunnelEvent =
  | { type: 'open'; id: string }
  | { type: 'close'; id: string }
  | { type: 'data'; id: string; data: Uint8Array };

/** Окно или монитор для демонстрации экрана. */
export interface ScreenSource {
  id: string;
  name: string;
  thumb: string;
}
