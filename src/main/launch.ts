import {isAssistantMutating} from './assistantInstanceGuard';
import { BrowserWindow, dialog } from 'electron';
import { showMainWindow, trayAvailable } from './tray';
import fs from 'node:fs';
import { dropSkinFallback, setupSkins } from './skins';
import { setupLan } from './lanmod';
import { activeLegacyLan, disableLegacyLan } from './legacyLan';
import { supportsTimorWorld } from '../shared/timorWorldVersions';
import { setupCallMod } from './callmod';
import { disableManagedMods, restoreManagedMods } from './managed-mods';
import path from 'node:path';
import os from 'node:os';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { assetsDir, librariesDir } from './paths';
import { getSettings } from './store';
import { pickJava } from './java';
import {
  ensureInstalled,
  getInstance,
  instanceDir,
  isFilling,
  isInstalling,
  saveInstance,
} from './instances';
import { lineSplitter } from './lines';
import {
  collectLibraries,
  loadVersion,
  prepareLegacyAssets,
  prepareNatives,
  rulesAllow,
  versionJarPath,
  type Arg,
  type ResolvedVersion,
} from './mojang';
import { log } from './logger';
import { offlineUuid } from './offline';
import { adoptPlayerData, splitArgs } from './gamedata';
import { APP_NAME, APP_VERSION } from '../shared/config';
import type { Report } from './download';
import type { GameExitEvent } from '../shared/types';
import type { Activity, JoinTarget } from '../shared/activity';
import { ActivityWatcher } from './gameWatch';
import { analyzeCrash, isCrashClue } from '../shared/crashDiagnosis';
import { snapshotCrashArtifacts, freshCrashLines } from './crashArtifacts';
import { activeModArchives, inspectLaunchFiles, explainPreparation, type LaunchStage } from './launchPreflight';

function substitute(s: string, vars: Record<string, string>): string {
  return s.replace(/\$\{([^}]+)\}/g, (m, k: string) => vars[k] ?? m);
}

function flattenArgs(list: Arg[] | undefined, features: Record<string, boolean> = {}): string[] {
  const out: string[] = [];
  for (const a of list ?? []) {
    if (typeof a === 'string') {
      out.push(a);
    } else if (rulesAllow(a.rules, features)) {
      out.push(...(Array.isArray(a.value) ? a.value : [a.value]));
    }
  }
  return out;
}

export interface LaunchPlan {
  java: string;
  args: string[];
  cwd: string;
}

export function buildLaunchPlan(
  v: ResolvedVersion,
  versionId: string,
  gameDir: string,
  javaPath: string,
  ramMb: number,
  nickname: string,
  join?: JoinTarget,
): LaunchPlan {
  const { classpath } = collectLibraries(v);
  const cp = [...new Set([...classpath.map((l) => l.file), versionJarPath(v.jarId)])];
  const nativesDir = prepareNatives(v, versionId);
  const assetsRoot = prepareLegacyAssets(v, gameDir);

  const vars: Record<string, string> = {
    auth_player_name: nickname,
    version_name: versionId,
    game_directory: gameDir,
    assets_root: assetsRoot,
    game_assets: assetsRoot,
    assets_index_name: v.assetIndex?.id ?? v.assets ?? 'legacy',
    auth_uuid: offlineUuid(nickname),
    auth_access_token: '0',
    auth_session: '0',
    auth_xuid: '0',
    clientid: '0',
    user_type: 'legacy',
    user_properties: '{}',
    version_type: v.type ?? 'release',
    natives_directory: nativesDir,
    launcher_name: APP_NAME,
    launcher_version: APP_VERSION,
    classpath: cp.join(';'),
    classpath_separator: ';',
    library_directory: librariesDir,
    resolution_width: '854',
    resolution_height: '480',
    quickPlayMultiplayer: join ? `${join.host}:${join.port}` : '',
  };

  let jvm: string[];
  let game: string[];
  if (v.arguments) {
    jvm = flattenArgs(v.arguments.jvm);
    game = flattenArgs(v.arguments.game, { is_quick_play_multiplayer: Boolean(join) });
    if (!jvm.some((a) => a.includes('${classpath}'))) jvm.push('-cp', '${classpath}');
    if (!jvm.some((a) => a.includes('java.library.path'))) {
      jvm.unshift('-Djava.library.path=${natives_directory}');
    }
  } else {
    jvm = ['-Djava.library.path=${natives_directory}', '-cp', '${classpath}'];
    game = (v.minecraftArguments ?? '').split(' ').filter(Boolean);
  }

  // зайти на сервер сразу: с 1.20 для этого есть quickPlay, в старых версиях — --server/--port
  if (join && !game.includes('--quickPlayMultiplayer')) {
    game.push('--server', join.host, '--port', String(join.port));
  }

  const logging = v.logging?.client;
  if (logging?.file?.id) {
    const cfg = path.join(assetsDir, 'log_configs', logging.file.id);
    if (fs.existsSync(cfg)) jvm.push(logging.argument.replace('${path}', cfg));
  }

  const args = [
    `-Xmx${ramMb}M`,
    `-Xms${Math.min(512, ramMb)}M`,
    ...jvm.map((a) => substitute(a, vars)),
    v.mainClass,
    ...game.map((a) => substitute(a, vars)),
  ];
  return { java: javaPath, args, cwd: gameDir };
}

