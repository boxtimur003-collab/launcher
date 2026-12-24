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
    if (/customskinloader.*\.jar(\.timor-off)?$/i.test(name)) {
      fs.rmSync(path.join(mods, name), { force: true });
    }
  }
}

const OFF = '.timor-off';

/**
 * Автоустановка выключена: свои моды звонка удаляем (они копируются из лаунчера заново),
 * скины только отключаем переименованием, чтобы вернуть без скачивания.
 */
export function disableManagedMods(gameDir: string): void {
  const mods = path.join(gameDir, 'mods');
  if (!fs.existsSync(mods)) return;
  for (const name of fs.readdirSync(mods)) {
    const file = path.join(mods, name);
    if (/^timor-(call|fabric-api)-.*\.jar$/i.test(name)) fs.rmSync(file, { force: true });
    else if (/customskinloader.*\.jar$/i.test(name)) fs.renameSync(file, file + OFF);
  }
}

/** Автоустановку снова включили: возвращаем отключённое. */
export function restoreManagedMods(gameDir: string): void {
  const mods = path.join(gameDir, 'mods');
  if (!fs.existsSync(mods)) return;
  for (const name of fs.readdirSync(mods)) {
    // Never silently re-enable a retired or manually disabled LAN plugin.
    if (!/customskinloader.*\.jar\.timor-off$/i.test(name)) continue;
    const off = path.join(mods, name);
    const jar = off.slice(0, -OFF.length);
    // такой jar уже положили заново: отключённая копия не нужна
    if (fs.existsSync(jar)) fs.rmSync(off, { force: true });
    else fs.renameSync(off, jar);
  }
}
