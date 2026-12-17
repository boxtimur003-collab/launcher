/**
 * После обновления хранилище входа Firebase (IndexedDB) бывает повреждено, и Firebase молчит.
 * Поэтому при первом запуске новой сборки удаляем его. Только его: в той же папке данных
 * лежат сборки и миры, их трогать нельзя. Без electron, чтобы это можно было тестировать.
 */
import fs from 'node:fs';
import path from 'node:path';

export type FreshStart = 'same' | 'cleared' | 'failed';

export function freshStart(dataDir: string, build: string): FreshStart {
  const marker = path.join(dataDir, 'last-build');
  const db = path.join(dataDir, 'IndexedDB');
  const trash = `${db}.old`;
  const opts = { recursive: true, force: true, maxRetries: 5, retryDelay: 200 };
  try {
    if (fs.existsSync(marker) && fs.readFileSync(marker, 'utf8') === build) return 'same';
    fs.rmSync(trash, opts);
    // сначала переименование: занятая папка останется целой, а не удалится наполовину
    if (fs.existsSync(db)) fs.renameSync(db, trash);
    fs.writeFileSync(marker, build);
  } catch {
    return 'failed'; // метку не пишем: повторим при следующем запуске
  }
  try {
    fs.rmSync(trash, opts);
  } catch {
    /* остаток удалится при следующем обновлении */
  }
  return 'cleared';
}
