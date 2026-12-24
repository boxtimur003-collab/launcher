/** Shared lightweight art for seasonal effects. Pointer events reach the actual app, never the canvas. */
import { useEffect, useRef } from 'react';
import { ambientBudget } from '../ambientPerformance';
import type { StyleFxKind } from '../../shared/styles';
import {
  bubblePop, hitBubble, isFreePointerTarget, makeThemeSprites, moveParticle, moveBubbles,
  paintParticle, paintPop, particleCount, particleDpr, particleOutside, spawnParticle, resolveBubblePalette, normalizeFxSpeed,
  type Particle, type Pop,
} from '../../../web/assets/live-fx.mjs';

const FONT = 17;
const GLYPHS = 'アイウエオカキクケコ0123456789ABCDEF';

export function StyleFx({ kind, speed = 1 }: { kind: Exclude<StyleFxKind, null>; speed?: number }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);
  const speedRef = useRef(1);
  useEffect(() => { speedRef.current = normalizeFxSpeed(speed); }, [speed]);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const ctx: CanvasRenderingContext2D = context;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let w = 0, h = 0, raf = 0, timer = 0, last = 0, n = 0;
    let delay = 24;
    let pointerX = NaN, pointerY = NaN, pointerAt = -Infinity;
    const root = document.documentElement;
    const allowsMotion = (): boolean => !document.hidden && !motion.matches && root.dataset.motion !== 'off' && root.dataset.ambientActive !== 'off';
    let light = root.dataset.theme === 'light';
    let palette = resolveBubblePalette(root.dataset.style ?? 'classic', light, root.dataset.accent);
    let sprites = kind === 'matrix' ? [] : makeThemeSprites(kind, light, palette);
    let parts: Particle[] = [];
    let pops: Pop[] = [];
    let cols: { row: number; speed: number; length: number; seed: number }[] = [];
    const halt = (): void => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      timer = raf = last = 0;
      pops = [];
      pointerX = pointerY = NaN; pointerAt = -Infinity;
      ctx.clearRect(0, 0, w, h);
    };
    const kick = (): void => {
      // Decoration doesn't need a callback on every 60–240Hz refresh. Wait, then
      // align a single paint to the compositor; no busy loop or accumulated catch-up.
      if (!raf && !timer && allowsMotion()) timer = window.setTimeout(() => {
        timer = 0;
        if (allowsMotion()) raf = requestAnimationFrame(frame);
      }, last ? Math.max(delay, 30 - (performance.now() - last)) : 0);
    };
    const resize = (): void => {
      w = window.innerWidth;
      h = window.innerHeight;
      const desktop = root.dataset.ambientActive !== undefined;
      const budget = ambientBudget(navigator.hardwareConcurrency, (navigator as Navigator & {deviceMemory?: number}).deviceMemory,
        window.devicePixelRatio || 1, w, h);
      const dpr = desktop ? budget.dpr : particleDpr(w, h, window.devicePixelRatio || 1);
      const density = desktop ? budget.density : 1;
      delay = desktop ? budget.delay : 24;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (kind === 'matrix') {
        cols = Array.from({ length: Math.min(140, Math.max(1, Math.ceil(w / FONT * density))) }, () => ({
          row: Math.random() * (h / FONT), speed: 3 + Math.random() * 6,
          length: 5 + Math.floor(Math.random() * 8), seed: Math.floor(Math.random() * 300),
        }));
      } else {
        parts = Array.from({ length: Math.max(1, Math.round(particleCount(kind, w, h) * density)) }, () => spawnParticle(kind, w, h, true));
      }
      pops = [];
      kick();
    };

    function frame(t: number): void {
      raf = 0;
      if (!allowsMotion()) { halt(); return; }
      const dt = last ? Math.min(.09, (t - last) / 1000) : .033;
      const motionDt = dt * speedRef.current;
      last = t;
      kick();
      ctx.clearRect(0, 0, w, h);
      if (kind === 'matrix') {
        n++;
        ctx.font = `15px ui-monospace,Consolas,monospace`;
        const spacing = Math.max(FONT, w / cols.length);
        cols.forEach((column, i) => {
          column.row += column.speed * motionDt;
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
      if (kind === 'bubbles') {
        const approaching = t - pointerAt <= 700;
        moveBubbles(parts, motionDt, dt, approaching ? pointerX : NaN, approaching ? pointerY : NaN);
      }
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (kind !== 'bubbles') moveParticle(p, motionDt);
        if (particleOutside(p, w, h)) parts[i] = spawnParticle(kind, w, h);
        else paintParticle(ctx, p, sprites, kind);
      }
      pops = pops.filter(p => paintPop(ctx, p, dt, light, palette));
    }

    const clearPointer = (): void => { pointerX = pointerY = NaN; pointerAt = -Infinity; };
    const point = (e: PointerEvent): void => {
      if (kind !== 'bubbles' || e.pointerType === 'touch' || !allowsMotion() || !isFreePointerTarget(e.target)) {
        clearPointer(); return;
      }
      pointerX = e.clientX; pointerY = e.clientY; pointerAt = performance.now();
    };
    const click = (e: MouseEvent): void => {
      if (kind !== 'bubbles' || e.button !== 0 || !allowsMotion() || !isFreePointerTarget(e.target)) return;
      const index = hitBubble(parts, e.clientX, e.clientY);
      if (index < 0) return;
      if (pops.length < 20) pops.push(bubblePop(parts[index]));
      parts[index] = spawnParticle(kind, w, h);
      kick();
    };
    const visibility = (): void => {
      if (!allowsMotion()) halt(); else kick();
    };
    const appearance = new MutationObserver(() => {
      const next = root.dataset.theme === 'light';
      const nextPalette = resolveBubblePalette(root.dataset.style ?? 'classic', next, root.dataset.accent);
      const changed = next !== light || (kind === 'bubbles' && nextPalette !== palette);
      light = next;
      palette = nextPalette;
      if (changed) sprites = kind === 'matrix' ? [] : makeThemeSprites(kind, light, palette);
      // Do not start a paint loop behind the native reduced-motion toggle.
      visibility();
    });
    appearance.observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-style', 'data-accent', 'data-motion', 'data-ambient-active'] });
    window.addEventListener('resize', resize);
    window.addEventListener('click', click, { passive: true });
    if (kind === 'bubbles') {
      window.addEventListener('pointermove', point, { passive: true });
      window.addEventListener('pointercancel', clearPointer);
      document.addEventListener('pointerleave', clearPointer);
    }
    document.addEventListener('visibilitychange', visibility);
    motion.addEventListener('change', visibility);
    resize();
    return () => {
      halt();
      appearance.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('click', click);
      window.removeEventListener('pointermove', point);
      window.removeEventListener('pointercancel', clearPointer);
      document.removeEventListener('pointerleave', clearPointer);
      document.removeEventListener('visibilitychange', visibility);
      motion.removeEventListener('change', visibility);
    };
  }, [kind]);

  return <canvas ref={ref} className="style-fx" aria-hidden="true" />;
}
