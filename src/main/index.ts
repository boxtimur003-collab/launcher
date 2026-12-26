import {registerLocalAssistant,bindLocalAssistantWindow} from './localAssistant';
import {registerLocalAiScheme} from './localAssistantRunner';
import './paths';
import { initScreenCapture } from './screen';
import { app, BrowserWindow, net, session, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { setFetch } from './download';
import { registerIpc, isSafeExternal } from './ipc';
import { registerLocalVpnIpc } from './vpn/localIpc';
import { log } from './logger';
import { dataDir } from './paths';
import { freshStart } from './freshStart';
import { BUILD_SHA } from '../shared/config';
import { initUpdater } from './updater';
import { getSettings } from './store';
import {
  applyTraySettings,
  hideInsteadOfClose,
  initTray,
  markQuitting,
  showMainWindow,
  startedHidden,
  trayAvailable,
} from './tray';

registerLocalAiScheme();
const devUrl = process.env.VITE_DEV_SERVER_URL;
let mainWindow: BrowserWindow | null = null;
let localVpn:ReturnType<typeof registerLocalVpnIpc>|null=null;

process.on('uncaughtException', (e) => log.error('uncaughtException', e));
process.on('unhandledRejection', (e) => log.error('unhandledRejection', e));

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showMainWindow());
  app.on('before-quit', markQuitting);

  // Record the build only. Never clear Chromium/Firebase storage on update.
  if (app.isPackaged) {
    const result = freshStart(dataDir, `${app.getVersion()} ${BUILD_SHA}`);
    if (result === 'recorded') log.info('Новая сборка: локальные данные и вход сохранены без изменений');
    if (result === 'failed') log.warn('Не удалось записать метку сборки; запуск продолжен');
  }

  void app.whenReady().then(() => {
    // без этого уведомления Windows подписаны не лаунчером (особенно в portable-версии)
    if (process.platform === 'win32') app.setAppUserModelId('com.timurcalls.app');
    log.info(`Timor Launcher ${app.getVersion()} запущен`);
    if (!devUrl) {
      // YouTube не играет без Referer, а у страницы из file:// его нет
      session.defaultSession.webRequest.onBeforeSendHeaders(
        { urls: ['https://www.youtube.com/*'] },
        (details, cb) =>
          cb({
            requestHeaders: { ...details.requestHeaders, Referer: 'https://timurcall.web.app/' },
          }),
      );
      session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
        // наша политика не должна попадать на страницы плееров внутри кинозала
        if (!details.url.startsWith('file:')) return cb({});
        cb({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [
              "default-src 'self'; img-src 'self' data: https://cdn.modrinth.com; " +
                "style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self' data:; media-src 'self' data: blob: https:; " +
                'frame-src https://www.youtube.com https://rutube.ru https://embed.reddit.com https://timurcall.web.app; ' +
                "object-src 'none'; base-uri 'none'; form-action 'none'; " +
                // только Firebase: вход, Firestore и Realtime Database
                // https: — адрес своего видеосервера задаётся в настройках кинозала
                'connect-src https: https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com ' +
                'https://*.firebasedatabase.app wss://*.firebasedatabase.app https://europe-west1-launcher-timor.cloudfunctions.net',
            ],
          },
        });
      });
    }
    // микрофон, камера и экран нужны для звонков, остальное окну не выдаём
    initScreenCapture();
    session.defaultSession.setPermissionRequestHandler((_wc, permission, cb, details) => {
      void details;
      cb(['media', 'display-capture', 'fullscreen'].includes(permission));
    });
    session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'media');
    setFetch((url, init) => net.fetch(url, init));
    registerIpc(() => mainWindow);
    registerLocalAssistant(() => mainWindow);
    localVpn=registerLocalVpnIpc(()=>mainWindow,path.join(__dirname,'../renderer/index.html'));
    createWindow();
    initTray(() => mainWindow, path.join(__dirname, '../../build/icon.png'));
    applyTraySettings(getSettings());
    initUpdater((s) => mainWindow?.webContents.send('update', s));
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => app.quit());
}

function createWindow(): void {
  const iconPath = path.join(__dirname, '../../build/icon.png');
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 980,
    minHeight: 640,
    frame: false,
    show: false,
    backgroundColor: '#121216',
    title: 'Timor Launcher',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      // Call signaling and the Minecraft bridge must keep ticking while the launcher is in the tray.
      backgroundThrottling: false,
    },
  });
  localVpn?.trackWindow(mainWindow);
  mainWindow.once('ready-to-show', () => {
    // автозапуск с Windows: остаёмся в трее, окно покажем по клику или при звонке
    if (!(startedHidden() && trayAvailable())) mainWindow?.show();
  });
  mainWindow.on('close', (e) => {
    hideInsteadOfClose(e);
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  bindLocalAssistantWindow(mainWindow);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternal(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (devUrl && url.startsWith(devUrl)) return;
    e.preventDefault();
  });
  if (devUrl) void mainWindow.loadURL(devUrl);
  else void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
}
