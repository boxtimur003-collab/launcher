/** Следит за логом запущенной игры и сообщает, где игрок: меню, одиночный мир, сервер, мир по сети. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseNbt } from './nbt';
import {
  MENU,
  isPrivateV4,
  nextActivity,
  parseModActivity,
  sameActivity,
  timeActivity,
  type Activity,
} from '../shared/activity';

/** Адреса компьютера в локальной сети; домашняя сеть (192.168.x.x) первой. */
export function localIps(): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list ?? []) {
      if (i.family === 'IPv4' && !i.internal && isPrivateV4(i.address)) out.push(i.address);
    }
  }
  return out.sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.')));
}

/**
 * Название мира, в котором играют сейчас: игра перезаписывает `session.lock`
 * сохранения при его загрузке, значит нужный мир — с самым свежим замком после запуска игры.
 */
export function currentWorldName(gameDir: string, since: number): string | undefined {
  const saves = path.join(gameDir, 'saves');
  let best: { dir: string; t: number } | null = null;
  try {
    for (const d of fs.readdirSync(saves, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      try {
        const t = fs.statSync(path.join(saves, d.name, 'session.lock')).mtimeMs;
        if (t >= since && (!best || t > best.t)) best = { dir: d.name, t };
      } catch {
        /* у папки нет замка — это не мир */
      }
    }
  } catch {
    return undefined;
  }
  if (!best) return undefined;
  try {
    const root = parseNbt(fs.readFileSync(path.join(saves, best.dir, 'level.dat')));
    const data = root.get('Data');
    const name = data?.type === 10 ? data.value.get('LevelName') : undefined;
    if (name?.type === 8 && name.value.trim()) return name.value.trim().slice(0, 40);
  } catch {
    /* level.dat не читается — берём имя папки */
  }
  return best.dir.slice(0, 40);
}

export class ActivityWatcher {
  private cur: Activity;
  private timer: NodeJS.Timeout | null = null;
  private modTimer: NodeJS.Timeout;
  private modActive = false;
  private logged: Activity = MENU;

  constructor(
    private readonly gameDir: string,
    private readonly startedAt: number,
    private readonly onChange: (a: Activity) => void,
  ) {
    this.cur = { ...MENU, startedAt };
    this.modTimer = setInterval(() => {
      let a: Activity | null = null;
      try {
        a = parseModActivity(
          JSON.parse(fs.readFileSync(path.join(gameDir, 'timor-activity.json'), 'utf8')),
          startedAt,
        );
      } catch {
        // Old Minecraft/mod versions simply retain log-based detection.
      }
      if (a) {
        this.modActive = true;
        this.set(a);
      } else if (this.modActive) {
        this.modActive = false;
        this.set(this.logged);
      }
    }, 1000);
    this.modTimer.unref();
  }

  get activity(): Activity {
    return this.cur;
  }

  feed(line: string): void {
    const next = nextActivity(this.logged, line);
    if (next === this.logged) return;
    this.logged = next;
    if (this.modActive) return;
    this.set(next.where === 'lan' ? { ...next, lanIp: localIps()[0] } : next);
    // название мира узнаём чуть позже: игра успевает обновить замок сохранения
    if (next.where === 'single' || (next.where === 'lan' && !next.world)) {
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.timer = null;
        if (this.cur.where !== 'single' && this.cur.where !== 'lan') return;
        const world = currentWorldName(this.gameDir, this.startedAt);
        if (world && world !== this.cur.world && !this.modActive) {
          this.logged = { ...this.cur, world };
          this.set(this.logged);
        }
      }, 2500);
      this.timer.unref();
    }
  }

  private set(a: Activity): void {
    if (sameActivity(a, this.cur)) return;
    this.cur = timeActivity(this.cur, a, Date.now());
    this.onChange(this.cur);
  }

  stop(): void {
    clearInterval(this.modTimer);
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
