/**
 * Обновления из GitHub Releases и история коммитов репозитория.
 * Проверка идёт при каждом запуске, скачивание — по кнопке.
 */
import { app, net } from 'electron';
import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { autoUpdater } from 'electron-updater';
import { log } from './logger';
import { runningIds } from './launch';
import { fetchJson } from './download';
import { isNewerVersion, markCommits, type GithubCommit } from './commits';
import { BUILD_REPO, BUILD_SHA } from '../shared/config';
import type { CommitPage, UpdateState } from '../shared/types';
import { boundedUpdateCheck, fetchUpdateJson, installedWindowsVersion, portableWindowsVersion, singleFlight, updateCheckMessage } from '../shared/updateCheck';

let state: UpdateState = {
  status: 'idle',
  version: null,
  percent: null,
  message: null,
  manual: false,
};
let notify: (s: UpdateState) => void = () => undefined;

function set(patch: Partial<UpdateState>): void {
  state = { ...state, message: null, ...patch };
  if(state.status!=='downloading'){delete state.transferred;delete state.total;delete state.bytesPerSecond;}
  notify(state);
}

const isPortable = (): boolean => Boolean(process.env.PORTABLE_EXECUTABLE_DIR);

export function updateState(): UpdateState {
  return state;
}

/** The IPC result is authoritative even when a renderer missed an event. */
const runCheck = singleFlight(async (): Promise<UpdateState> => {
  if (!app.isPackaged || !BUILD_REPO) {
    set({ status: 'unsupported', version: null, percent: null, manual: false,
      message: 'Обновления работают в сборке из GitHub Actions.' });
    return state;
  }
  if (state.status === 'downloading' || state.status === 'ready') return state;
  const portable = isPortable();
  set({ status: 'checking', version: null, percent: null, manual: false });
  try {
    const version = portable
      ? portableWindowsVersion(await fetchUpdateJson(net.fetch.bind(net),
          `https://api.github.com/repos/${BUILD_REPO}/releases/latest`), app.getVersion(), BUILD_REPO)
      : installedWindowsVersion(await boundedUpdateCheck(autoUpdater.checkForUpdates()), app.getVersion());
    set({ status: version ? 'available' : 'latest', version, percent: null, manual: portable && !!version });
  } catch (e) {
    log.warn(`Проверка обновлений: ${(e as Error).message}`);
    set({ status: 'error', version: null, percent: null, manual: false, message: updateCheckMessage(e) });
  }
  return state;
});
export function checkForUpdate(): Promise<UpdateState> { return runCheck(); }

export async function downloadUpdate(): Promise<void> {
  if (state.status !== 'available' || state.manual) return;
  set({ status: 'downloading', percent: 0, transferred: undefined, total: undefined, bytesPerSecond: undefined });
  try{await autoUpdater.downloadUpdate();}catch(e){if(updateState().status==='downloading')set({status:'error',message:'Не удалось скачать обновление. Подробности в логе.'});throw e;}
}

export function installUpdate(): void {
  if (state.status !== 'ready') throw new Error('Обновление ещё не скачано.');
  if (runningIds().length > 0) throw new Error('Сначала закройте игру.');
  // тихая установка и повторный запуск
  autoUpdater.quitAndInstall(true, true);
}

export async function listCommits(page: number): Promise<CommitPage> {
  if (!BUILD_REPO) return { commits: [], hasMore: false };
  const perPage = 100;
  const raw = await fetchJson<GithubCommit[]>(
    `https://api.github.com/repos/${BUILD_REPO}/commits?per_page=${perPage}&page=${Math.max(1, Math.floor(page))}`,
  );
  return { commits: markCommits(raw, BUILD_SHA), hasMore: raw.length === perPage };
}

export function initUpdater(onChange: (s: UpdateState) => void): void {
  notify = onChange;
  if (!app.isPackaged || !BUILD_REPO) return;
  autoUpdater.autoDownload = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;
  // ставим только по кнопке
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on('download-progress', (p) =>
    set({ status: 'downloading', percent: Math.round(p.percent), transferred:p.transferred,total:p.total,bytesPerSecond:p.bytesPerSecond }),
  );
  autoUpdater.on('update-downloaded', (i) => {
    set({ status: 'ready', version: i.version, percent: 100 });
  });
  autoUpdater.on('error', (e) => {
    log.error('Автообновление', e);
    // Check errors are handled by the bounded IPC promise; ignore late check events.
    if (state.status === 'downloading' || state.status === 'ready')
      set({ status: 'error', message: 'Не удалось обновиться. Подробности в логе.' });
  });
  void checkForUpdate();
}

/** Удаляет только остатки обновлений: скачанные установщики и старые portable-версии. */
export async function cleanupUpdates(): Promise<number> {
  if (['downloading', 'ready'].includes(state.status))
    throw new Error('Сначала установите обновление.');
  let freed = 0;
  const drop = async (path: string): Promise<void> => {
    const s = await stat(path).catch(() => null);
    if (!s) return;
    if (s.isDirectory()) {
      for (const n of await readdir(path)) await drop(join(path, n));
      return;
    }
    await rm(path).then(
      () => (freed += s.size),
      () => undefined,
    );
  };
  const local = process.env.LOCALAPPDATA;
  // кэш обновлений называется по имени пакета: старый (timorlauncher) и новый (timurcalls)
  if (local) {
    await drop(join(local, 'timorlauncher-updater'));
    await drop(join(local, 'timurcalls-updater'));
  }
  const dir = process.env.PORTABLE_EXECUTABLE_DIR;
  if (dir) {
    for (const n of await readdir(dir)) {
      const old = /^(?:TimorLauncher|TimurCalls)\D*(\d+\.\d+\.\d+)[^\\/]*\.exe$/i.exec(n)?.[1];
      if (old && isNewerVersion(app.getVersion(), old)) await drop(join(dir, n));
    }
  }
  return freed;
}
