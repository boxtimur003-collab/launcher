import type { MapPackSearch } from './worldCatalog';
import type { CatalogCategory,CatalogInstalledStatus,CatalogSearchParams } from './catalogFilters';
import type { ReleaseNewsFeed } from './releaseNews';
import type {
  CreateInstanceInput,
  GameActivityEvent,
  GameExitEvent,
  GameLogEvent,
  GameStartEvent,
  ImportResult,
  Instance,
  JavaInfo,
  McVersionInfo,
  ModFile,
  MrpackPreview,
  ModrinthInstallResult,
  ModrinthSearchResult,
  PrismScan,
  ProgressEvent,
  Settings,
  Loader,
  ContentKind,
  InstancePatch,
  TransferParts,
  TransferResult,
  ModUpdate,
  ScreenshotInfo,
  ServerEntry,
  WorldInfo,
  UpdateState,
  TunnelEvent,
  ScreenSource,
  CommitPage,
  ExternalCandidate,
  LauncherKind,
} from './types';

import type { LocalAssistantApi } from './assistantApi';
import type { JoinTarget } from './activity';
import type { BuildArtworkId } from './buildArtwork';
import type { BuildManifest, BuildImportOptions } from './buildManifest';
import type { LocalBuildOffer,LocalBuildPreview,LocalSendApproval,LocalTransferExpectation } from './localBuildTransfer';

export type Unsubscribe = () => void;

