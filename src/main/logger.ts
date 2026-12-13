import fs from 'node:fs';
import path from 'node:path';
import { logsDir } from './paths';

export const logFile = path.join(logsDir, 'timorlauncher.log');
const MAX_SIZE = 5 * 1024 * 1024;

function rotate(): void {
  try {
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > MAX_SIZE) {
      fs.renameSync(logFile, logFile + '.old');
    }
  } catch {
    /* ignore */
  }
}
rotate();

function write(level: string, msg: string): void {
  const line = `${new Date().toISOString()} [${level}] ${msg}\n`;
  try {
    fs.appendFileSync(logFile, line, 'utf8');
  } catch {
    /* ignore */
  }
  if (!process.env.VITE_DEV_SERVER_URL) return;
  console.log(line.trimEnd());
}

function fmt(e: unknown): string {
  if (e instanceof Error) return e.stack ?? e.message;
  return String(e);
}

export const log = {
  info: (m: string) => write('INFO', m),
  warn: (m: string) => write('WARN', m),
  error: (m: string, e?: unknown) => write('ERROR', e === undefined ? m : `${m}: ${fmt(e)}`),
};
