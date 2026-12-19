/** Скины TimorLauncher в игре: мод CustomSkinLoader берёт PNG с локального адреса, а лаунчер — из базы. */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, join } from 'node:path';
import { writeFileAtomic } from './atomic';
import { downloadFile, fetchJson } from './download';
import { log } from './logger';
import { NAME_RE, nearestLower, parseCapePng, parseSkinPng, pickCape } from './skins-core';

const DB = 'https://launcher-timor-default-rtdb.asia-southeast1.firebasedatabase.app';
const FETCH_TIMEOUT = 6_000;
const HIT_TTL = 60_000;
const MISS_TTL = 20_000;
const CACHE_MAX = 300;

// ---------- локальный сервер ----------

interface Entry {
  png: Buffer | null;
  etag: string;
  at: number;
}

const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<Entry>>();

function remember(name: string, e: Entry): Entry {
  cache.delete(name);
  cache.set(name, e);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  return e;
}

async function loadAsset(kind: 'skin' | 'cape', nick: string): Promise<Entry> {
  const name = `${kind}:${nick}`;
  const old = cache.get(name);
  if (old && Date.now() - old.at < (old.png ? HIT_TTL : MISS_TTL)) return old;
  let job = inflight.get(name);
  if (!job) {
    job = (async () => {
      try {
        const load = async (): Promise<Buffer | null> => {
          if (kind === 'skin') {
            const data = await fetchJson<{ png?: unknown } | null>(`${DB}/skins/${nick}.json`);
            return parseSkinPng(data?.png);
          }
          // плащ лежит рядом со скином игрока; запасной вариант — прежний личный плащ создателя
          const own = await fetchJson<{ cape?: unknown } | null>(`${DB}/skins/${nick}.json`);
          const mine = parseCapePng(own?.cape);
          if (mine) return mine;
          const legacy = await fetchJson<Parameters<typeof pickCape>[1]>(`${DB}/capes.json`);
          return pickCape(null, legacy, nick);
        };
        const png = await Promise.race([
          load(),
          new Promise<never>((_, rej) =>
            setTimeout(() => rej(new Error('таймаут')), FETCH_TIMEOUT).unref(),
          ),
        ]);
        const etag = png ? `"${createHash('sha1').update(png).digest('hex')}"` : '';
        return remember(name, { png, etag, at: Date.now() });
      } catch (e) {
        log.warn(`${kind === 'skin' ? 'Скин' : 'Плащ'} ${nick}: ${(e as Error).message}`);
        // нет связи с базой — лучше показать прежний скин, чем ничего
        return old
          ? remember(name, { ...old, at: Date.now() - HIT_TTL + 5_000 })
          : { png: null, etag: '', at: 0 };
      } finally {
        inflight.delete(name);
      }
    })();
    inflight.set(name, job);
  }
  return job;
}

let port: Promise<number> | null = null;

function serve(): Promise<number> {
  if (port) return port;
  const p = new Promise<number>((resolve, reject) => {
    let own = 0;
    const server = createServer((req, res) => {
      const refuse = (code: number): void =>
        void res.writeHead(code, { 'Cache-Control': 'no-store' }).end();
      if (req.method !== 'GET' && req.method !== 'HEAD') return refuse(405);
      // игра (Java) не шлёт эти заголовки, а страница в браузере шлёт; чужой Host — подмена DNS
      if (req.headers.origin || req.headers['sec-fetch-site']) return refuse(403);
      if (req.headers.host !== `127.0.0.1:${own}`) return refuse(403);
      const m = /^\/(cape\/)?([A-Za-z0-9_]{3,16})\.png$/.exec(req.url ?? '');
      const name = m?.[2]?.toLowerCase();
      if (!name || !NAME_RE.test(name)) return refuse(404);
      void loadAsset(m?.[1] ? 'cape' : 'skin', name).then((e) => {
        if (!e.png) return refuse(404);
        const head = {
          ETag: e.etag,
          'Cache-Control': 'no-cache',
          'X-Content-Type-Options': 'nosniff',
        };
        if (req.headers['if-none-match'] === e.etag) return void res.writeHead(304, head).end();
        res
          .writeHead(200, { ...head, 'Content-Type': 'image/png', 'Content-Length': e.png.length })
          .end(req.method === 'HEAD' ? undefined : e.png);
      });
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      own = (server.address() as AddressInfo).port;
      resolve(own);
    });
    server.unref();
  });
  // неудачный запуск не должен залипать до перезапуска лаунчера
  p.catch(() => {
    port = null;
  });
  port = p;
  return p;
}

// ---------- мод ----------

interface ModFile {
  url: string;
  filename: string;
  primary: boolean;
  size?: number;
  hashes?: { sha1?: string };
}
interface ModVersion {
  game_versions: string[];
  date_published?: string;
  files: ModFile[];
}

