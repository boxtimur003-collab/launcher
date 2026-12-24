/** Original melodic chime and outgoing ringback; shared by the desktop and Android UI. */
let gameSound = false;
const gameSoundListeners = new Set<() => void>();
export function setGameRingtoneActive(active: boolean): void {
  if (gameSound === active) return;
  gameSound = active;
  for (const listener of gameSoundListeners) listener();
}
export const gameRingtoneActive = (): boolean => gameSound;
export function subscribeGameRingtone(listener: () => void): () => void {
  gameSoundListeners.add(listener);
  return () => { gameSoundListeners.delete(listener); };
}

type RingKind = 'incoming' | 'outgoing';
export function startRingtone(kind: RingKind = 'incoming'): () => void {
  let ctx: AudioContext;
  try { ctx = new AudioContext(); } catch { return () => undefined; }
  const c = ctx;
  const beep = (at: number, freq: number, duration: number): void => {
    const o = c.createOscillator(), g = c.createGain(), overtone = c.createOscillator(), overtoneGain = c.createGain();
    const t = c.currentTime + at;
    o.frequency.value = freq; o.type = 'sine'; overtone.frequency.value = freq * 2;
    overtoneGain.gain.value = .24;
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(kind === 'incoming' ? .19 : .115, t + .025);
    g.gain.exponentialRampToValueAtTime(.0001, t + duration);
    o.connect(g); overtone.connect(overtoneGain).connect(g); g.connect(c.destination);
    o.start(t); overtone.start(t); o.stop(t + duration + .01); overtone.stop(t + duration + .01);
  };
  const notes = kind === 'incoming'
    ? [[0,783.99,.24],[.17,987.77,.24],[.34,1174.66,.24],[.58,1318.51,.38],[1.12,1174.66,.28],[1.34,987.77,.36]]
    : [[0,523.25,.27],[.38,659.25,.3],[1.3,523.25,.27],[1.68,659.25,.3]];
  const ring = (): void => {
    void c.resume().catch(() => undefined);
    if (kind === 'incoming') navigator.vibrate?.([220, 100, 220, 100, 350]);
    for (const [at, freq, duration] of notes) beep(at!, freq!, duration!);
  };
  ring();
  const t = window.setInterval(ring, 3000);
  return () => {
    window.clearInterval(t);
    if (kind === 'incoming') navigator.vibrate?.(0);
    void c.close().catch(() => undefined);
  };
}

const SOUND_KEY = 'timor.msgSound';

export function msgSoundOn(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setMsgSound(on: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, on ? '1' : '0');
  } catch {
    /* настройка действует до закрытия лаунчера */
  }
}

let pingCtx: AudioContext | null = null;

/** Короткий мягкий сигнал о новом сообщении. */
export function playPing(): void {
  if (!msgSoundOn()) return;
  try {
    pingCtx ??= new AudioContext();
    const c = pingCtx;
    void c.resume();
    const tone = (at: number, freq: number): void => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, c.currentTime + at);
      g.gain.exponentialRampToValueAtTime(0.09, c.currentTime + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + at + 0.22);
      o.connect(g).connect(c.destination);
      o.start(c.currentTime + at);
      o.stop(c.currentTime + at + 0.25);
    };
    tone(0, 784);
    tone(0.11, 1047);
  } catch {
    /* без звука */
  }
}
