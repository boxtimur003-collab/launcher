import {rememberAssistantFailure,clearAssistantInstanceFailures,setAssistantExternalBusy} from './localAssistant';
import {assistantFailures,withAssistantFailureScope,currentAssistantFailureScope} from './assistantFailures';
import {withOrdinaryAssistantGuard} from './assistantInstanceGuard';
import type { CatalogSearchParams } from '../shared/catalogFilters';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { getReleaseNews } from './releaseNews';
import { app, BrowserWindow, dialog, ipcMain, nativeImage, shell } from 'electron';
import { addServer, backupWorld, listServers, removeServer, safeChild } from './gamedata';
import { searchMapPacks,resolveMapPack,downloadAndImportMap } from './worldCatalog';
import { importWorldZip,formatWorldRegionSummary,type WorldInstallReview } from './worldImport';
import { captureWorldGame,listWorldSaves } from './worldSaveWriter';
import { getSettings, setSettings } from './store';
import { detectJava, pickJava } from './java';
import { listVersions, loadVersion } from './mojang';
import { listLoaderVersions } from './loaders';
import {
  createInstanceRecord,
  deleteInstance,
  duplicateInstance,
  instanceDir,
  resetInstanceIcon,
  setInstanceIcon,
  setInstanceArtwork,
  setInstanceIconArtwork,
  updateInstance,
  ensureInstalled,
  getInstance,
  listInstances,
  openInstanceFolder,
  saveInstance,
} from './instances';
import { isBusy, launchInstance, runningIds, stopGame } from './launch';
import { createGroup, removeGroup, renameGroup, reorderGroups, setInstanceGroup } from './groups';
import { importMrpack, inspectMrpack } from './mrpack';
import { detectPrism, importPrism, scanPrism, syncFromPrism, importExternal } from './prism';
import { scanLauncher } from './launchers';
import {
  checkUpdates,
  installMod,
  installModpack,
  installedProjectIds,
  installedCatalogStatus,
  listCatalogCategories,
  listMods,
  removeMod,
  searchMods,
  toggleMod,
  updateMods,
} from './modrinth';
import { log, logFile } from './logger';
import { transferSettings } from './transfer';
import { exportMrpack, type Lookup } from './share';
import { describeBuild, importSharedBuild } from './buildShare';
import type { BuildManifest, BuildImportOptions } from '../shared/buildManifest';
import type { BuildArtworkId, BuildIconId } from '../shared/buildArtwork';
import { postJson, sha1File } from './download';
import {
  checkForUpdate,
  cleanupUpdates,
  downloadUpdate,
  installUpdate,
  listCommits,
  updateState,
} from './updater';
import type {
  ContentKind,
  CreateInstanceInput,
  TransferParts,
  TransferResult,
  Instance,
  ExternalCandidate,
  LauncherKind,
  InstancePatch,
  ModUpdate,
  ScreenshotInfo,
  WorldInfo,
  GameActivityEvent,
  GameExitEvent,
  GameLogEvent,
  GameStartEvent,
  Loader,
  PrismScan,
  ProgressEvent,
  ProgressScope,
  Settings,
} from '../shared/types';

import { cancelGoogleSignIn, googleSignIn } from './googleAuth';
import { localIps } from './gameWatch';
import { screenSelect, screenSources } from './screen';
import { publishCall, publishFrame } from './callmod';
import {
  setTunnelEmitter,
  tunnelClose,
  tunnelConnect,
  tunnelFlow,
  tunnelListen,
  tunnelUnlisten,
  tunnelWrite,
} from './tunnel';
import { cachedSkin, storeSkin } from './skins';
import { parseHostPort, type JoinTarget } from '../shared/activity';
import { applyTraySettings, showMainWindow } from './tray';

type Emit = (channel: string, payload: unknown) => void;

/** Команды принимаем только от страницы самого лаунчера (файл или dev-сервер), не от чужого содержимого. */
function trustedSender(url: string | undefined): boolean {
  if (!url) return false;
  const dev = process.env.VITE_DEV_SERVER_URL;
  return url.startsWith('file://') || (!!dev && url.startsWith(dev));
}

