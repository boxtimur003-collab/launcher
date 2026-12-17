import fs from 'node:fs';
import path from 'node:path';

/**
 * Моды, которые лаунчер ставит сам, только если их ещё нет. После смены версии игры
 * или загрузчика старый jar не подходит: убираем, при запуске скачается нужный.
 */
export function dropManagedMods(gameDir: string): void {
  const mods = path.join(gameDir, 'mods');
  if (!fs.existsSync(mods)) return;
  for (const name of fs.readdirSync(mods)) {
    if (/(mcwifipnp|customskinloader).*\.jar$/i.test(name)) {
      fs.rmSync(path.join(mods, name), { force: true });
    }
  }
}
