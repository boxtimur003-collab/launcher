/** Лёгкие частицы для тем: матричный дождь, снег, осенние листья, лепестки. Выключены при «уменьшить анимацию». */
import { useEffect, useRef } from 'react';
import type { StyleFxKind } from '../../shared/styles';

interface P {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number;
  va: number;
  c: string;
}

const LEAF = ['#e8762b', '#f0a030', '#c1521a', '#d9892c'];
const PETAL = ['#ffd0e8', '#ffb7d8', '#f5c6ff'];

export function StyleFx(props: { kind: Exclude<StyleFxKind, null> }): JSX.Element | null {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || reduce) return;
    let w = 0;
    let h = 0;
    const resize = (): void => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const kind = props.kind;
    const spawn = (top: boolean): P => ({
      x: Math.random() * w,
      y: top ? -10 : Math.random() * h,
      vx: kind === 'snow' ? Math.random() - 0.5 : kind === 'matrix' ? 0 : 0.4 + Math.random(),
      vy: kind === 'snow' ? 0.6 + Math.random() * 1.2 : 0.7 + Math.random() * 1.4,
      r: kind === 'snow' ? 1.5 + Math.random() * 2.5 : 4 + Math.random() * 5,
      a: Math.random() * 6.28,
      va: (Math.random() - 0.5) * 0.06,
      c:
        kind === 'leaves'
          ? (LEAF[Math.floor(Math.random() * LEAF.length)] as string)
          : (PETAL[Math.floor(Math.random() * PETAL.length)] as string),
    });
    const count = kind === 'matrix' ? 0 : kind === 'snow' ? 90 : 36;
    const parts = Array.from({ length: count }, () => spawn(false));

    // матричный дождь: колонки символов, у каждой своя голова
    const FONT = 16;
    const GLYPHS = 'アイウエオカキクケコ0123456789ABCDEF';
    let cols: number[] = [];
    const initCols = (): void => {
      cols = Array.from({ length: Math.ceil(w / FONT) }, () => Math.random() * -50);
    };
    initCols();

    let raf = 0;
    let last = 0;
    const frame = (t: number): void => {
      raf = requestAnimationFrame(frame);
      if (document.hidden || t - last < 40) return;
      last = t;
      if (kind === 'matrix') {
        ctx.fillStyle = 'rgba(2, 10, 5, 0.12)';
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'source-over';
        ctx.font = `${FONT}px monospace`;
        cols.forEach((y, i) => {
          ctx.fillStyle = 'rgba(80, 255, 140, 0.85)';
          const g = GLYPHS[Math.floor(Math.random() * GLYPHS.length)] as string;
          ctx.fillText(g, i * FONT, y * FONT);
          cols[i] = y * FONT > h && Math.random() > 0.975 ? 0 : y + 1;
        });
        return;
      }
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i] as P;
        p.x += p.vx + Math.sin(p.a) * 0.4;
        p.y += p.vy;
        p.a += p.va;
        if (p.y > h + 12 || p.x > w + 12) parts[i] = spawn(true);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.a);
        ctx.fillStyle = kind === 'snow' ? 'rgba(255,255,255,0.85)' : p.c;
        ctx.beginPath();
        if (kind === 'snow') ctx.arc(0, 0, p.r, 0, 6.28);
        else ctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, 6.28);
        ctx.fill();
        ctx.restore();
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [props.kind, reduce]);

  return reduce ? null : <canvas ref={ref} className="style-fx" aria-hidden />;
}
