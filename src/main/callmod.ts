/** Мод панели звонка: ставится перед каждым запуском и получает от лаунчера состояние звонка. */
import { app } from 'electron';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export async function publishCall(json: string): Promise<string> {
  const dir = path.join(os.homedir(), '.timorlauncher');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'call.json'), json);
  // команда из меню в игре: прочитали и удалили
  const cmd = path.join(dir, 'cmd.json');
  const text = await fs.readFile(cmd, 'utf8').catch(() => '');
  if (text) await fs.rm(cmd, { force: true });
  return text;
}

export async function setupCallMod(gameDir: string, loader: string, mc: string): Promise<void> {
  const forge = loader === 'forge';
  if (!forge && loader !== 'fabric' && loader !== 'quilt') return;
  const from = app.isPackaged
    ? path.join(process.resourcesPath, 'callmod')
    : path.join(app.getAppPath(), 'resources', 'callmod');
  const mods = path.join(gameDir, 'mods');
  await fs.mkdir(mods, { recursive: true });
  // убираем свои прошлые копии: версия игры могла смениться
  for (const f of await fs.readdir(mods))
    if (/^timor-(call|fabric-api)-.*\.jar$/.test(f)) await fs.rm(path.join(mods, f));
  const jar = `timor-call-${forge ? 'forge-' : ''}${mc}.jar`;
  if (!(await fs.stat(path.join(from, jar)).catch(() => null))) return;
  const hasApi = forge || (await fs.readdir(mods)).some((f) => /^fabric-api.*\.jar$/i.test(f));
  for (const f of hasApi ? [jar] : [jar, `timor-fabric-api-${mc}.jar`])
    await fs.copyFile(path.join(from, f), path.join(mods, f));
}
