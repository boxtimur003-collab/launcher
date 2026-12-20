/**
 * Значок в трее и работа в фоне. Пока лаунчер жив (пусть и свёрнут в трей), друзья видят вас
 * «в сети» и могут дозвониться; закрытый полностью лаунчер звонок принять не может.
 */
import { app, BrowserWindow, Menu, Notification, Tray, nativeImage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { log } from './logger';
import { getSettings } from './store';
import type { Settings } from '../shared/types';

let tray: Tray | null = null;
let getWin: () => BrowserWindow | null = () => null;
let quitting = false;

export const isQuitting = (): boolean => quitting;
export const markQuitting = (): void => {
  quitting = true;
};
export const trayAvailable = (): boolean => tray !== null;
/** Лаунчер запущен автозапуском: окно не показываем, он сразу в трее. */
export const startedHidden = (): boolean => process.argv.includes('--hidden');

export function showMainWindow(): void {
  const w = getWin();
  if (!w || w.isDestroyed()) return;
  if (!w.isVisible()) w.show();
  if (w.isMinimized()) w.restore();
  w.focus();
}

export function initTray(windowGetter: () => BrowserWindow | null, iconPath: string): void {
  getWin = windowGetter;
  if (!fs.existsSync(iconPath)) {
    log.warn('Значок для трея не найден: сворачивание в трей отключено.');
    return;
  }
  try {
    tray = new Tray(nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 }));
    tray.setToolTip('Тимор лаунчер');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Открыть лаунчер', click: showMainWindow },
        { type: 'separator' },
        { label: 'Выйти полностью', click: () => app.quit() },
      ]),
    );
    tray.on('click', showMainWindow);
  } catch (e) {
    tray = null;
    log.error('Не удалось создать значок в трее', e);
  }
}

/** Автозапуск с Windows. В portable-версии запускаем сам exe, а не временную распаковку. */
export function applyTraySettings(s: Settings): void {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return;
  try {
    app.setLoginItemSettings({
      openAtLogin: s.autostart,
      path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath,
      args: ['--hidden'],
    });
    // после переименования старая запись автозапуска (TimorLauncher) указывает на несуществующий exe
    if (process.platform === 'win32') {
      app.setLoginItemSettings({ openAtLogin: false, name: 'TimorLauncher' });
    }
  } catch (e) {
    log.warn(`Автозапуск не настроен: ${(e as Error).message}`);
  }
}

/** Крестик: прячем окно в трей, если так выбрано в настройках. Возвращает true, если закрытие отменено. */
export function hideInsteadOfClose(e: Electron.Event): boolean {
  if (quitting || !tray || !getSettings().closeToTray) return false;
  e.preventDefault();
  getWin()?.hide();
  tellOnce();
  return true;
}

function tellOnce(): void {
  const flag = path.join(app.getPath('userData'), 'tray-hint-shown');
  if (fs.existsSync(flag)) return;
  try {
    fs.writeFileSync(flag, '1');
    if (Notification.isSupported()) {
      new Notification({
        title: 'Тимор лаунчер работает в фоне',
        body: 'Так друзья видят вас в сети и могут дозвониться. Полностью выйти можно через значок в трее.',
      }).show();
    }
  } catch {
    /* подсказка необязательна */
  }
}