const FALLBACK = 'timor-fallback-customskinloader-';
const BROKEN = 'timor-fallback-broken';

/** Fabric-сборка работает и в Quilt, а у части версий мода метки Quilt нет. */
function loaderFilter(loader: string): string[] {
  return loader === 'quilt' ? ['quilt', 'fabric'] : [loader];
}

async function modVersions(loader: string, mc?: string): Promise<ModVersion[]> {
  let q = `loaders=${encodeURIComponent(JSON.stringify(loaderFilter(loader)))}`;
  if (mc) q += `&game_versions=${encodeURIComponent(JSON.stringify([mc]))}`;
  return fetchJson<ModVersion[]>(
    `https://api.modrinth.com/v2/project/customskinloader/version?${q}`,
  );
}

function pickFile(v: ModVersion | undefined): ModFile | null {
  const f = v?.files.find((x) => x.primary) ?? v?.files[0];
  if (!f) return null;
  // файл берём только с CDN Modrinth и только .jar: имя потом идёт в путь
  const host = (() => {
    try {
      return new URL(f.url).hostname;
    } catch {
      return '';
    }
  })();
  return host === 'cdn.modrinth.com' && /\.jar$/i.test(f.filename) ? f : null;
}

async function fetchMod(file: ModFile, dest: string): Promise<void> {
  await downloadFile(file.url, dest, { sha1: file.hashes?.sha1, size: file.size });
}

async function installSkinMod(gameDir: string, loader: string, mc: string): Promise<void> {
  const mods = join(gameDir, 'mods');
  const found = readdirSync(mods).filter((n) => /customskinloader/i.test(n));
  // свой мод пользователя или точная версия уже стоит
  if (found.some((n) => !n.startsWith(FALLBACK))) return;
  const exact = pickFile((await modVersions(loader, mc))[0]);
  if (exact) {
    for (const n of found) rmSync(join(mods, n), { force: true });
    await fetchMod(exact, join(mods, basename(exact.filename)));
    return;
  }
  // своей сборки под эту версию ещё нет: пробуем сборку ближайшей прошлой версии
  if (found.length || existsSync(join(gameDir, BROKEN))) return;
  const all = await modVersions(loader);
  const prev = nearestLower(
    mc,
    all.flatMap((v) => v.game_versions),
  );
  const file = prev ? pickFile(all.find((v) => v.game_versions.includes(prev))) : null;
  if (!file) {
    log.warn(`Скины: для ${loader} ${mc} нет подходящей сборки CustomSkinLoader`);
    return;
  }
  log.info(`Скины: для ${mc} нет своей сборки мода, ставлю от ${prev}`);
  await fetchMod(file, join(mods, FALLBACK + basename(file.filename)));
}

/** Игра упала на старте с запасной сборкой: убираем её и больше не ставим. */
export function dropSkinFallback(gameDir: string): void {
  const mods = join(gameDir, 'mods');
  if (!existsSync(mods)) return;
  const found = readdirSync(mods).filter((n) => n.startsWith(FALLBACK));
  if (!found.length) return;
  for (const n of found) rmSync(join(mods, n), { force: true });
  writeFileSync(join(gameDir, BROKEN), '');
}

type Entry2 = { name?: unknown } & Record<string, unknown>;

function readConfig(file: string): Record<string, unknown> {
  if (!existsSync(file)) return {};
  try {
    const v: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* ниже: испорченный файл откладываем и пишем заново */
  }
  try {
    copyFileSync(file, `${file}.bad`);
  } catch {
    /* ignore */
  }
  return {};
}

export async function setupSkins(gameDir: string, loader: string, mc: string): Promise<void> {
  if (loader === 'vanilla') return;
  mkdirSync(join(gameDir, 'mods'), { recursive: true });
  await installSkinMod(gameDir, loader, mc);
  const dir = join(gameDir, 'CustomSkinLoader');
  mkdirSync(dir, { recursive: true });
  const cfg = join(dir, 'CustomSkinLoader.json');
  const old = readConfig(cfg);
  const listen = await serve();
  const ours = {
    name: 'TimorLauncher',
    type: 'Legacy',
    skin: `http://127.0.0.1:${listen}/{USERNAME}.png`,
    cape: `http://127.0.0.1:${listen}/cape/{USERNAME}.png`,
    checkPNG: false,
    model: 'auto',
  };
  const rest = Array.isArray(old['loadlist'])
    ? (old['loadlist'] as Entry2[]).filter(
        (x) => x && typeof x === 'object' && x.name !== ours.name,
      )
    : [{ name: 'Mojang', type: 'MojangAPI' }];
  writeFileAtomic(
    cfg,
    JSON.stringify({ ...old, enable: true, loadlist: [ours, ...rest] }, null, 2),
  );
}