export interface TimorApi {
  assistant?: LocalAssistantApi;
  settings: {
    get(): Promise<Settings>;
    set(patch: Partial<Settings>): Promise<Settings>;
  };
  system: {
    totalMemMb(): Promise<number>;
    /** True only for a native packaged Windows application. */
    windowsDesktop?(): Promise<boolean>;
    openExternal(url: string): Promise<void>;
    pickFolder(title: string): Promise<string | null>;
    pickJava(): Promise<string | null>;
    /** Путь к файлу, перетащенному в окно (sync, через webUtils). */
    pathForFile(file: File): string;
    logPath(): Promise<string>;
    openLogs(): Promise<void>;
    /** Локальные IPv4-адреса компьютера (для мира, открытого по сети). */
    localIps(): Promise<string[]>;
  };
  auth: {
    /** Открывает браузер и возвращает токены Google после входа. */
    google(): Promise<{ idToken: string; accessToken: string | null }>;
    cancelGoogle(): Promise<void>;
  };
  window: {
    minimize(): Promise<void>;
    toggleMaximize(): Promise<void>;
    close(): Promise<void>;
    /** Мигает значком в панели задач, пока окно не в фокусе. */
    attention(): Promise<void>;
    /** Входящий звонок: показывает скрытое в трее окно (не отбирая фокус) и мигает значком. */
    ring(): Promise<void>;
    /** Вернуть окно из трея и сфокусировать. */
    show(): Promise<void>;
  };
  tunnel: {
    listen(): Promise<number>;
    unlisten(): Promise<void>;
    connect(id: string, port: number): Promise<void>;
    write(id: string, data: Uint8Array): Promise<void>;
    flow(id: string, flowing: boolean): Promise<void>;
    close(id: string): Promise<void>;
  };
  overlay: {
    publish(json: string): Promise<string>;
    /** Кадр видео для окна звонка в игре: [ширина, высота, RGB…]; пустой массив убирает кадр. */
    frame(bytes: Uint8Array): Promise<void>;
  };
  screen: {
    sources(): Promise<ScreenSource[]>;
    select(id: string): Promise<void>;
  };
  java: {
    detect(): Promise<JavaInfo[]>;
  };
  versions: {
    minecraft(): Promise<McVersionInfo[]>;
    loader(loader: Loader, mcVersion: string): Promise<string[]>;
  };
  instances: {
    list(): Promise<Instance[]>;
    create(input: CreateInstanceInput): Promise<Instance>;
    remove(id: string): Promise<void>;
    /** `join` — сразу зайти на сервер или в мир по сети. */
    launch(id: string, join?: JoinTarget): Promise<void>;
    stop(id: string): Promise<void>;
    openFolder(id: string): Promise<void>;
    running(): Promise<string[]>;
    setGroup(id: string, group: string | null): Promise<void>;
  };
  groups: {
    create(name: string): Promise<string>;
    rename(oldName: string, newName: string): Promise<string>;
    remove(name: string): Promise<void>;
    reorder(names: string[]): Promise<void>;
  };
  mrpack: {
    pick(): Promise<string | null>;
    inspect(file: string): Promise<MrpackPreview>;
    import(file: string, group: string | null): Promise<Instance>;
  };
  prism: {
    detect(): Promise<PrismScan | null>;
    pick(): Promise<PrismScan | null>;
    importAll(scan: PrismScan): Promise<ImportResult>;
  };
  skins: {
    /** Скин и плащ из кэша на диске (без сети); null — в кэше ещё ничего нет. */
    cached(nick: string): Promise<{ png: string | null; cape: string | null } | null>;
    /** Положить сохранённый скин и плащ в кэш. */
    store(nick: string, png: string, cape: string | null): Promise<void>;
  };
  modrinth: {
    search(params: CatalogSearchParams):Promise<ModrinthSearchResult>;
    categories():Promise<CatalogCategory[]>;
    catalogInstalled(instanceId:string,kind:Exclude<ContentKind,'modpack'>):Promise<CatalogInstalledStatus>;
    install(
      instanceId: string,
      projectId: string,
      kind?: ContentKind,
    ): Promise<ModrinthInstallResult>;
    installModpack(projectId: string): Promise<Instance>;
    toggleMod(instanceId: string, fileName: string): Promise<void>;
    checkUpdates(instanceId: string): Promise<ModUpdate[]>;
    updateAll(instanceId: string, selected: ModUpdate[]): Promise<number>;
    listMods(instanceId: string): Promise<ModFile[]>;
    /** ID проектов Modrinth, уже лежащих в папке инстанса (моды, ресурспаки, шейдеры). */
    installedIds(instanceId: string, kind: Exclude<ContentKind, 'modpack'>): Promise<string[]>;
    removeMod(instanceId: string, fileName: string): Promise<void>;
  };
  peerBuild: {
    enabled():Promise<boolean>;preview(id:string,includeOptions:boolean):Promise<LocalBuildPreview>;
    prepare(approval:LocalSendApproval,includeOptions:boolean):Promise<{offer:LocalBuildOffer;expected:LocalTransferExpectation}>;
    accept(offer:LocalBuildOffer,expected:LocalTransferExpectation,senderName:string):Promise<void>;
    next(id:string):Promise<Uint8Array|null>;frame(id:string,bytes:Uint8Array):Promise<void>;
    complete(id:string):Promise<void>;install(id:string,options?:BuildImportOptions):Promise<Instance>;
    finishSend(id:string):Promise<void>;cancel(id?:string):Promise<void>;
  };
  instance: {
    update(id: string, patch: InstancePatch): Promise<Instance>;
    transfer(id: string, from: string, parts: TransferParts): Promise<TransferResult>;
    /** Сохранить сборку в .mrpack; null — пользователь отменил. */
    share(id: string): Promise<string | null>;
    describeShare(id: string): Promise<BuildManifest>;
    importShare(manifest: BuildManifest, options?: BuildImportOptions): Promise<Instance>;
    duplicate(id: string): Promise<Instance>;
    pickIcon(id: string): Promise<void>;
    resetIcon(id: string): Promise<void>;
    setArtwork(id: string, artwork: BuildArtworkId | null): Promise<void>;
    setIconArtwork(id: string, artwork: BuildArtworkId | null): Promise<void>;
    /** Докопировать данные из Prism; null — пользователь отменил выбор папки. */
    sync(id: string, pickFolder: boolean): Promise<{ copied: number; errors: string[] } | null>;
    openSub(id: string, sub: string): Promise<void>;
    worlds(id: string): Promise<WorldInfo[]>;
    /** Импорт одного локального ZIP-мира через системный диалог; null — отмена. */
    searchMaps(id:string,query:string):Promise<MapPackSearch>;
    installMap(id:string,projectId:string,versionId:string):Promise<{dirName:string;name:string;dataVersion:number|null;files:number}|null>;
    importWorld(id: string): Promise<{ dirName: string; name: string; dataVersion: number | null; files: number } | null>;
    backupWorld(id: string, world: string): Promise<string>;
    deleteWorld(id: string, world: string): Promise<void>;
    servers(id: string): Promise<ServerEntry[]>;
    addServer(id: string, name: string, address: string): Promise<void>;
    removeServer(id: string, index: number): Promise<void>;
    screenshots(id: string): Promise<ScreenshotInfo[]>;
    openScreenshot(id: string, fileName: string): Promise<void>;
    latestLog(id: string): Promise<string>;
  };
  updates: {
    cleanup(): Promise<number>;
    state(): Promise<UpdateState>;
    check(): Promise<UpdateState>;
    install(): Promise<void>;
    download(): Promise<void>;
    commits(page: number): Promise<CommitPage>;
    news(): Promise<ReleaseNewsFeed>;
  };
  launchers: {
    /** null или пустой список — ничего не найдено. */
    scan(kind: LauncherKind): Promise<ExternalCandidate[]>;
    importAll(items: ExternalCandidate[]): Promise<ImportResult>;
  };
  on: {
    update(cb: (s: UpdateState) => void): Unsubscribe;
    progress(cb: (e: ProgressEvent) => void): Unsubscribe;
    gameStart(cb: (e: GameStartEvent) => void): Unsubscribe;
    gameLog(cb: (e: GameLogEvent) => void): Unsubscribe;
    gameExit(cb: (e: GameExitEvent) => void): Unsubscribe;
    gameActivity(cb: (e: GameActivityEvent) => void): Unsubscribe;
    instancesChanged(cb: () => void): Unsubscribe;
    tunnel(cb: (e: TunnelEvent) => void): Unsubscribe;
  };
}
