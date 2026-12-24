import { publicServer, type PlayInfo, type PlayWhere } from './activity';
import { LOADERS, type Loader } from './types';
/** A live document gets a heartbeat, not a history entry or per-second counter. */
export const PRESENCE_HEARTBEAT_MS = 25_000;
export const PRESENCE_TTL_MS = 75_000;
const LONGEST_SESSION_MS = 30 * 24 * 3600 * 1000;
export interface TimedPresence extends PlayInfo {
  state: 'online' | 'playing';
  game?: string;
  sessionStartedAt?: number;
  heartbeatAt?: number;
}

export function safeSessionStart(value: unknown, now: number): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= now - LONGEST_SESSION_MS && value <= now + 10_000 ? value : undefined;
}
export function elapsedSessionSeconds(start: unknown, now: number): number | null {
  const valid = safeSessionStart(start, now);
  return valid === undefined ? null : Math.max(0, Math.floor((now - valid) / 1000));
}
export function formatSessionTime(seconds: number): string {
  const n = Math.max(0, Math.floor(seconds));
  const h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, s = n % 60;
  const pad = (v: number) => String(v).padStart(2, '0');
  return h ? `${h} ч ${pad(m)} мин ${pad(s)} сек` : `${m} мин ${pad(s)} сек`;
}
export function heartbeatDelay(heartbeat: unknown, now: number): number | null {
  if (heartbeat === undefined) return null; // legacy peers have no heartbeat
  if (typeof heartbeat !== 'number' || !Number.isSafeInteger(heartbeat) || heartbeat > now + 10_000) return 0;
  return Math.max(0, heartbeat + PRESENCE_TTL_MS - now);
}
const text = (value:unknown,max:number):string|undefined => typeof value === 'string' && value.length ? value.slice(0,max) : undefined;

/** Never pass through unknown or unexpectedly private server fields from older clients. */
export function readTimedPresence(value:unknown,now:number):TimedPresence|null {
 if(!value||typeof value!=='object')return null;
 const x=value as Record<string,unknown>;
 if(x.state!=='online'&&x.state!=='playing')return null;
 if(heartbeatDelay(x.heartbeatAt,now)===0)return null;
 const out:TimedPresence={state:x.state};
 if(typeof x.heartbeatAt==='number')out.heartbeatAt=x.heartbeatAt;
 if(x.state!=='playing')return out;
 const game=text(x.game,80),mc=text(x.mc,20),lv=text(x.lv,40),pack=text(x.pack,64);
 if(game)out.game=game;
 if(mc)out.mc=mc;
 if(lv)out.lv=lv;
 if(pack)out.pack=pack;
 if(LOADERS.includes(x.loader as Loader))out.loader=x.loader as Loader;
 if(['menu','servers','single','server','lan'].includes(x.where as string)){
   out.where=x.where as PlayWhere;
   const world=text(x.world,40),server=text(x.server,130),lan=text(x.lan,60);
   if(world&&(out.where==='single'||out.where==='lan'))out.world=world;
   if(out.where==='server'&&server&&publicServer(server))out.server=server;
   if(out.where==='lan'&&lan)out.lan=lan; // existing join capability, never displayed as an address
 }
 if(mc&&out.where&&typeof out.heartbeatAt==='number'){
  const started=safeSessionStart(x.sessionStartedAt,now);
  if(started!==undefined&&started<=out.heartbeatAt+10_000)out.sessionStartedAt=started;
 }
 return out;
}
/** Heartbeat alone must not trigger React renders throughout the chat list. */
export function sameVisiblePresence(a:TimedPresence|undefined,b:TimedPresence|null):boolean{
 if(!a||!b)return !a&&!b;
 return a.state===b.state&&a.game===b.game&&a.mc===b.mc&&a.loader===b.loader&&a.lv===b.lv&&a.pack===b.pack&&a.where===b.where&&a.world===b.world&&a.server===b.server&&a.lan===b.lan&&a.sessionStartedAt===b.sessionStartedAt;
}
