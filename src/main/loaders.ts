import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import AdmZip from 'adm-zip';
import { sharedDir, versionsDir } from './paths';
import {
  downloadFile,
  fetchJson,
  fetchText,
  scaleReport,
  urlExists,
  type Report,
} from './download';
import { installVersion, loadVersion, versionJsonPath } from './mojang';
import { pickJava } from './java';
import { log } from './logger';
import type { Loader } from '../shared/types';
import { neoForgePrefix } from './neoforge';
import { explainPublicLoaderError } from './loaderNetworkError';

const FABRIC_META = 'https://meta.fabricmc.net/v2';
const QUILT_META = 'https://meta.quiltmc.org/v3';
const FORGE_MAVEN = 'https://maven.minecraftforge.net/net/minecraftforge/forge';
const NEO_MAVEN = 'https://maven.neoforged.net/releases/net/neoforged';

// ---------- список версий ----------

export async function listLoaderVersions(loader: Loader, mc: string): Promise<string[]> {
  switch (loader) {
    case 'vanilla':
      return [];
    case 'fabric': {
      const r = await fetchJson<{ loader: { version: string } }[]>(
        `${FABRIC_META}/versions/loader/${encodeURIComponent(mc)}`,
      ).catch((e: unknown) => { throw explainPublicLoaderError('fabric', e); });
      return r.map((x) => x.loader.version);
    }
    case 'quilt': {
      const r = await fetchJson<{ loader: { version: string } }[]>(
        `${QUILT_META}/versions/loader/${encodeURIComponent(mc)}`,
      ).catch((e: unknown) => { throw explainPublicLoaderError('quilt', e); });
      return r.map((x) => x.loader.version);
    }
    case 'forge': {
      const xml = await fetchText(`${FORGE_MAVEN}/maven-metadata.xml`);
      return [...xml.matchAll(/<version>([^<]+)<\/version>/g)]
        .map((m) => m[1] ?? '')
        .filter((v) => v.startsWith(`${mc}-`))
        .map((v) => v.slice(mc.length + 1).split('-')[0] ?? '')
        .filter(Boolean)
        .reverse();
    }
    case 'neoforge': {
      const xml = await fetchText(`${NEO_MAVEN}/neoforge/maven-metadata.xml`);
      const prefix = neoForgePrefix(mc);
      const all = [...xml.matchAll(/<version>([^<]+)<\/version>/g)].map((m) => m[1] ?? '');
      const modern = all.filter((v) => v.startsWith(prefix));
      if (modern.length > 0) return modern.reverse();
      if (mc === '1.20.1') {
        const legacy = await fetchText(`${NEO_MAVEN}/forge/maven-metadata.xml`);
        return [...legacy.matchAll(/<version>([^<]+)<\/version>/g)]
          .map((m) => m[1] ?? '')
          .filter((v) => v.startsWith('1.20.1-'))
          .map((v) => v.slice('1.20.1-'.length))
          .reverse();
      }
      return [];
    }
  }
}

// ---------- Fabric / Quilt ----------

async function installFabricLike(
  kind: 'fabric' | 'quilt',
  mc: string,
  loaderVersion: string,
  report: Report,
): Promise<string> {
  const base = kind === 'fabric' ? FABRIC_META : QUILT_META;
  const url = `${base}/versions/loader/${encodeURIComponent(mc)}/${encodeURIComponent(loaderVersion)}/profile/json`;
  report(`Получение профиля ${kind === 'fabric' ? 'Fabric' : 'Quilt'}…`, 0);
  const profile = await fetchJson<{ id: string; inheritsFrom?: string }>(url)
    .catch((e: unknown) => { throw explainPublicLoaderError(kind, e); });
  if (!profile.id) throw new Error('Сервер вернул некорректный профиль загрузчика.');
  const file = versionJsonPath(profile.id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(profile, null, 2), 'utf8');
  return profile.id;
}

// ---------- Forge / NeoForge (через официальный installer) ----------

function ensureLauncherProfiles(): void {
  const p = path.join(sharedDir, 'launcher_profiles.json');
  if (!fs.existsSync(p)) {
    fs.writeFileSync(p, JSON.stringify({ profiles: {}, version: 3 }), 'utf8');
  }
}

function snapshotVersions(): Set<string> {
  try {
    return new Set(fs.readdirSync(versionsDir));
  } catch {
    return new Set();
  }
}

let installerQueue: Promise<unknown> = Promise.resolve();

/** Установщики пишут в общую папку, а версию ищем по разнице «до/после»: по одному. */
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = installerQueue.then(fn);
  installerQueue = run.catch(() => undefined);
  return run;
}

interface InstallerLibrary {
  downloads?: { artifact?: { path?: string; url?: string; sha1?: string; size?: number } };
}

/**
 * Качаем библиотеки установщика сами, с повторами: сам он сдаётся после первого сбоя сети,
 * а уже лежащие на диске файлы пропускает.
 */
async function prefetchLibraries(jar: string, report: Report): Promise<void> {
  const zip = new AdmZip(jar);
  const libs = ['install_profile.json', 'version.json'].flatMap((name) => {
    const text = zip.getEntry(name)?.getData().toString('utf8');
    return text ? ((JSON.parse(text) as { libraries?: InstallerLibrary[] }).libraries ?? []) : [];
  });
  const root = path.join(sharedDir, 'libraries');
  let done = 0;
  for (const lib of libs) {
    report(`Библиотеки установщика: ${++done} из ${libs.length}`, null);
    const a = lib.downloads?.artifact;
    if (!a?.url || !a.path) continue;
    const dest = path.join(root, a.path);
    if (!dest.startsWith(root + path.sep)) continue;
    await downloadFile(a.url, dest, { sha1: a.sha1, size: a.size }).catch((e: unknown) => {
      // не вышло: пусть попробует сам установщик
      log.info(`Не скачалась библиотека ${a.url}: ${String(e)}`);
    });
  }
}