const ASSISTANT_GUARDED_CHANNELS=new Set(['instances:create','instances:remove','instances:launch','instances:setGroup','groups:rename','groups:remove','groups:reorder','instance:transfer','instance:importShare','instance:update','instance:duplicate','instance:pickIcon','instance:resetIcon','instance:setArtwork','instance:setIconArtwork','instance:sync','instance:backupWorld','instance:deleteWorld','instance:importWorld','world:installMap','instance:addServer','instance:removeServer','prism:importAll','launchers:import','modrinth:install','modrinth:removeMod','mods:toggle','mods:updateAll','modrinth:installModpack','mrpack:import']);

function handle<A extends unknown[], R>(channel: string, fn: (...args: A) => R | Promise<R>): void {
  ipcMain.handle(channel, async (e, ...args) => {
    try {
      if (!trustedSender(e.senderFrame?.url)) throw new Error('Запрос не из окна лаунчера.');
      return { ok: true, data: await withAssistantFailureScope(()=>ASSISTANT_GUARDED_CHANNELS.has(channel)?withOrdinaryAssistantGuard(()=>fn(...(args as A))):fn(...(args as A))) };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      log.error(`IPC ${channel}`, e);
      return { ok: false, error: message };
    }
  });
}

export function isSafeExternal(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function registerIpc(getWin: () => BrowserWindow | null): void {
  const importingWorlds = new Set<string>();
  const modifyingMods = new Set<string>();
  setAssistantExternalBusy(id=>importingWorlds.has(id)||modifyingMods.has(id));
  const emit: Emit = (channel, payload) => {
    const win = getWin();
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
  };
  const progress = (e: ProgressEvent): void => emit('progress', e);
  const reporter =
    (scope: ProgressScope, key: string, title: string, instanceId?:string) =>
    (message: string, percent: number | null): void =>
      progress({ key, scope, title, message, percent, status: 'running', instanceId });
  const finish = (
    scope: ProgressScope,
    key: string,
    title: string,
    message: string,
    status: ProgressEvent['status'],
    instanceId?:string,
  ): void =>
    progress({ key, scope, title, message, percent: status === 'done' ? 100 : null, status, instanceId, assistantFailureId:status==='error'&&['create','import','launch','modrinth'].includes(scope)?rememberAssistantFailure(scope==='launch'?'launch':'import',scope==='launch'?instanceId??null:null,[message]):undefined });

  const lookup: Lookup = (hashes) =>
    postJson('https://api.modrinth.com/v2/version_files', { hashes, algorithm: 'sha1' });

  const transfer = async (to: Instance, fromId: string, parts: TransferParts): Promise<TransferResult> => {
    const from = getInstance(fromId);
    if (from.id === to.id) throw new Error('Выберите другую сборку.');
    return transferSettings(
      { dir: instanceDir(from.id), mcVersion: from.mcVersion },
      { dir: instanceDir(to.id), mcVersion: to.mcVersion },
      parts,
      async (file) => {
        const sha1 = await sha1File(file);
        const found = await postJson<Record<string, { project_id: string }>>(
          'https://api.modrinth.com/v2/version_files', { hashes: [sha1], algorithm: 'sha1' },
        );
        const project = found[sha1]?.project_id;
        if (!project) return null;
        const r = await installMod(to.id, project, () => undefined, 'resourcepack');
        return r.installed[0] ?? null;
      },
    );
  };

  /** Перенос в только что созданную сборку: ошибка не должна отменять её создание. */
  const applyNew = async (inst: Instance, choice?: CreateInstanceInput['transfer']): Promise<void> => {
    const s = getSettings();
    const pick = choice !== undefined ? choice
      : s.autoTransfer && s.baseInstanceId ? { from: s.baseInstanceId, parts: s.transferParts } : null;
    if (!pick || pick.from === inst.id) return;
    const key = `transfer:${inst.id}`;
    const title = `Перенос настроек: ${inst.name}`;
    try {
      reporter('import', key, title)('Переносим…', null);
      const r = await transfer(inst, pick.from, pick.parts);
      finish('import', key, title, r.warnings.join(' ') || `Перенесено: ${r.done.join(', ') || 'нечего'}`, r.warnings.length ? 'warning' : 'done');
    } catch (e) {
      finish('import', key, title, (e as Error).message, 'error');
    }
  };

  handle('instance:transfer', (id: string, from: string, parts: TransferParts) => {
    if (isBusy(id) || importingWorlds.has(id) || modifyingMods.has(id)) throw new Error('Сначала дождитесь установки или закройте игру.');
    return transfer(getInstance(id), from, parts);
  });
  handle('instance:describeShare', (id: string) => describeBuild(getInstance(id), instanceDir(id)));
  handle('instance:importShare', async (manifest: BuildManifest, options?: BuildImportOptions) => {
    const key = `share:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    const title = 'Сборка друга';
    try {
      reporter('import', key, title)('Проверка состава…', null);
      const inst = await importSharedBuild(manifest, options, () => {
        emit('instances:changed', null);
        return (m, p) => reporter('import', key, title)(m, p);
      });
      finish('import', key, title, 'Готово', 'done', inst.id);
      return inst;
    } catch (e) {
      finish('import', key, title, (e as Error).message, 'error');
      throw e;
    } finally { emit('instances:changed', null); }
  });

  handle('instance:share', async (id: string) => {
    const inst = getInstance(id);
    const win = getWin();
    const opts = {
      title: 'Сохранить сборку для друга',
      defaultPath: path.join(app.getPath('downloads'), `${inst.id}.mrpack`),
      filters: [{ name: 'Сборка Minecraft', extensions: ['mrpack'] }],
    };
    const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    if (r.canceled || !r.filePath) return null;
    await exportMrpack(inst, instanceDir(id), r.filePath, lookup);
    shell.showItemInFolder(r.filePath);
    return r.filePath;
  });

  handle('auth:google', () => googleSignIn());
  handle('auth:googleCancel', () => cancelGoogleSignIn());

  handle('update:cleanup', () => cleanupUpdates());
  handle('update:state', () => updateState());
  handle('update:check', () => checkForUpdate());
  handle('update:install', () => installUpdate());
  handle('update:download', () => downloadUpdate());
  handle('update:news', () => getReleaseNews());
  handle('update:commits', (page: number) => listCommits(page));

  handle('settings:get', () => getSettings());
  handle('settings:set', (patch: Partial<Settings>) => {
    if(importingWorlds.size&&patch.instancesDir!==undefined&&path.resolve(patch.instancesDir)!==path.resolve(getSettings().instancesDir))
      throw new Error('Дождитесь завершения импорта мира, прежде чем менять папку сборок.');
    const next = setSettings(patch);
    if (patch.autostart !== undefined) applyTraySettings(next);
    return next;
  });

  handle('system:totalMem', () => Math.floor(os.totalmem() / 1024 / 1024));
  handle('system:windowsDesktop', () => process.platform === 'win32' && app.isPackaged);
  handle('system:openExternal', async (url: string) => {
    if (!isSafeExternal(url)) throw new Error('Недопустимая ссылка.');
    await shell.openExternal(url);
  });
  handle('system:pickFolder', async (title: string) => {
    const win = getWin();
    const opts = { title, properties: ['openDirectory' as const, 'createDirectory' as const] };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });
  handle('system:pickJava', async () => {
    const win = getWin();
    const opts = {
      title: 'Выберите java.exe',
      properties: ['openFile' as const],
      filters: [{ name: 'Java', extensions: ['exe'] }],
    };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });
  handle('system:logPath', () => logFile);
  handle('system:openLogs', async () => {
    shell.showItemInFolder(logFile);
  });

  handle('window:minimize', () => getWin()?.minimize());
  handle('window:toggleMaximize', () => {
    const w = getWin();
    if (!w) return;
    if (w.isMaximized()) w.unmaximize();
    else w.maximize();
  });
  handle('window:close', () => getWin()?.close());
  handle('window:show', () => showMainWindow());
  handle('window:ring', () => {
    const w = getWin();
    if (!w) return;
    // окно в трее: показываем, не отбирая фокус у игры
    if (!w.isVisible()) w.showInactive();
    if (!w.isFocused()) w.flashFrame(true);
  });
  handle('system:localIps', () => localIps());
  setTunnelEmitter((e) => emit('tunnel:event', e));
  handle('overlay:publish', publishCall);
  handle('overlay:frame', publishFrame);
  handle('screen:sources', screenSources);
  handle('screen:select', screenSelect);
  handle('tunnel:listen', tunnelListen);
  handle('tunnel:unlisten', tunnelUnlisten);
  handle('tunnel:connect', tunnelConnect);
  handle('tunnel:write', tunnelWrite);
  handle('tunnel:flow', tunnelFlow);
  handle('tunnel:close', tunnelClose);
  handle('window:attention', () => {
    const w = getWin();
    if (w && !w.isFocused()) w.flashFrame(true);
  });

  handle('java:detect', () => detectJava(true));
  handle('versions:minecraft', () => listVersions());
  handle('versions:loader', (loader: Loader, mc: string) => listLoaderVersions(loader, mc));

  handle('instances:list', () => listInstances());
  handle('instances:create', async (input: CreateInstanceInput) => {
    const inst = createInstanceRecord(input);
    await applyNew(inst, input.transfer);
    const key = `create:${inst.id}`;
    const title = `Инстанс ${inst.name}`;
    // Установка идёт в фоне, прогресс приходит событиями.
    const report = reporter('create', key, title);
    void ensureInstalled(inst, report)
      .then(async (done) => {
        // Java качаем сразу вместе с игрой, а не при первом запуске
        const v = await loadVersion(done.versionId!);
        await pickJava(v.javaVersion?.majorVersion ?? 8, done.javaPath, report);
      })
      .then(() => finish('create', key, title, 'Готово к запуску', 'done'))
      .catch((e: unknown) => {
        log.error(`Установка ${inst.id}`, e);
        finish('create', key, title, `Ошибка установки: ${(e as Error).message}`, 'error');
      });
    return inst;
  });
  handle('instances:remove', (id: string) => {
    if (isBusy(id) || importingWorlds.has(id) || modifyingMods.has(id)) throw new Error('Сначала дождитесь установки или закройте игру.');
    clearAssistantInstanceFailures(id);deleteInstance(id);
  });
  handle('instances:openFolder', (id: string) => openInstanceFolder(id));
  handle('instances:running', () => runningIds());
  handle('instances:setGroup', (id: string, group: string | null) => setInstanceGroup(id, group));

  handle('groups:create', (name: string) => createGroup(name));
  handle('groups:rename', (oldName: string, newName: string) => renameGroup(oldName, newName));
  handle('groups:remove', (name: string) => removeGroup(name));
  handle('groups:reorder', (names: string[]) => reorderGroups(names));

  handle('mrpack:pick', async () => {
    const win = getWin();
    const opts = {
      title: 'Выберите модпак Modrinth (.mrpack)',
      properties: ['openFile' as const],
      filters: [{ name: 'Modrinth modpack', extensions: ['mrpack'] }],
    };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });
  handle('mrpack:inspect', (file: string) => inspectMrpack(file));
  handle('mrpack:import', async (file: string, group: string | null) => {
    let key = '';
    let title = '';
    try {
      const inst = await importMrpack(file, group, (i) => {
        key = `create:${i.id}`;
        title = `Модпак ${i.name}`;
        emit('instances:changed', null);
        return reporter('create', key, title);
      });
      await applyNew(inst);
      finish('create', key, title, 'Готово к запуску', 'done');
      return inst;
    } catch (e) {
      if (key) finish('create', key, title, `Ошибка: ${(e as Error).message}`, 'error');
      emit('instances:changed', null);
      throw e;
    }
  });
  handle('instances:stop', (id: string) => stopGame(id));
  handle('instances:launch', async (id: string, join?: JoinTarget) => {
    if (importingWorlds.has(id) || modifyingMods.has(id)) throw new Error('Дождитесь окончания импорта или обновления модов.');
    const inst = getInstance(id);
    // адрес приходит от друга через сеть: проверяем, прежде чем отдавать его игре
    const target = join ? parseHostPort(`${join.host}:${join.port}`) : null;
    if (join && !target) throw new Error('Некорректный адрес для входа.');
    const key = `launch:${id}`;
    const title = `Запуск: ${inst.name}`;
    const failureEpoch=currentAssistantFailureScope();
    try {
      await launchInstance(
        id,
        reporter('launch', key, title),
        {
          onStart: (startedAt) => {if(failureEpoch===assistantFailures.generation())clearAssistantInstanceFailures(id);emit('game:start', { instanceId: id, startedAt } satisfies GameStartEvent);},
          onLog: (line) => emit('game:log', { instanceId: id, line } satisfies GameLogEvent),
          onActivity: (activity) =>
            emit('game:activity', { instanceId: id, activity } satisfies GameActivityEvent),
          onExit: (e) => {
            const failed=e.code!==0&&(e.code!==null||e.signal!==null)||e.phase==='preflight';
            const ramFix=e.diagnosis?.fix?.kind==='memory'?{fromMb:e.diagnosis.fix.fromMb,toMb:e.diagnosis.fix.toMb}:null;
            emit('game:exit', { instanceId: id, ...e,assistantFailureId:failed?rememberAssistantFailure('launch',id,[...e.tail.slice(-196),...(e.diagnosis?.evidence??[]).map(x=>x.text)],e.code,ramFix,failureEpoch):undefined } satisfies GameExitEvent);
          },
        },
        target ?? undefined,
      );
      finish('launch', key, title, 'Игра запущена', 'done');
    } catch (e) {
      finish('launch', key, title, (e as Error).message, 'error');
      throw e;
    }
  });

  handle('prism:detect', () => detectPrism());
  handle('prism:pick', async () => {
    const win = getWin();
    const opts = {
      title: 'Выберите папку Prism Launcher (или папку instances)',
      properties: ['openDirectory' as const],
    };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    const folder = r.canceled ? null : (r.filePaths[0] ?? null);
    if (!folder) return null;
    const scan = scanPrism(folder);
    if (!scan)
      throw new Error(
        'В выбранной папке не найдено инстансов Prism (нужны mmc-pack.json / instance.cfg).',
      );
    return scan;
  });
  handle('prism:importAll', async (scan: PrismScan) => {
    const result = await importPrism(scan, (name, key, message, percent, status) => {
      const title = `Импорт: ${name}`;
      progress({
        key,
        scope: 'import',
        title,
        message: `Инстанс ${name}: ${message}`,
        percent,
        status: status ?? 'running',
      });
    });
    for (const c of scan.instances) {
      const key = `import:${c.dirName}`;
      const title = `Импорт: ${c.name}`;
      const failed = result.failed.find((f) => f.name === c.name);
      if (failed) finish('import', key, title, failed.error, 'error');
      else if (result.imported.includes(c.name) || result.updated.includes(c.name))
        finish('import', key, title, 'Импортирован', 'done');
    }
    return result;
  });

  handle(
    'modrinth:search',
    (p: CatalogSearchParams) =>
      searchMods(p),
  );
  handle('modrinth:install', async (instanceId: string, projectId: string, kind?: ContentKind) => {
    if (kind === 'modpack') throw new Error('Модпак устанавливается отдельным инстансом.');
    stopped(instanceId);
    const key = `modrinth:${instanceId}:${projectId}`;
    const title = `Modrinth · ${getInstance(instanceId).name}`;
    modifyingMods.add(instanceId);
    try {
      const r = await installMod(
        instanceId,
        projectId,
        (m) => reporter('modrinth', key, title, instanceId)(m, null),
        kind,
      );
      finish('modrinth', key, title, `Установлено: ${r.installed.join(', ')}`, 'done', instanceId);
      return r;
    } catch (e) {
      finish('modrinth', key, title, (e as Error).message, 'error', instanceId);
      throw e;
    } finally { modifyingMods.delete(instanceId); }
  });
  handle('skins:cached', (nick: string) => cachedSkin(nick));
  handle('skins:store', (nick: string, png: string | null, cape: string | null) =>
    storeSkin(nick, png, cape),
  );
  handle('modrinth:listMods', (id: string) => listMods(id));
  handle('modrinth:categories', () => listCatalogCategories());
  handle('modrinth:catalogInstalled', (id: string, kind: Exclude<ContentKind,'modpack'>) => installedCatalogStatus(id,kind));
  handle('modrinth:installedIds', (id: string, kind: Exclude<ContentKind, 'modpack'>) =>
    installedProjectIds(id, kind),
  );
  handle('modrinth:removeMod', (id: string, file: string) => { stopped(id); return removeMod(id, file); });

  // ---------- окно инстанса ----------
  const stopped = (id: string): void => {
    if (isBusy(id) || importingWorlds.has(id) || modifyingMods.has(id)) throw new Error('Сначала дождитесь установки или закройте игру.');
  };
  const pickOne = async (opts: Electron.OpenDialogOptions): Promise<string | null> => {
    const win = getWin();
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return r.canceled ? null : (r.filePaths[0] ?? null);
  };

  handle('instance:update', (id: string, patch: InstancePatch) => {
    stopped(id);
    // только разрешённые поля
    const { name, mcVersion, loader, loaderVersion, ramMb, javaPath, jvmArgs } = patch;
    const clean = Object.fromEntries(
      Object.entries({ name, mcVersion, loader, loaderVersion, ramMb, javaPath, jvmArgs }).filter(
        ([, v]) => v !== undefined,
      ),
    ) as InstancePatch;
    return updateInstance(id, clean);
  });
  handle('instance:duplicate', (id: string) => {
    stopped(id);
    return duplicateInstance(id);
  });
  handle('instance:pickIcon', async (id: string) => {
    const file = await pickOne({
      title: 'Выберите иконку',
      properties: ['openFile'],
      filters: [{ name: 'Картинки', extensions: ['png', 'jpg', 'jpeg'] }],
    });
    if (file) {
      setInstanceIcon(id, file);
      setInstanceIconArtwork(id, null); // обложка остаётся; только после успешной загрузки
    }
  });
  handle('instance:resetIcon', (id: string) => resetInstanceIcon(id));
  handle('instance:setArtwork', (id: string, artwork: BuildArtworkId | null) => setInstanceArtwork(id, artwork));
  handle('instance:setIconArtwork', (id: string, artwork: BuildIconId | null) => setInstanceIconArtwork(id, artwork));

  handle('instance:sync', async (id: string, pickFolder: boolean) => {
    stopped(id);
    const inst = getInstance(id);
    let folder = inst.sourceDir && fs.existsSync(inst.sourceDir) ? inst.sourceDir : null;
    if (!folder || pickFolder) {
      folder = await pickOne({
        title: 'Выберите папку сборки, откуда переносить',
        properties: ['openDirectory'],
      });
    }
    if (!folder) return null;
    const key = `sync:${id}`;
    const title = `Перенос: ${inst.name}`;
    try {
      const r = await syncFromPrism(id, folder, (m) => reporter('import', key, title)(m, null));
      finish('import', key, title, `Скопировано файлов: ${r.copied}`, 'done');
      return r;
    } catch (e) {
      finish('import', key, title, (e as Error).message, 'error');
      throw e;
    }
  });

  handle('instance:openSub', async (id: string, sub: string) => {
    const allowed = ['mods', 'saves', 'screenshots', 'resourcepacks', 'shaderpacks', 'logs', 'crash-reports'];
    if (!allowed.includes(sub)) throw new Error('Недопустимая папка.');
    const dir = path.join(instanceDir(id), sub);
    fs.mkdirSync(dir, { recursive: true });
    const err = await shell.openPath(dir);
    if (err) throw new Error(err);
  });

  handle('instance:worlds',(id:string):WorldInfo[]=>listWorldSaves(instanceDir(id)));
  handle('world:searchMaps', (id:string,query:string) => {
    const inst=getInstance(id);
    return searchMapPacks(query,{mcVersion:inst.mcVersion,loader:inst.loader});
  });
  // The target comes only from the main-process instance record. Retain the
  // same root/instance/window through both native dialogs and the final write.
  const withWorldTarget=async<T>(id:string,work:(context:{
    inst:Instance;dir:string;win:BrowserWindow;assertCurrent:()=>void;
  })=>Promise<T>):Promise<T>=>{
    stopped(id);const root=path.resolve(getSettings().instancesDir),inst=getInstance(id),dir=instanceDir(id),game=captureWorldGame(dir),win=getWin();
    if(!win||win.isDestroyed()||!win.isVisible())throw new Error('Откройте окно лаунчера, чтобы подтвердить импорт мира.');
    importingWorlds.add(id);
    const assertCurrent=()=>{
      if(!importingWorlds.has(id)||isBusy(id)||modifyingMods.has(id)||getWin()!==win||win.isDestroyed()||!win.isVisible())
        throw new Error('Окно или состояние выбранной сборки изменилось. Выберите мир заново.');
      if(path.resolve(getSettings().instancesDir)!==root)throw new Error('Папка сборок изменилась. Выберите мир заново.');
      game.assertCurrent();
      const current=getInstance(id);
      if(instanceDir(id)!==dir||current.createdAt!==inst.createdAt||current.name!==inst.name||current.mcVersion!==inst.mcVersion||
        current.loader!==inst.loader||current.loaderVersion!==inst.loaderVersion)
        throw new Error('Выбранная сборка изменилась. Выберите мир заново.');
    };
    try{assertCurrent();return await work({inst,dir,win,assertCurrent});}
    finally{importingWorlds.delete(id);}
  };
  const worldTargetLabel=(inst:Instance):string=>`Minecraft ${inst.mcVersion}, ${inst.loader}${inst.loaderVersion?' '+inst.loaderVersion:''}`;
  const confirmWorld=async(win:BrowserWindow,inst:Instance,review:Readonly<WorldInstallReview>):Promise<boolean>=>{
    const version=review.worldVersion??'не указана';
    const mismatch=review.source==='zip'&&review.worldVersion!==inst.mcVersion;
    const warning=mismatch?'\nВерсия этого локального мира отличается от выбранной или неизвестна: совместимость не подтверждена.':'';
    const result=await dialog.showMessageBox(win,{type:'warning',buttons:['Отмена','Добавить мир'],defaultId:0,cancelId:0,
      title:'Подтверждение проверенного мира',message:`Добавить «${review.name}» в «${inst.name}»?`,
      detail:`Инстанс: ${inst.id}. Выбранная сборка: ${worldTargetLabel(inst)}.\nВерсия мира: ${version}; файлов: ${review.files}; объём: ${(review.unpackedBytes/1048576).toFixed(1)} МБ.\n${formatWorldRegionSummary(review.regions)}\n${review.source==='mrpack'?`Обязательных точных зависимостей: ${review.requiredDependencies}. Дополнительные файлы и моды скачиваться не будут.\n`:''}Будет создана новая папка мира «${review.folderBase}» (с новым именем при совпадении). Существующие миры останутся неизменными.${review.datapacks?'\nВ мире есть датапаки, которые могут выполнять игровые команды.':''}${warning}`});
    return result.response===1;
  };
  handle('world:installMap', async (id:string,projectId:string,versionId:string) => withWorldTarget(id,async({inst,dir,win,assertCurrent})=>{
    const target={mcVersion:inst.mcVersion,loader:inst.loader,loaderVersion:inst.loaderVersion};
    const map=await resolveMapPack(projectId,versionId,target);
    const key=`world-map:${id}`,title=`Карта: ${map.title}`;let started=false;
    const emitProgress=reporter('import',key,title,id);
    try{
      const result=await downloadAndImportMap(map,dir,target,{
        assertCurrent,report:(message,percent)=>{started=true;emitProgress(message,percent);},
        confirmDownload:async summary=>{
          const response=await dialog.showMessageBox(win,{type:'warning',buttons:['Отмена','Скачать и проверить'],defaultId:0,cancelId:0,
            title:'Подтверждение скачивания карты',message:`Скачать «${summary.title}» для «${inst.name}»?`,
            detail:`Инстанс: ${inst.id}. ${worldTargetLabel(inst)}; архив ${(summary.archiveBytes/1048576).toFixed(1)} МБ.\nВыпуск Modrinth: ${summary.projectId}/${summary.versionId}.\nСейчас только скачаем официальный архив и проверим содержимое. Добавление мира потребует отдельного подтверждения. Дополнительные моды, файлы и настройки не копируются.`});
          return response.response===1;
        },
        confirmWorld:review=>confirmWorld(win,inst,review)
      });
      if(result)finish('import',key,title,`Добавлен мир «${result.name}»`,'done',id);
      else if(started)finish('import',key,title,'Импорт отменён. Мир не добавлен.','warning',id);
      return result;
    }catch(e){finish('import',key,title,(e as Error).message,'error',id);throw e;}
  }));
  handle('instance:importWorld', async (id: string) => withWorldTarget(id,async({inst,dir,win,assertCurrent})=>{
    const r=await dialog.showOpenDialog(win,{
      title:'Выберите ZIP-архив мира Minecraft Java Edition',properties:['openFile'],
      filters:[{name:'Minecraft world ZIP',extensions:['zip']}]
    });
    if(r.canceled||!r.filePaths[0])return null;
    assertCurrent();const key=`world-import:${id}`,title=`Импорт мира: ${inst.name}`;
    reporter('import',key,title,id)('Проверяем архив мира…',null);
    try{
      const result=await importWorldZip(dir,r.filePaths[0],{assertCurrent,confirm:review=>confirmWorld(win,inst,review)});
      if(result)finish('import',key,title,`Добавлен мир «${result.name}»`,'done',id);
      else finish('import',key,title,'Импорт отменён. Мир не добавлен.','warning',id);
      return result;
    }catch(e){finish('import',key,title,(e as Error).message,'error',id);throw e;}
  }));
  handle('instance:backupWorld', async (id: string, world: string) => {
    stopped(id);
    return backupWorld(instanceDir(id), world);
  });
  handle('instance:deleteWorld', async (id: string, world: string) => {
    stopped(id);
    await shell.trashItem(safeChild(path.join(instanceDir(id), 'saves'), world));
  });

  handle('instance:servers', (id: string) => listServers(instanceDir(id)));
  handle('instance:addServer', (id: string, name: string, address: string) => {
    stopped(id);
    addServer(instanceDir(id), name, address);
  });
  handle('instance:removeServer', (id: string, index: number) => {
    stopped(id);
    removeServer(instanceDir(id), index);
  });

  handle('instance:screenshots', (id: string): ScreenshotInfo[] => {
    const dir = path.join(instanceDir(id), 'screenshots');
    if (!fs.existsSync(dir)) return [];
    // имена скриншотов начинаются с даты, поэтому обратная сортировка = новые первыми
    return fs
      .readdirSync(dir)
      .filter((f) => /\.png$/i.test(f))
      .sort()
      .reverse()
      .slice(0, 48)
      .flatMap((fileName) => {
        const img = nativeImage.createFromPath(path.join(dir, fileName));
        return img.isEmpty() ? [] : [{ fileName, thumb: img.resize({ width: 280 }).toDataURL() }];
      });
  });
  handle('instance:openScreenshot', async (id: string, file: string) => {
    if (!/\.png$/i.test(file)) throw new Error('Это не скриншот.');
    const err = await shell.openPath(safeChild(path.join(instanceDir(id), 'screenshots'), file));
    if (err) throw new Error(err);
  });

  handle('instance:latestLog', (id: string) => {
    const file = path.join(instanceDir(id), 'logs', 'latest.log');
    if (!fs.existsSync(file)) return '';
    return fs.readFileSync(file, 'utf8').split(/\r?\n/).slice(-1000).join('\n');
  });

  handle('mods:toggle', (id: string, file: string) => {
    stopped(id);
    toggleMod(id, file);
  });
  handle('mods:checkUpdates', (id: string) => checkUpdates(id));
  handle('mods:updateAll', async (id: string, selected: ModUpdate[]) => {
    stopped(id);
    modifyingMods.add(id);
    const key = `update:${id}`;
    const title = 'Обновление модов';
    try {
      const n = await updateMods(id, selected, (m) => reporter('modrinth', key, title, id)(m, null));
      finish('modrinth', key, title, `Обновлено: ${n}`, 'done', id);
      return n;
    } catch (e) {
      finish('modrinth', key, title, (e as Error).message, 'error', id);
      throw e;
    } finally { modifyingMods.delete(id); }
  });
  handle('modrinth:installModpack', async (projectId: string) => {
    let key = '';
    let title = '';
    try {
      const inst = await installModpack(projectId, (i) => {
        key = `create:${i.id}`;
        title = `Модпак ${i.name}`;
        emit('instances:changed', null);
        return reporter('create', key, title);
      });
      const tagged = { ...inst, packProject: projectId };
      saveInstance(tagged);
      await applyNew(tagged);
      finish('create', key, title, 'Готово к запуску', 'done');
      return tagged;
    } catch (e) {
      if (key) finish('create', key, title, `Ошибка: ${(e as Error).message}`, 'error');
      emit('instances:changed', null);
      throw e;
    }
  });

  handle('launchers:scan', async (kind: LauncherKind) => {
    let root: string | null;
    if (kind === 'folder') {
      const win = getWin();
      const opts: Electron.OpenDialogOptions = {
        title: 'Папка лаунчера или сборки',
        properties: ['openDirectory', 'showHiddenFiles'],
      };
      const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
      root = r.canceled ? null : (r.filePaths[0] ?? null);
    } else {
      const dir = kind === 'rich' ? '.richlauncher' : '.minecraft';
      root = path.join(app.getPath('appData'), dir);
    }
    return root && fs.existsSync(root) ? scanLauncher(root) : [];
  });
  handle('launchers:import', async (items: ExternalCandidate[]) => {
    const keys = new Map<string, string>();
    const r = await importExternal(items, (name, key, message, percent) => {
      keys.set(key, name);
      reporter('import', key, `Импорт: ${name}`)(message, percent);
    });
    for (const [key, name] of keys) {
      const failed = r.failed.find((f) => f.name === name);
      finish(
        'import',
        key,
        `Импорт: ${name}`,
        failed ? failed.error : 'Готово',
        failed ? 'error' : 'done',
      );
    }
    emit('instances:changed', null);
    return r;
  });
}
