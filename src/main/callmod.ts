/** Мод панели звонка: ставится перед каждым запуском и получает от лаунчера состояние звонка. */
import { app } from 'electron';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { modPreviewFrame } from './modPreviewFrame';
import { installCallModFiles } from './callmodInstall';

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

export const publishFrame = modPreviewFrame(path.join(os.homedir(), '.timorlauncher'));

export async function setupCallMod(gameDir: string, loader: string, mc: string): Promise<boolean> {
  const from = app.isPackaged
    ? path.join(process.resourcesPath, 'callmod')
    : path.join(app.getAppPath(), 'resources', 'callmod');
  return installCallModFiles(from,gameDir,loader,mc);
}
