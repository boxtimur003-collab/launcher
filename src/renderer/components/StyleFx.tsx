/** Shared lightweight art for seasonal effects. Pointer events reach the actual app, never the canvas. */
import { useEffect, useRef } from 'react';
import { ambientCanvasBudget } from '../ambientPerformance';
import { useFxEconomy } from '../bubblePreference';
import type { StyleFxKind } from '../../shared/styles';
import {
  bubblePop, hitBubble, bindBubblePointer, makeThemeSprites, moveParticle, moveBubbles, reactBubblesToPointer,
  paintParticle, paintPop, particleCount, particleOutside, spawnParticle, scaleParticle, resetBubbleMotion, resolveBubblePalette, normalizeFxSpeed,
  type Particle, type Pop,
} from '../../../web/assets/live-fx.mjs';

const FONT = 17;
const GLYPHS = 'アイウエオカキクケコ0123456789ABCDEF';

export function StyleFx({ kind, speed = 1, fast = false, bubbles = false, scoped = false }: { kind: StyleFxKind; speed?: number; fast?: boolean; bubbles?: boolean; scoped?: boolean }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);
  const [economy] = useFxEconomy();
  const speedRef = useRef(1);
  const fastRef = useRef(fast);
  useEffect(() => { fastRef.current = fast; }, [fast]);
  useEffect(() => { speedRef.current = normalizeFxSpeed(speed); }, [speed]);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const ctx: CanvasRenderingContext2D = context;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let w = 0, h = 0, raf = 0, timer = 0, last = 0, n = 0;
    let interval = 34;
    let pointerX = NaN, pointerY = NaN, pointerAt = -Infinity;
    const root = document.documentElement;
    const allowsMotion = (): boolean => (!scoped||w>0&&h>0) && !document.hidden && !motion.matches && root.dataset.motion !== 'off' && root.dataset.holidayMotion !== 'off' && root.dataset.ambientActive !== 'off';
    const baseKind=kind==='bubbles'?null:kind;
    const bubbleEnabled=bubbles||kind==='bubbles';
    let light = root.dataset.theme === 'light';
    let palette = resolveBubblePalette(root.dataset.style ?? 'classic', light, root.dataset.accent);
    let sprites = baseKind && baseKind !== 'matrix' ? makeThemeSprites(baseKind, light) : [];
    let bubbleSprites=bubbleEnabled?makeThemeSprites('bubbles',light,palette):[];
    let bubbleParts: Particle[]=[];
    let parts: Particle[] = [];
    let pops: Pop[] = [];
    let cols: { row: number; speed: number; length: number; seed: number }[] = [];
    const halt = (): void => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      timer = raf = last = 0;
      pops = [];
      resetBubbleMotion(bubbleParts);
      pointerX = pointerY = NaN; pointerAt = -Infinity;
      ctx.clearRect(0, 0, w, h);
    };
    const kick = (): void => {
      // Decoration doesn't need a callback on every 60–240Hz refresh. Wait, then
      // align a single paint to the compositor; no busy loop or accumulated catch-up.
      if (!raf && !timer && allowsMotion()) timer = window.setTimeout(() => {
        timer = 0;
        if (allowsMotion()) raf = requestAnimationFrame(frame);
      }, last ? Math.max(0, interval - 8 - (performance.now() - last)) : 0);
    };
    const spawn=(effect:Exclude<StyleFxKind,'matrix'|null>,anywhere=false):Particle=>{
      const p=spawnParticle(effect,w,h,anywhere);
      if(scoped){scaleParticle(p,effect==='bubbles'?.72:.78,h,anywhere);p.alpha*=.78;}
      return p;
    };
    const resize = (): void => {
      w = scoped ? canvas.clientWidth : window.innerWidth;
      h = scoped ? canvas.clientHeight : window.innerHeight;
      const budget = ambientCanvasBudget(navigator.hardwareConcurrency, (navigator as Navigator & {deviceMemory?: number}).deviceMemory,
        window.devicePixelRatio || 1, w, h, scoped, !!baseKind&&bubbleEnabled, economy);
      const density = budget.density;
      interval = budget.interval;
      canvas.width = budget.width;
      canvas.height = budget.height;
      ctx.setTransform(budget.dpr, 0, 0, budget.dpr, 0, 0);
      if (baseKind === 'matrix') {
        cols = Array.from({ length: Math.min(scoped?60:140, Math.max(1, Math.ceil(w / FONT * density))) }, () => ({
          row: Math.random() * (h / FONT), speed: 3 + Math.random() * 6,
          length: 5 + Math.floor(Math.random() * 8), seed: Math.floor(Math.random() * 300),
        }));
      } else if(baseKind){
        parts = Array.from({ length: Math.max(1, Math.round(particleCount(baseKind, w, h) * density)) }, () => spawn(baseKind, true));
      }
      if(bubbleEnabled)bubbleParts=Array.from({length:Math.max(1,Math.round(particleCount('bubbles',w,h)*density))},()=>spawn('bubbles',true));
      pops = [];
      kick();
    };

    function frame(t: number): void {
      raf = 0;
      if (!allowsMotion()) { halt(); return; }
      if(last && t-last<interval-2.5){kick();return;}
      const dt = last ? Math.min(.09, (t - last) / 1000) : .033;
      const motionDt = dt * speedRef.current;
      last = t;
      kick();
      ctx.clearRect(0, 0, w, h);
      if (baseKind === 'matrix') {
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
      }
      if (bubbleEnabled) {
        const approaching = t - pointerAt <= 700;
        moveBubbles(bubbleParts, motionDt, dt, approaching ? pointerX : NaN, approaching ? pointerY : NaN, fastRef.current, performance.now());
      }
      if(baseKind&&baseKind!=='matrix') for (let i = 0; i < parts.length; i++) {
        const p = parts[i]; moveParticle(p,motionDt);
        if(particleOutside(p,w,h)) parts[i]=spawn(baseKind);
        else paintParticle(ctx,p,sprites,baseKind);
      }
      if(bubbleEnabled)for(let i=0;i<bubbleParts.length;i++){
        const p=bubbleParts[i];
        if(particleOutside(p,w,h))bubbleParts[i]=spawn('bubbles');
        else paintParticle(ctx,p,bubbleSprites,'bubbles');
      }
      pops = pops.filter(p => paintPop(ctx, p, dt, light, palette));
    }

    const local=(x:number,y:number):[number,number]=>{
      if(!scoped)return [x,y];
      const r=canvas.getBoundingClientRect();
      return [x-r.left,y-r.top];
    };
    const clearPointer = (): void => { pointerX = pointerY = NaN; pointerAt = -Infinity; };
    const stopBubblePointer = bubbleEnabled ? bindBubblePointer(window, document, {
      active: () => allowsMotion(),
      point: (x, y, previousX, previousY) => {
        // One layout read for the whole pointer segment, not one per endpoint.
        const rect=scoped?canvas.getBoundingClientRect():null;
        const left=rect?.left??0,top=rect?.top??0;
        pointerX=x-left;pointerY=y-top;
        if(pointerX<0||pointerX>w||pointerY<0||pointerY>h){clearPointer();return;}
        pointerAt=performance.now();
        reactBubblesToPointer(bubbleParts,pointerX,pointerY,previousX-left,previousY-top,fastRef.current,pointerAt);
      },
      clear: clearPointer,
      hit: (x, y) => {
        if (getComputedStyle(canvas).visibility !== 'visible') return null;
        const [lx,ly]=local(x,y);
        return lx>=0&&lx<=w&&ly>=0&&ly<=h?bubbleParts[hitBubble(bubbleParts,lx,ly)]:null;
      },
      pop: particle => {
        const index = bubbleParts.indexOf(particle);
        if (index < 0 || getComputedStyle(canvas).visibility !== 'visible') return;
        if (pops.length < 20) pops.push(bubblePop(particle));
        bubbleParts[index] = spawn('bubbles');
        kick();
      },
    }) : () => {};
    const visibility = (): void => {
      if (!allowsMotion()) halt(); else kick();
    };
    const appearance = new MutationObserver(() => {
      const next = root.dataset.theme === 'light';
      const nextPalette = resolveBubblePalette(root.dataset.style ?? 'classic', next, root.dataset.accent);
      const changed = next !== light || (bubbleEnabled && nextPalette !== palette);
      light = next;
      palette = nextPalette;
      if (changed) {
        if(baseKind&&baseKind!=='matrix')sprites=makeThemeSprites(baseKind,light);
        if(bubbleEnabled)bubbleSprites=makeThemeSprites('bubbles',light,palette);
      }
      // Do not start a paint loop behind the native reduced-motion toggle.
      visibility();
    });
    appearance.observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-style', 'data-accent', 'data-motion', 'data-holiday-motion', 'data-ambient-active'] });
    const boxWatch=scoped?new ResizeObserver(resize):null;
    if(boxWatch&&canvas.parentElement)boxWatch.observe(canvas.parentElement);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', visibility);
    motion.addEventListener('change', visibility);
    resize();
    return () => {
      halt();
      appearance.disconnect();
      boxWatch?.disconnect();
      window.removeEventListener('resize', resize);
      stopBubblePointer();
      document.removeEventListener('visibilitychange', visibility);
      motion.removeEventListener('change', visibility);
    };
  }, [kind,bubbles,scoped,economy]);

  return <canvas ref={ref} className={scoped?'style-fx style-fx-chat':'style-fx'} aria-hidden="true" />;
}