const running = new Map<string, ChildProcess>();
/** Инстансы, которые сейчас готовятся к запуску. */
const preparing = new Set<string>();
/** Игры, которые остановил пользователь: их выход — не краш. */
const stopping = new Set<string>();

/**
 * Первое нажатие просит игру закрыться (она успеет сохранить мир),
 * повторное или 20 секунд без ответа — завершает принудительно.
 */
export function stopGame(id: string): void {
  const child = running.get(id);
  if (!child?.pid) return;
  if (stopping.has(id)) {
    child.kill('SIGKILL');
    return;
  }
  stopping.add(id);
  const force = (): void => {
    if (running.get(id) === child) child.kill('SIGKILL');
  };
  if (process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(child.pid)], (e) => e && force());
  } else {
    child.kill('SIGTERM');
  }
  setTimeout(force, 20_000).unref();
}

export function runningIds(): string[] {
  return [...running.keys()];
}

/** Запущен, готовится к запуску или устанавливается: менять и удалять такой нельзя. */
export function isBusy(id: string,owner?:symbol): boolean {
  return running.has(id) || preparing.has(id) || isInstalling(id) || isAssistantMutating(id,owner);
}

export async function launchInstance(
  id: string,
  report: Report,
  hooks: {
    onStart: (startedAt: number) => void;
    onLog: (line: string) => void;
    onExit: (e: Omit<GameExitEvent, 'instanceId'>) => void;
    onActivity?: (a: Activity) => void;
  },
  join?: JoinTarget,
): Promise<void> {
  if (running.has(id)) throw new Error('Эта сборка уже запущена.');
  if (isFilling(id)) throw new Error('Дождитесь, пока закончится импорт.');
  if(isAssistantMutating(id))throw new Error('Дождитесь завершения изменения ОЗУ.');
  if (preparing.has(id)) throw new Error('Эта сборка уже запускается.');
  preparing.add(id);
  let stage: LaunchStage = 'install';
  let started=false;
  try {
    await prepareAndSpawn(id, report, { ...hooks, onStart: at => { started=true; hooks.onStart(at); } }, join, next => { stage=next; });
  } catch (e) {
    if (!started) {
      const diagnosis=explainPreparation(e,stage);
      hooks.onExit({code:null,signal:null,phase:'preflight',tail:[String((e as Error).message??'').slice(0,2000)],diagnosis});
      throw new Error(diagnosis.title);
    }
    throw e;
  } finally {
    preparing.delete(id);
  }
}

