/** Shared lightweight art for seasonal effects. Pointer events reach the actual app, never the canvas. */
import { useEffect, useRef } from 'react';
import type { StyleFxKind } from '../../shared/styles';
import {
  bubblePop, hitBubble, isFreePointerTarget, makeThemeSprites, moveParticle,
  paintParticle, paintPop, particleCount, particleDpr, particleOutside, spawnParticle,
  type Particle, type Pop,
} from '../../../web/assets/live-fx.mjs';

const FONT = 17;
const GLYPHS = 'アイウエオカキクケコ0123456789ABCDEF';

export function StyleFx({ kind }: { kind: Exclude<StyleFxKind, null> }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const ctx: CanvasRenderingContext2D = context;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let w = 0, h = 0, raf = 0, last = 0, n = 0;
    let light = document.documentElement.dataset.theme === 'light';
    let sprites = kind === 'matrix' ? [] : makeThemeSprites(kind, light);
    let parts: Particle[] = [];
    let pops: Pop[] = [];
    let cols: { row: number; speed: number; length: number; seed: number }[] = [];
    const halt = (): void => {
      cancelAnimationFrame(raf);
      raf = last = 0;
      ctx.clearRect(0, 0, w, h);
    };
    const kick = (): void => {
      if (!raf && !document.hidden && !motion.matches) raf = requestAnimationFrame(frame);
    };
    const resize = (): void => {
      w = window.innerWidth;
      h = window.innerHeight;
      const dpr = particleDpr(w, h, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (kind === 'matrix') {
        cols = Array.from({ length: Math.min(140, Math.ceil(w / FONT)) }, () => ({
          row: Math.random() * (h / FONT), speed: 3 + Math.random() * 6,
          length: 5 + Math.floor(Math.random() * 8), seed: Math.floor(Math.random() * 300),
        }));
      } else {
        parts = Array.from({ length: particleCount(kind, w, h) }, () => spawnParticle(kind, w, h, true));
      }
      pops = [];
      kick();
    };

    function frame(t: number): void {
      raf = 0;
      if (motion.matches || document.hidden) return;
      kick();
      if (last && t - last < 33) return;
      const dt = last ? Math.min(.09, (t - last) / 1000) : .033;
      last = t;
      ctx.clearRect(0, 0, w, h);
      if (kind === 'matrix') {
        n++;
        ctx.font = `15px ui-monospace,Consolas,monospace`;
        const spacing = Math.max(FONT, w / cols.length);
        cols.forEach((column, i) => {
          column.row += column.speed * dt;
          const row = Math.floor(column.row);
          for (let j = 0; j < column.length; j++) {
            const r = row - j, y = r * FONT;
            if (y < 0 || y > h) continue;
            const glyph = GLYPHS[(column.seed + r * 7 + (j ? 0 : n >> 2)) % GLYPHS.length];
            ctx.fillStyle = j ? light ? '#258e4a' : '#48cb72' : light ? '#126634' : '#d6ffe3';
            ctx.globalAlpha = j ? (1 - j / column.length) * .27 : .62;
            ctx.fillText(glyph, i * spacing, y);
          }
          if ((row - column.length) * FONT > h) column.row = -Math.random() * 20;
        });
        ctx.globalAlpha = 1;
        return;
      }
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        moveParticle(p, dt);
        if (particleOutside(p, w, h)) parts[i] = spawnParticle(kind, w, h);
        else paintParticle(ctx, p, sprites, kind);
      }
      pops = pops.filter(p => paintPop(ctx, p, dt, light));
    }

    const click = (e: MouseEvent): void => {
      if (kind !== 'bubbles' || e.button !== 0 || motion.matches || document.hidden || !isFreePointerTarget(e.target)) return;
      const index = hitBubble(parts, e.clientX, e.clientY);
      if (index < 0) return;
      if (pops.length < 20) pops.push(bubblePop(parts[index]));
      parts[index] = spawnParticle(kind, w, h);
      kick();
    };
    const visibility = (): void => {
      if (motion.matches || document.hidden) halt(); else kick();
    };
    const appearance = new MutationObserver(() => {
      const next = document.documentElement.dataset.theme === 'light';
      if (next === light) return;
      light = next;
      sprites = kind === 'matrix' ? [] : makeThemeSprites(kind, light);
    });
    appearance.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('resize', resize);
    window.addEventListener('click', click, { passive: true });
    document.addEventListener('visibilitychange', visibility);
    motion.addEventListener('change', visibility);
    resize();
    return () => {
      halt();
      appearance.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('click', click);
      document.removeEventListener('visibilitychange', visibility);
      motion.removeEventListener('change', visibility);
    };
  }, [kind]);

  return <canvas ref={ref} className="style-fx" aria-hidden="true" />;
}
