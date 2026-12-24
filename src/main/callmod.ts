/** Мод панели звонка: ставится перед каждым запуском и получает от лаунчера состояние звонка. */
import { app } from 'electron';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export async function publishCall(json: string): Promise<string> {
  const dir = path.join(os.homedir(), '.timorlauncher');
  await fs.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `call-${randomUUID()}.tmp`);
  try {
    await fs.writeFile(tmp, json);
    await fs.rename(tmp, path.join(dir, 'call.json'));
  } finally {
    await fs.rm(tmp, { force: true });
  }
  // команда из меню в игре: прочитали и удалили
  const cmd = path.join(dir, 'cmd.json');
  const claimed = path.join(dir, `cmd-${randomUUID()}.claimed`);
  // Claim the current command atomically; still return the live audio lease even without a command.
  let text = '';
  try {
    await fs.rename(cmd, claimed);
    try { text = await fs.readFile(claimed, 'utf8'); }
    finally { await fs.rm(claimed, { force: true }); }
  } catch { /* No command, or interrupted read. */ }
  // The mod uses a short lease only while its audio mixer is available. If Minecraft
  // exits, is suspended or disables alerts, the launcher takes over the ringtone.
  const alive = await fs.stat(path.join(dir, 'mod-sound.alive')).catch(() => null);
  const age = alive ? Date.now() - alive.mtimeMs : Infinity;
  const modSound = age >= -1000 && age < 2500;
  let command: { action?: string; arg?: string } = {};
  if (text) {
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed?.action === 'string' && typeof parsed?.arg === 'string')
        command = { action: parsed.action, arg: parsed.arg };
    } catch { /* a partial command is ignored */ }
  }
  return JSON.stringify({ ...command, modSound });
}

export async function publishFrame(bytes: Uint8Array): Promise<void> {
  const file = path.join(os.homedir(), '.timorlauncher', 'frame.bin');
  if (bytes.length === 0) await fs.rm(file, { force: true });
  else if (bytes.length <= 2 + 160 * 90 * 3) await fs.writeFile(file, bytes);
}

export async function setupCallMod(gameDir: string, loader: string, mc: string): Promise<boolean> {
  const forge = loader === 'forge';
  if (!forge && loader !== 'fabric' && loader !== 'quilt') return false;
  const from = app.isPackaged
    ? path.join(process.resourcesPath, 'callmod')
    : path.join(app.getAppPath(), 'resources', 'callmod');
  const mods = path.join(gameDir, 'mods');
  await fs.mkdir(mods, { recursive: true });
  // убираем свои прошлые копии: версия игры могла смениться
  for (const f of await fs.readdir(mods))
    if (/^timor-(call|fabric-api)-.*\.jar$/.test(f)) await fs.rm(path.join(mods, f));
  const jar = `timor-call-${forge ? 'forge-' : ''}${mc}.jar`;
  if (!(await fs.stat(path.join(from, jar)).catch(() => null))) return false;
  const hasApi = forge || (await fs.readdir(mods)).some((f) => /^fabric-api.*\.jar$/i.test(f));
  for (const f of hasApi ? [jar] : [jar, `timor-fabric-api-${mc}.jar`])
    await fs.copyFile(path.join(from, f), path.join(mods, f));
  return true;
}
