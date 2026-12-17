import fs from 'node:fs';

/** Пишет через временный файл: сбой посреди записи не портит старый. */
export function writeFileAtomic(file: string, data: string | Uint8Array): void {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}
