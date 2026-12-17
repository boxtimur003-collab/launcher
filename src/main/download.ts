import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { log } from './logger';
import { APP_VERSION } from '../shared/config';

export const USER_AGENT = `TimorLauncher/${APP_VERSION}`;

export type Report = (message: string, percent: number | null) => void;

export function scaleReport(report: Report, from: number, to: number): Report {
  return (message, percent) =>
    report(message, percent === null ? null : from + ((to - from) * percent) / 100);
}

async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

/** В приложении сюда ставится net.fetch: он, в отличие от fetch из Node, ходит через системный прокси/VPN. */
let httpFetch: (url: string, init?: RequestInit) => Promise<Response> = (url, init) =>
  fetch(url, init);
export function setFetch(f: typeof httpFetch): void {
  httpFetch = f;
}

/** Сколько ждать ответа или следующей порции данных, прежде чем считать загрузку зависшей. */
const IDLE_MS = 60_000;

async function request(url: string, init?: RequestInit): Promise<Response> {
  const res = await httpFetch(url, {
    ...init,
    headers: { 'User-Agent': USER_AGENT, ...(init?.headers ?? {}) },
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText} — ${url}`);
  return res;
}

export async function fetchJson<T>(url: string): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await request(url, { signal: AbortSignal.timeout(IDLE_MS) });
      return (await res.json()) as T;
    } catch (e) {
      lastErr = e;
      await sleep(400 * attempt);
    }
  }
  throw new Error(`Не удалось загрузить данные: ${(lastErr as Error).message}`);
}

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await res.json()) as T;
}

export async function fetchText(url: string): Promise<string> {
  const res = await request(url);
  return await res.text();
}

export async function urlExists(url: string): Promise<boolean> {
  try {
    const res = await httpFetch(url, { method: 'HEAD', headers: { 'User-Agent': USER_AGENT } });
    return res.ok;
  } catch {
    return false;
  }
}

export function sha1File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha1');
    const s = fs.createReadStream(file);
    s.on('error', reject);
    s.on('data', (d) => h.update(d));
    s.on('end', () => resolve(h.digest('hex')));
  });
}

export interface DownloadOpts {
  sha1?: string;
  size?: number;
  /** если файл существует и совпадает размер — не проверять sha1 (для ассетов) */
  trustSize?: boolean;
}

export async function fileIsValid(dest: string, opts: DownloadOpts): Promise<boolean> {
  if (!fs.existsSync(dest)) return false;
  const st = fs.statSync(dest);
  if (opts.size !== undefined && opts.size > 0 && st.size !== opts.size) return false;
  if (opts.sha1) {
    if (opts.trustSize && opts.size !== undefined) return true;
    return (await sha1File(dest)).toLowerCase() === opts.sha1.toLowerCase();
  }
  return st.size > 0;
}

const downloads = new Map<string, Promise<void>>();

/** Один файл в один момент качает только один: иначе две установки портят общий `.part`. */
export async function downloadFile(
  url: string,
  dest: string,
  opts: DownloadOpts = {},
  onBytes?: (n: number) => void,
): Promise<void> {
  for (let other = downloads.get(dest); other; other = downloads.get(dest)) {
    await other.catch(() => undefined);
  }
  const job = fetchToFile(url, dest, opts, onBytes).finally(() => downloads.delete(dest));
  downloads.set(dest, job);
  return job;
}

async function fetchToFile(
  url: string,
  dest: string,
  opts: DownloadOpts,
  onBytes?: (n: number) => void,
): Promise<void> {
  if (await fileIsValid(dest, opts)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = dest + '.part';
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const abort = new AbortController();
    const stall = (): void => abort.abort(new Error('Сервер перестал отвечать'));
    let timer = setTimeout(stall, IDLE_MS);
    try {
      const res = await request(url, { signal: abort.signal });
      if (!res.body) throw new Error('Пустой ответ сервера');
      const body = Readable.fromWeb(res.body as unknown as WebReadableStream);
      body.on('data', (c: Buffer) => {
        clearTimeout(timer);
        timer = setTimeout(stall, IDLE_MS);
        onBytes?.(c.length);
      });
      await pipeline(body, fs.createWriteStream(tmp), { signal: abort.signal });
      if (opts.size !== undefined && opts.size > 0 && fs.statSync(tmp).size !== opts.size) {
        throw new Error('Размер файла не совпадает');
      }
      if (opts.sha1) {
        const actual = await sha1File(tmp);
        if (actual.toLowerCase() !== opts.sha1.toLowerCase()) {
          throw new Error(`SHA1 не совпадает (ожидалось ${opts.sha1}, получено ${actual})`);
        }
      }
      fs.renameSync(tmp, dest);
      return;
    } catch (e) {
      lastErr = e;
      log.warn(`Загрузка ${url} (попытка ${attempt}/3): ${(e as Error).message}`);
      try {
        fs.rmSync(tmp, { force: true });
      } catch {
        /* ignore */
      }
      await sleep(500 * attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(`Не удалось скачать ${path.basename(dest)}: ${(lastErr as Error).message}`);
}

export async function pool<T>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  let failure: unknown = null;
  const worker = async (): Promise<void> => {
    while (failure === null) {
      const i = next++;
      if (i >= items.length) return;
      try {
        await fn(items[i] as T, i);
      } catch (e) {
        failure = e;
        return;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (failure !== null) throw failure;
}
