/**
 * Обновления из GitHub Releases и история коммитов репозитория.
 * Проверка идёт при каждом запуске, скачивание — по кнопке.
 */
import { app, net, dialog, BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import { log } from './logger';
import { runningIds } from './launch';
import { fetchJson } from './download';
import { markCommits, type GithubCommit } from './commits';
import { BUILD_REPO, BUILD_SHA } from '../shared/config';
import type { CleanupResult, CommitPage, UpdateState } from '../shared/types';
import { previewCleanup,commitCleanup,canceledCleanup } from './updateCleanup';
import { windowsCleanupOps } from './windowsCleanupNative';
import { boundedUpdateCheck, fetchUpdateJson, installedWindowsVersion, portableWindowsVersion, singleFlight, updateCheckMessage } from '../shared/updateCheck';

let state: UpdateState = {
  status: 'idle',
  version: null,
  percent: null,
  message: null,
  manual: false,
};
let cleanupBusy=false;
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
  if(cleanupBusy)throw Error('Сначала завершите очистку обновлений.');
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
  if(cleanupBusy)throw Error('Сначала завершите очистку обновлений.');
  if (state.status !== 'available' || state.manual) return;
  set({ status: 'downloading', percent: 0, transferred: undefined, total: undefined, bytesPerSecond: undefined });
  try{await autoUpdater.downloadUpdate();}catch(e){if(updateState().status==='downloading')set({status:'error',message:'Не удалось скачать обновление. Подробности в логе.'});throw e;}
}

export function installUpdate(): void {
  if(cleanupBusy)throw Error('Сначала завершите очистку обновлений.');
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

/** Preview/confirm only allowlisted updater files, then use an exact native
 * handle-bound delete. Renderer never provides filesystem paths. */
export async function cleanupUpdates(): Promise<CleanupResult> {
  if(process.platform!=='win32')throw Error('Очистка обновлений доступна только в Windows.');
  if(cleanupBusy)throw Error('Проверка очистки уже выполняется.');
  if(['checking','downloading','ready'].includes(state.status))throw Error('Сначала завершите проверку или установите обновление.');
  cleanupBusy=true;
  try {
    const preview=await previewCleanup({home:app.getPath('home'),localAppData:process.env.LOCALAPPDATA,
      portableDir:process.env.PORTABLE_EXECUTABLE_DIR,portableFile:process.env.PORTABLE_EXECUTABLE_FILE,version:app.getVersion()},windowsCleanupOps);
    if(!preview.entries.length)return {freed:0,removed:0,skipped:preview.skipped,cancelled:false,limited:preview.limited};
    const mb=(n:number)=>(n/1048576).toFixed(1)+' МБ';
    const list=preview.entries.map(x=>'• '+x.label+' ('+mb(x.size)+')').join('\n');
    const total=preview.entries.reduce((n,x)=>n+x.size,0);
    const opts:Electron.MessageBoxOptions={type:'warning',title:'Очистка обновлений',message:'Удалить только перечисленные файлы? ('+mb(total)+')',
      detail:list+'\n\nНастройки, вход, миры, моды и другие файлы не затрагиваются. Неизвестные/изменившиеся файлы и ссылки пропускаются.',
      buttons:['Отмена','Удалить перечисленные'],defaultId:0,cancelId:0,noLink:true};
    const win=BrowserWindow.getFocusedWindow();
    const result=win?await dialog.showMessageBox(win,opts):await dialog.showMessageBox(opts);
    if(result.response!==1)return canceledCleanup(preview);
    // Verify again after the user has seen the concrete list; a late updater
    // notification cannot make a current installation eligible for deletion.
    if(['checking','downloading','ready'].includes(state.status))throw Error('Появилось обновление. Очистка отменена.');
    return await commitCleanup(preview,windowsCleanupOps);
  } finally {cleanupBusy=false;}
}
