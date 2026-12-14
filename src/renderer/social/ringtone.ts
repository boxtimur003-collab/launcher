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
    beep(0, 660);
    beep(0.35, 880);
  };
  ring();
  const t = window.setInterval(ring, 2000);
  return () => {
    window.clearInterval(t);
    void c.close().catch(() => undefined);
  };
}