async function prepareAndSpawn(
  id: string,
  report: Report,
  hooks: Parameters<typeof launchInstance>[2],
  join: JoinTarget | undefined,
  setStage: (stage: LaunchStage) => void,
): Promise<void> {
  const settings = getSettings();
  if (!settings.nicknameConfigured) throw new Error('У вас не установлен ник Minecraft. Сначала выберите игровой ник.');
  let inst = getInstance(id);

  inst = await ensureInstalled(inst, (m, p) => report(m, p === null ? null : p * 0.8));
  if (!inst.versionId) throw new Error('Версия инстанса не установлена.');

  setStage('version');
  report('Подготовка запуска…', 82);
  const v = await loadVersion(inst.versionId);
  setStage('files');
  report('Проверка файлов игры и загрузчика…', 83);
  const {classpath,natives}=collectLibraries(v);
  const gameDir = instanceDir(id);
  await inspectLaunchFiles([{file:versionJarPath(v.jarId),size:v.downloads?.client?.size,sha1:v.downloads?.client?.sha1,archive:true},
    ...[...classpath,...natives].map(l=>({file:l.file,size:l.size,sha1:l.sha1,archive:/\.(jar|zip)$/i.test(l.file)}))]);
  setStage('java');
  const javaMajor = v.javaVersion?.majorVersion ?? 8;
  const java = await pickJava(javaMajor, inst.javaPath, (m, p) =>
    report(m, p === null ? null : 84 + p * 0.08),
  );

  setStage('prepare');
  const ram = inst.ramMb ?? settings.ramMb;
  const plan = buildLaunchPlan(v, inst.versionId, gameDir, java, ram, settings.nickname, join);
  log.info(
    `Запуск ${id}: ${plan.java} ${plan.args.join(' ').replace(/-cp [^ ]+/, '-cp <classpath>')}`,
  );

  // меньше фризов от сборщика мусора; свои настройки GC пользователя не трогаем
  if (!/GC/.test(inst.jvmArgs ?? '')) {
    plan.args.splice(
      2,
      0,
      '-XX:+UnlockExperimentalVMOptions',
      '-XX:+UseG1GC',
      '-XX:+ParallelRefProcEnabled',
      '-XX:MaxGCPauseMillis=50',
      '-XX:G1NewSizePercent=20',
      '-XX:G1ReservePercent=20',
      '-XX:G1HeapRegionSize=16M',
    );
  }
  if (inst.jvmArgs) {
    plan.args.splice(2, 0, ...splitArgs(inst.jvmArgs));
  }
  if (inst.source === 'prism' || inst.source === 'external') {
    try {
      adoptPlayerData(gameDir, offlineUuid(settings.nickname));
    } catch (e) {
      log.warn(`Прогресс игрока не перенесён: ${(e as Error).message}`);
    }
  }

  if (settings.autoMods) {
    const ownWorld = supportsTimorWorld(inst.loader, inst.mcVersion);
    try {
      restoreManagedMods(gameDir);
    } catch (e) {
      log.warn(`Моды лаунчера не возвращены: ${(e as Error).message}`);
    }
    try {
      await setupSkins(gameDir, inst.loader, inst.mcVersion, [
        settings.nickname,
        ...(settings.nicknames ?? []),
      ]);
    } catch (e) {
      log.warn(`Скины не подключены: ${(e as Error).message}`);
    }
    try {
      if (!ownWorld) await setupLan(gameDir, inst.loader, inst.mcVersion);
    } catch (e) {
      log.warn(`Мод для игры по сети не установлен: ${(e as Error).message}`);
    }

    let ownModReady = false;
    try {
      ownModReady = await setupCallMod(gameDir, inst.loader, inst.mcVersion);
    } catch (e) {
      log.warn(`Панель звонка не подключена: ${(e as Error).message}`);
    }
    if (ownWorld && ownModReady) {
      const conflicts = activeLegacyLan(gameDir);
      if (conflicts.length) {
        const { response } = await dialog.showMessageBox({
          type: 'question', title: 'Старый мод игры по сети',
          message: 'LAN World Plug-n-Play может перекрывать меню Timor Launcher.',
          detail: 'Отключить только обнаруженный старый мод в этой сборке? Файлы останутся доступны для повторного включения в разделе «Моды».\n\n' + conflicts.join('\n') +
            '\n\nTimor использует стандартную проверку Minecraft; вход без действительной игровой учётной записи может не работать.',
          buttons: ['Отключить старый мод (рекомендуется)', 'Оставить на этот запуск'],
          defaultId: 1, cancelId: 1, noLink: true,
        });
        if (response === 0) disableLegacyLan(gameDir, conflicts);
      }
    }
  } else {
    try {
      disableManagedMods(gameDir);
    } catch (e) {
      log.warn(`Моды лаунчера не отключены: ${(e as Error).message}`);
    }
  }

  setStage('files');
  report('Проверка архивов активных модов…', 94);
  await inspectLaunchFiles(await activeModArchives(gameDir),{maxFiles:400,hashBytes:0,ms:2500});
  setStage('prepare');
  report('Запуск Minecraft…', 95);
  const artifactsBefore = snapshotCrashArtifacts(gameDir);
  const startedAt = Date.now();
  const child = spawn(plan.java, plan.args, { cwd: plan.cwd, windowsHide: true });
  running.set(id, child);
  saveInstance({ ...inst, lastPlayed: Date.now() });
  hooks.onStart(startedAt);

  const watcher = new ActivityWatcher(gameDir, startedAt, (a) => hooks.onActivity?.(a));
  const tail: string[] = [];
  const clues: string[] = [];
  const onLine = (line: string): void => {
    line=line.slice(0,8000);
    tail.push(line);
    if (tail.length > 200) tail.shift();
    if (isCrashClue(line)) { clues.push(line.slice(0,2500)); if (clues.length > 80) clues.shift(); }
    hooks.onLog(line);
    watcher.feed(line);
  };
  // stdout и stderr режутся на куски независимо: у каждого свой остаток строки
  const out = lineSplitter(onLine);
  const err = lineSplitter(onLine);
  child.stdout?.on('data', out.push);
  child.stderr?.on('data', err.push);

  let finished = false;
  const finishGame = (code: number | null, signal: NodeJS.Signals | null): void => {
    // при ошибке запуска Node присылает и error, и close — выход сообщаем один раз
    if (finished) return;
    finished = true;
    out.end();
    err.end();
    watcher.stop();
    running.delete(id);
    if (running.size === 0) showMainWindow();
    log.info(`Игра ${id} завершилась: code=${code} signal=${signal}`);
    try {
      const cur = getInstance(id);
      const seconds = Math.round((Date.now() - startedAt) / 1000);
      saveInstance({ ...cur, playSeconds: (cur.playSeconds ?? 0) + seconds });
    } catch {
      /* инстанс могли переместить */
    }
    const stopped = stopping.delete(id);
    if (!stopped && code !== 0 && Date.now() - startedAt < 120_000) dropSkinFallback(gameDir);
    if (stopped) { hooks.onExit({ code: 0, signal: null, tail }); return; }
    if (code !== 0 && (code !== null || signal !== null)) {
      try {
        const custom = splitArgs(inst.jvmArgs ?? '');
        const context = {
          ramMb: ram, totalMb: Math.floor(os.totalmem() / 1048576), freeMb: Math.floor(os.freemem() / 1048576),
          customHeap: custom.some(a => /^-Xmx/i.test(a)), customJvmArgs: custom,
        };
        const recent = [...tail.map(text => ({ source: 'console' as const, text })), ...freshCrashLines(gameDir, artifactsBefore, startedAt)];
        let diagnosis = analyzeCrash({ code, signal, lines: recent, context });
        const genericLoader = diagnosis.kind === 'mod-conflict' && !diagnosis.modIssues?.length && diagnosis.evidence.some(row => /incompatible mod set|some of your mods are incompatible|mod resolution encountered|mod loading has failed|error loading mods|modloadingexception|loading errors encountered|missing or unsupported mandatory dependencies/i.test(row.text));
        if ((diagnosis.kind === 'unknown' || genericLoader) && clues.length) {
          const earlier = analyzeCrash({ code, signal, lines: clues.map(text => ({ source: 'console', text })) });
          if (earlier.kind !== 'unknown' && (!genericLoader || (earlier.modIssues?.length && earlier.modIssues.every(issue => issue.evidence.length === 1)))) diagnosis = { ...earlier, confidence: 'likely',
            explanation: earlier.explanation + ' Этот признак встретился раньше в выводе игры и не обязательно вызвал именно последний сбой.', fix: undefined };
        }
        hooks.onExit({ code, signal, tail, diagnosis }); return;
      } catch (e) { log.warn(`Не удалось разобрать журнал ${id}: ${(e as Error).message}`); }
    }
    hooks.onExit({ code, signal, tail });
  };
  child.on('error', (e) => {
    log.error(`Ошибка процесса игры ${id}`, e);
    // error приходит и при неудачном kill: тогда игра ещё работает
    if (child.pid !== undefined) return;
    onLine(`Не удалось запустить Java: ${e.message}`);
    finishGame(-1, null);
  });
  // игра запустилась: лаунчер уходит в трей и возвращается после выхода
  child.on('spawn', () => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (trayAvailable()) w.hide();
      else w.minimize();
    }
  });
  child.on('close', finishGame);
  report('Игра запущена', 100);
}
