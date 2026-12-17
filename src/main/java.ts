import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import AdmZip from 'adm-zip';
import { runtimeDir } from './paths';
import { downloadFile, type Report } from './download';
import { log } from './logger';
import { getSettings } from './store';
import type { JavaInfo } from '../shared/types';

const JAVA_EXE = 'java.exe';

function probe(javaPath: string): Promise<JavaInfo | null> {
  return new Promise((resolve) => {
    execFile(
      javaPath,
      ['-version'],
      { timeout: 10000, windowsHide: true },
      (err, stdout, stderr) => {
        const out = `${stdout}\n${stderr}`;
        const m = /version "([^"]+)"/.exec(out);
        if (!m || (err && !m)) return resolve(null);
        const version = m[1] ?? '';
        const parts = version.split(/[._-]/);
        let major = Number(parts[0]);
        if (major === 1) major = Number(parts[1]);
        if (!Number.isFinite(major)) return resolve(null);
        resolve({ path: javaPath, major, version });
      },
    );
  });
}

function childDirs(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => path.join(dir, d.name));
  } catch {
    return [];
  }
}

function candidatePaths(): string[] {
  const out = new Set<string>();
  const add = (p: string): void => {
    if (fs.existsSync(p)) out.add(p);
  };
  const env = process.env;
  if (env.JAVA_HOME) add(path.join(env.JAVA_HOME, 'bin', JAVA_EXE));
  for (const p of (env.PATH ?? '').split(path.delimiter)) {
    if (p) add(path.join(p.replace(/"/g, ''), JAVA_EXE));
  }
  const pf = [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432].filter(
    Boolean,
  ) as string[];
  const vendors = [
    'Java',
    'Eclipse Adoptium',
    'Eclipse Foundation',
    'Microsoft',
    'Zulu',
    'BellSoft',
    'Amazon Corretto',
    'Semeru',
    'AdoptOpenJDK',
    'Temurin',
  ];
  for (const base of pf) {
    for (const v of vendors) {
      for (const d of childDirs(path.join(base, v))) add(path.join(d, 'bin', JAVA_EXE));
    }
  }
  const appData = env.APPDATA ?? '';
  const local = env.LOCALAPPDATA ?? '';
  for (const launcher of ['PrismLauncher', 'PolyMC', 'MultiMC']) {
    for (const d of childDirs(path.join(appData, launcher, 'java')))
      add(path.join(d, 'bin', JAVA_EXE));
  }
  // Официальный лаунчер Mojang
  for (const comp of childDirs(path.join(appData, '.minecraft', 'runtime'))) {
    for (const arch of childDirs(comp)) {
      for (const d of childDirs(arch)) add(path.join(d, 'bin', JAVA_EXE));
    }
  }
  for (const d of childDirs(path.join(local, 'Programs'))) {
    for (const j of childDirs(d)) add(path.join(j, 'bin', JAVA_EXE));
  }
  // Скачанные лаунчером
  for (const d of childDirs(runtimeDir)) add(path.join(d, 'bin', JAVA_EXE));
  return [...out];
}

let cache: { at: number; list: JavaInfo[] } | null = null;

export async function detectJava(force = false): Promise<JavaInfo[]> {
  if (!force && cache && Date.now() - cache.at < 60_000) return cache.list;
  const found = await Promise.all(candidatePaths().map(probe));
  const seen = new Set<string>();
  const list = found
    .filter((j): j is JavaInfo => j !== null)
    .filter((j) => {
      const key = `${j.major}:${j.version}:${path.dirname(path.dirname(j.path)).toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.major - a.major);
  cache = { at: Date.now(), list };
  return list;
}

function findJavaExe(root: string): string | null {
  const direct = path.join(root, 'bin', JAVA_EXE);
  if (fs.existsSync(direct)) return direct;
  for (const d of childDirs(root)) {
    const p = path.join(d, 'bin', JAVA_EXE);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const javaDownloads = new Map<number, Promise<string>>();

function downloadJava(major: number, report: Report): Promise<string> {
  let job = javaDownloads.get(major);
  if (!job) {
    job = fetchJava(major, report).finally(() => javaDownloads.delete(major));
    javaDownloads.set(major, job);
  }
  return job;
}

async function fetchJava(major: number, report: Report): Promise<string> {
  if (os.arch() !== 'x64')
    throw new Error('Автозагрузка Java поддерживается только для Windows x64.');
  const target = path.join(runtimeDir, `java-${major}`);
  const existing = findJavaExe(target);
  if (existing) return existing;

  report(`Скачивание Java ${major}…`, 0);
  const url = `https://api.adoptium.net/v3/binary/latest/${major}/ga/windows/x64/jre/hotspot/normal/eclipse`;
  const zipPath = path.join(runtimeDir, `java-${major}.zip`);
  await downloadFile(url, zipPath);
  report(`Распаковка Java ${major}…`, 80);
  const tmp = path.join(runtimeDir, `tmp-${major}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  new AdmZip(zipPath).extractAllTo(tmp, true);
  fs.rmSync(target, { recursive: true, force: true });
  const inner = childDirs(tmp)[0] ?? tmp;
  fs.renameSync(inner, target);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(zipPath, { force: true });
  const exe = findJavaExe(target);
  if (!exe) throw new Error(`Не удалось установить Java ${major}: java.exe не найден.`);
  cache = null;
  log.info(`Java ${major} установлена: ${exe}`);
  return exe;
}

/**
 * Выбирает Java для запуска.
 * Ручной путь (инстанс → настройки) всегда в приоритете.
 */
export async function pickJava(
  required: number,
  instanceJava: string,
  report: Report,
): Promise<string> {
  for (const manual of [instanceJava, getSettings().javaPath]) {
    if (!manual) continue;
    if (!fs.existsSync(manual)) {
      throw new Error(`Java не найдена по пути: ${manual}. Проверьте настройки.`);
    }
    const info = await probe(manual);
    if (!info) throw new Error(`Файл ${manual} не похож на Java. Выберите java.exe в настройках.`);
    if (info.major < required) {
      throw new Error(
        `Выбранная Java ${info.major} слишком старая: для этой версии нужна Java ${required}+. ` +
          'Выберите другую в настройках или очистите поле для автоподбора.',
      );
    }
    return manual;
  }
  const list = await detectJava();
  const exact = list.find((j) => j.major === required);
  if (exact) return exact.path;
  if (required >= 16) {
    const higher = list.filter((j) => j.major > required).sort((a, b) => a.major - b.major)[0];
    if (higher) return higher.path;
  }
  return await downloadJava(required, report);
}
