/** Мелодия звонка без аудиофайлов: два коротких тона раз в 2 секунды. */
export function startRingtone(): () => void {
  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioContext();
  } catch {
    return () => undefined;
  }
  const c = ctx;
  const beep = (at: number, freq: number): void => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, c.currentTime + at);
    g.gain.exponentialRampToValueAtTime(0.12, c.currentTime + at + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + at + 0.28);
    o.connect(g).connect(c.destination);
    o.start(c.currentTime + at);
    o.stop(c.currentTime + at + 0.3);
  };
  const ring = (): void => {
    void c.resume().catch(() => undefined);
    navigator.vibrate?.([300, 100, 300]);
    beep(0, 660);
    beep(0.35, 880);
  };
  ring();
  const t = window.setInterval(ring, 2000);
  return () => {
    window.clearInterval(t);
    navigator.vibrate?.(0);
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
