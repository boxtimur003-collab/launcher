import { app } from 'electron';
import path from 'node:path';
import fs from 'node:fs';

// Единая папка данных: %APPDATA%/TimorLauncher (и для portable-сборки тоже).
// Имя папки НЕ менялось при переименовании в TimurCalls: иначе пропали бы настройки и инстансы.
app.setPath('userData', path.join(app.getPath('appData'), 'TimorLauncher'));

export const dataDir = app.getPath('userData');
export const sharedDir = path.join(dataDir, 'shared');
export const runtimeDir = path.join(dataDir, 'runtime');
export const logsDir = path.join(dataDir, 'logs');
export const defaultInstancesDir = path.join(dataDir, 'instances');

for (const d of [dataDir, sharedDir, runtimeDir, logsDir]) {
  fs.mkdirSync(d, { recursive: true });
}

export const versionsDir = path.join(sharedDir, 'versions');
export const librariesDir = path.join(sharedDir, 'libraries');
export const assetsDir = path.join(sharedDir, 'assets');