function runInstaller(javaPath: string, jar: string, label: string, report: Report): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(javaPath, ['-Djava.net.useSystemProxies=true', '-jar', jar, '--installClient', sharedDir], {
      cwd: sharedDir,
      windowsHide: true,
    });
    const tail: string[] = [];
    const onData = (buf: Buffer): void => {
      for (const raw of buf.toString('utf8').split(/\r?\n/)) {
        const line = raw.trim();
        if (!line) continue;
        tail.push(line);
        if (tail.length > 30) tail.shift();
        log.info(`[${label} installer] ${line}`);
        report(`${label}: ${line.slice(0, 80)}`, null);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (e) =>
      reject(new Error(`Не удалось запустить установщик ${label}: ${e.message}`)),
    );
    child.on('close', (code) => {
      if (code === 0) return resolve();
      reject(
        new Error(
          `Установщик ${label} завершился с кодом ${code}. Последние строки:\n${tail.slice(-6).join('\n')}`,
        ),
      );
    });
  });
}

async function installViaInstaller(
  loader: 'forge' | 'neoforge',
  mc: string,
  loaderVersion: string,
  javaMajor: number,
  instanceJava: string,
  report: Report,
): Promise<string> {
  const label = loader === 'forge' ? 'Forge' : 'NeoForge';
  const candidates =
    loader === 'forge'
      ? [
          `${FORGE_MAVEN}/${mc}-${loaderVersion}/forge-${mc}-${loaderVersion}-installer.jar`,
          `${FORGE_MAVEN}/${mc}-${loaderVersion}-${mc}/forge-${mc}-${loaderVersion}-${mc}-installer.jar`,
        ]
      : [
          `${NEO_MAVEN}/neoforge/${loaderVersion}/neoforge-${loaderVersion}-installer.jar`,
          `${NEO_MAVEN}/forge/${mc}-${loaderVersion}/forge-${mc}-${loaderVersion}-installer.jar`,
        ];
  let url: string | null = null;
  for (const c of candidates) {
    if (await urlExists(c)) {
      url = c;
      break;
    }
  }
  if (!url) {
    throw new Error(`${label} ${loaderVersion} для Minecraft ${mc} не найден на сервере.`);
  }
  report(`Скачивание установщика ${label}…`, 0);
  const jar = path.join(sharedDir, 'installers', path.basename(url));
  await downloadFile(url, jar);

  const java = await pickJava(javaMajor, instanceJava, scaleReport(report, 0, 5));
  const id = await exclusive(async () => {
    ensureLauncherProfiles();
    const before = snapshotVersions();
    report(`Установка ${label}…`, 10);
    await prefetchLibraries(jar, report);
    for (let attempt = 1; ; attempt++) {
      try {
        await runInstaller(java, jar, label, report);
        break;
      } catch (e) {
        if (attempt === 3) throw e;
        report(`Повторная установка ${label}…`, 10);
      }
    }

    const after = [...snapshotVersions()].filter((v) => !before.has(v));
    const needle = loader === 'forge' ? 'forge' : 'neoforge';
    let found =
      after.find((v) => v.toLowerCase().includes(needle) && v.includes(loaderVersion)) ??
      after.find((v) => v.toLowerCase().includes(needle));
    if (!found) {
      // Версия уже была установлена ранее — ищем среди существующих.
      found = [...snapshotVersions()].find(
        (v) => v.toLowerCase().includes(needle) && v.includes(loaderVersion),
      );
    }
    return found;
  });
  if (!id) throw new Error(`${label} установлен, но версия не найдена в папке versions.`);
  return id;
}

// ---------- публичный API ----------

export async function installLoader(
  loader: Loader,
  mc: string,
  loaderVersion: string | null,
  instanceJava: string,
  report: Report,
): Promise<string> {
  if (loader === 'vanilla') {
    await installVersion(mc, report);
    return mc;
  }
  if (!loaderVersion) throw new Error('Не указана версия загрузчика.');
  const vanilla = scaleReport(report, 0, 55);
  const loaderReport = scaleReport(report, 55, 85);
  const libsReport = scaleReport(report, 85, 100);

  report(`Скачивание Minecraft ${mc}…`, 0);
  const base = await installVersion(mc, vanilla);

  const label = { fabric: 'Fabric', quilt: 'Quilt', forge: 'Forge', neoforge: 'NeoForge' }[loader];
  report(`Установка ${label}…`, 55);
  let versionId: string;
  if (loader === 'fabric' || loader === 'quilt') {
    versionId = await installFabricLike(loader, mc, loaderVersion, loaderReport);
  } else {
    versionId = await installViaInstaller(
      loader,
      mc,
      loaderVersion,
      base.javaVersion?.majorVersion ?? 8,
      instanceJava,
      loaderReport,
    );
  }
  await loadVersion(versionId); // проверка, что JSON читается
  report('Загрузка библиотек загрузчика…', 85);
  await installVersion(versionId, libsReport).catch((e: unknown) => {
    if (loader === 'fabric' || loader === 'quilt') throw explainPublicLoaderError(loader, e);
    throw e;
  });
  return versionId;
}
