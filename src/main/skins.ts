/** Скины TimorLauncher в игре: мод CustomSkinLoader берёт PNG с локального адреса, а лаунчер — из базы. */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { downloadFile, fetchJson } from './download';

const DB = 'https://launcher-timor-default-rtdb.asia-southeast1.firebasedatabase.app';
let port: Promise<number> | null = null;

function serve(): Promise<number> {
  return (port ??= new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const name = /^\/([A-Za-z0-9_]{3,16})\.png$/.exec(req.url ?? '')?.[1];
      const none = (): void => void res.writeHead(404).end();
      if (!name) return none();
      void fetchJson<{ png?: string } | null>(`${DB}/skins/${name.toLowerCase()}.json`).then(
        (s) => {
          if (!s?.png) return none();
          res.writeHead(200, { 'Content-Type': 'image/png' }).end(Buffer.from(s.png, 'base64'));
        },
        none,
      );
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
    server.unref();
  }));
}

interface Version {
  files: { url: string; filename: string; primary: boolean }[];
}

/** Пока под новую версию игры нет своей сборки мода, пробуем сборку от предыдущей. */
const PREVIOUS: Record<string, string> = { '26.4': '26.3' };
const FALLBACK = 'timor-fallback-customskinloader-';
const BROKEN = 'timor-fallback-broken';

async function findSkinMod(loader: string, mc: string): Promise<Version['files'][number] | null> {
  const q = `loaders=${encodeURIComponent(`["${loader}"]`)}&game_versions=${encodeURIComponent(`["${mc}"]`)}`;
  const list = await fetchJson<Version[]>(
    `https://api.modrinth.com/v2/project/customskinloader/version?${q}`,
  );
  return list[0]?.files.find((f) => f.primary) ?? list[0]?.files[0] ?? null;
}

async function installSkinMod(gameDir: string, loader: string, mc: string): Promise<void> {
  const mods = join(gameDir, 'mods');
  const found = readdirSync(mods).filter((n) => /customskinloader/i.test(n));
  // свой мод пользователя или точная версия уже стоит
  if (found.some((n) => !n.startsWith(FALLBACK))) return;
  const exact = await findSkinMod(loader, mc);
  if (exact) {
    for (const n of found) rmSync(join(mods, n), { force: true });
    await downloadFile(exact.url, join(mods, exact.filename));
    return;
  }
  const prev = PREVIOUS[mc];
  if (found.length || !prev || existsSync(join(gameDir, BROKEN))) return;
  const file = await findSkinMod(loader, prev);
  if (file) await downloadFile(file.url, join(mods, FALLBACK + file.filename));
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

export async function setupSkins(gameDir: string, loader: string, mc: string): Promise<void> {
  if (loader === 'vanilla') return;
  mkdirSync(join(gameDir, 'mods'), { recursive: true });
  await installSkinMod(gameDir, loader, mc);
  const dir = join(gameDir, 'CustomSkinLoader');
  mkdirSync(dir, { recursive: true });
  const cfg = join(dir, 'CustomSkinLoader.json');
  const old = existsSync(cfg)
    ? (JSON.parse(readFileSync(cfg, 'utf8')) as { loadlist?: { name: string }[] })
    : {};
  const ours = {
    name: 'TimorLauncher',
    type: 'Legacy',
    skin: `http://127.0.0.1:${await serve()}/{USERNAME}.png`,
    checkPNG: false,
    model: 'auto',
  };
  const rest = old.loadlist?.filter((x) => x.name !== ours.name) ?? [
    { name: 'Mojang', type: 'MojangAPI' },
  ];
  writeFileSync(cfg, JSON.stringify({ ...old, enable: true, loadlist: [ours, ...rest] }, null, 2));
}
