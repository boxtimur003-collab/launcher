/**
 * 3D-просмотр скина: персонаж и плащ из квадратиков-пикселей, рисуются на обычном canvas.
 * Тянете мышкой, чтобы повернуть, колесом меняете размер. Без сторонних библиотек.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, RotateCw, ZoomIn, ZoomOut, UserRound, FlipHorizontal2, Sun, ChevronDown } from 'lucide-react';
import { DEFAULT_STUDIO_LIGHTING, litStudioChannel, prepareStudioLight, studioLight, type StudioLighting, type StudioLightRig, type LightTemperature } from '../../shared/skinStudio';
import './skinStudio.css';

type Vec = [number, number, number];

/** Одна клеточка текстуры, превращённая в плоский квадрат в пространстве. */
interface Quad {
  c: [Vec, Vec, Vec, Vec];
  n: Vec;
  cape: boolean;
  tx: number;
  ty: number;
  mid: Vec;
}

interface Box {
  w: number;
  h: number;
  d: number;
  at: Vec;
  uv: [number, number];
  grow: number;
  cape?: boolean;
}

// размеры в пикселях скина; ноги стоят на y = 0, середина тела по высоте — 16
const BOXES: Box[] = [
  { w: 8, h: 8, d: 8, at: [0, 28, 0], uv: [0, 0], grow: 0 },
  { w: 8, h: 12, d: 4, at: [0, 18, 0], uv: [16, 16], grow: 0 },
  { w: 4, h: 12, d: 4, at: [-6, 18, 0], uv: [40, 16], grow: 0 },
  { w: 4, h: 12, d: 4, at: [6, 18, 0], uv: [32, 48], grow: 0 },
  { w: 4, h: 12, d: 4, at: [-2, 6, 0], uv: [0, 16], grow: 0 },
  { w: 4, h: 12, d: 4, at: [2, 6, 0], uv: [16, 48], grow: 0 },
  // второй слой (шлем, куртка, рукава, штаны) чуть крупнее
  { w: 8, h: 8, d: 8, at: [0, 28, 0], uv: [32, 0], grow: 0.5 },
  { w: 8, h: 12, d: 4, at: [0, 18, 0], uv: [16, 32], grow: 0.25 },
  { w: 4, h: 12, d: 4, at: [-6, 18, 0], uv: [40, 32], grow: 0.25 },
  { w: 4, h: 12, d: 4, at: [6, 18, 0], uv: [48, 48], grow: 0.25 },
  { w: 4, h: 12, d: 4, at: [-2, 6, 0], uv: [0, 32], grow: 0.25 },
  { w: 4, h: 12, d: 4, at: [2, 6, 0], uv: [0, 48], grow: 0.25 },
  // плащ: за спиной, внешняя сторона смотрит назад
  { w: 10, h: 16, d: 1, at: [0, 16, -2.9], uv: [0, 0], grow: 0, cape: true },
];

type FaceId = 'front' | 'back' | 'right' | 'left' | 'top' | 'bottom';

/** Все клеточки всех граней: считается один раз. */
function buildQuads(): Quad[] {
  const out: Quad[] = [];
  for (const b of BOXES) {
    const [u, v] = b.uv;
    const W = b.w + b.grow * 2;
    const H = b.h + b.grow * 2;
    const D = b.d + b.grow * 2;
    const flip = b.cape ? -1 : 1;
    const faces: [FaceId, number, number, number, number][] = [
      ['top', u + b.d, v, b.w, b.d],
      ['bottom', u + b.d + b.w, v, b.w, b.d],
      ['right', u, v + b.d, b.d, b.h],
      ['front', u + b.d, v + b.d, b.w, b.h],
      ['left', u + b.d + b.w, v + b.d, b.d, b.h],
      ['back', u + 2 * b.d + b.w, v + b.d, b.w, b.h],
    ];
    for (const [id, rx, ry, rw, rh] of faces) {
      // размеры клеточки на грани
      for (let j = 0; j < rh; j++) {
        for (let i = 0; i < rw; i++) {
          let p: Vec[];
          let n: Vec;
          const x0 = -W / 2;
          const y1 = H / 2;
          const z1 = D / 2;
          if (id === 'front' || id === 'back') {
            const sx = W / rw;
            const sy = H / rh;
            const a = id === 'front' ? i : rw - 1 - i;
            const z = id === 'front' ? z1 : -z1;
            const xa = x0 + a * sx;
            const ya = y1 - j * sy;
            p = [
              [xa, ya, z],
              [xa + sx, ya, z],
              [xa + sx, ya - sy, z],
              [xa, ya - sy, z],
            ];
            n = [0, 0, id === 'front' ? 1 : -1];
          } else if (id === 'left' || id === 'right') {
            const sz = D / rw;
            const sy = H / rh;
            const x = id === 'left' ? W / 2 : -W / 2;
            // у правой грани левый край текстуры — сзади, у левой — спереди
            const za = id === 'left' ? z1 - i * sz : -z1 + i * sz;
            const dz = id === 'left' ? -sz : sz;
            const ya = y1 - j * sy;
            p = [
              [x, ya, za],
              [x, ya, za + dz],
              [x, ya - sy, za + dz],
              [x, ya - sy, za],
            ];
            n = [id === 'left' ? 1 : -1, 0, 0];
          } else {
            const sx = W / rw;
            const sz = D / rh;
            const y = id === 'top' ? y1 : -y1;
            // у верха первая строка — сзади, у низа — спереди
            const za = id === 'top' ? -z1 + j * sz : z1 - j * sz;
            const dz = id === 'top' ? sz : -sz;
            const xa = x0 + i * sx;
            p = [
              [xa, y, za],
              [xa + sx, y, za],
              [xa + sx, y, za + dz],
              [xa, y, za + dz],
            ];
            n = [0, id === 'top' ? 1 : -1, 0];
          }
          // Rigid neutral stance: both skin layers follow the same arm pivot. The classic
          // cuboids and UV coordinates remain unchanged; a slight shoulder angle separates silhouettes.
          const arm = b.w === 4 && b.h === 12 && b.at[1] === 18;
          const leg = b.w === 4 && b.h === 12 && b.at[1] === 6;
          const tilt = arm ? Math.sign(b.at[0]) * 0.105 : 0;
          const ct = Math.cos(tilt),
            st = Math.sin(tilt);
          const place = (q: Vec): Vec => {
            const x = q[0] * flip,
              localY = q[1] - (arm ? 6 : 0);
            return [
              x * ct - localY * st + b.at[0] + (leg ? Math.sign(b.at[0]) * 0.32 : 0),
              x * st + localY * ct + (arm ? 6 : 0) + b.at[1] - 16,
              q[2] * flip + b.at[2],
            ];
          };
          const normal: Vec = [
            n[0] * flip * ct - n[1] * st,
            n[0] * flip * st + n[1] * ct,
            n[2] * flip,
          ];
          const corners = p.map(place) as Quad['c'];
          const mid: Vec = [0, 0, 0];
          corners.forEach((v) => {
            mid[0] += v[0] / 4;
            mid[1] += v[1] / 4;
            mid[2] += v[2] / 4;
          });
          out.push({
            c: corners,
            mid,
            n: normal,
            cape: b.cape === true,
            tx: rx + i,
            ty: ry + j,
          });
        }
      }
    }
  }
  return out;
}

const VIEW_W = 420;
const VIEW_H = 465;
const START = { yaw: -0.37, pitch: 0.13, zoom: 1 };
type Look = typeof START;
type Texel = { q: Quad; r: number; green: number; b: number; alpha: number };
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Populate the actual UV faces of the neutral starter skin; no holes on a fresh side view. */
export function starterSkin(canvas: HTMLCanvasElement): void {
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.clearRect(0, 0, 64, 64);
  const colors = ['#c68642', '#2a9d8f', '#c68642', '#c68642', '#27408b', '#27408b'];
  BOXES.slice(0, 6).forEach((box, i) => {
    const [u, v] = box.uv,
      w = box.w,
      h = box.h,
      d = box.d;
    g.fillStyle = colors[i]!;
    g.fillRect(u + d, v, w * 2, d);
    g.fillRect(u, v + d, w * 2 + d * 2, h);
  });
  // Minimal face details are on the starter texture only; imported PNG bytes are untouched.
  g.fillStyle = '#4b332a';
  g.fillRect(8, 8, 8, 2);
  g.fillRect(8, 10, 1, 1);
  g.fillRect(15, 10, 1, 1);
  g.fillRect(8, 0, 8, 8);
  g.fillRect(0, 8, 8, 2);
  g.fillRect(16, 8, 8, 2);
  g.fillRect(24, 8, 8, 2);
  g.fillStyle = '#fff5e0';
  g.fillRect(9, 12, 2, 1);
  g.fillRect(13, 12, 2, 1);
  g.fillStyle = '#3d4654';
  g.fillRect(10, 12, 1, 1);
  g.fillRect(13, 12, 1, 1);
  g.fillStyle = '#996039';
  g.fillRect(11, 14, 2, 1);
}

function pixels(quads: Quad[], skin: HTMLCanvasElement, cape: HTMLCanvasElement | null): Texel[] {
  const a = skin.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, 64, 64).data;
  const b = cape?.getContext('2d', { willReadFrequently: true })?.getImageData(0, 0, 64, 32).data;
  const list: Texel[] = [];
  for (const q of quads) {
    const src = q.cape ? b : a;
    if (!src) continue;
    const o = (q.ty * 64 + q.tx) * 4,
      alpha = (src[o + 3] ?? 0) / 255;
    if (alpha < 0.04) continue;
    list.push({ q, r: src[o]!, green: src[o + 1]!, b: src[o + 2]!, alpha });
  }
  return list;
}

function renderStudio(c: HTMLCanvasElement, texels: Texel[], look: Look, rig: StudioLightRig): void {
  const g = c.getContext('2d');
  if (!g) return;
  const dpr = c.width / VIEW_W;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, VIEW_W, VIEW_H);
  const { yaw, pitch, zoom } = look;
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const rotate = (p: Vec): Vec => {
    const x = p[0] * cos + p[2] * sin,
      z = -p[0] * sin + p[2] * cos;
    return [x, p[1] * cp - z * sp, p[1] * sp + z * cp];
  };
  const dist = 150,
    k = 10.4 * zoom,
    cx = VIEW_W / 2,
    cy = VIEW_H * 0.475;
  const project = (p: Vec): [number, number] => {
    const f = dist / (dist - p[2]);
    return [cx + p[0] * k * f, cy - p[1] * k * f];
  };
  const [footX, footY] = project(rotate([0, -16, 0]));
  // A soft studio contact shadow, an inexpensive single gradient: no filters/post-processing.
  g.save();
  g.translate(footX, footY + 6 * zoom);
  g.scale(1, 0.24);
  const rad = 74 * zoom;
  const shadow = g.createRadialGradient(0, 0, 0, 0, 0, rad);
  shadow.addColorStop(0, 'rgba(12,18,28,0.22)');
  shadow.addColorStop(0.58, 'rgba(12,18,28,0.10)');
  shadow.addColorStop(1, 'rgba(12,18,28,0)');
  g.fillStyle = shadow;
  g.beginPath();
  g.arc(0, 0, rad, 0, Math.PI * 2);
  g.fill();
  g.restore();
  type Item = { depth: number; pts: [number, number][]; fill: string; alpha: number };
  const items: Item[] = [];
  for (const t of texels) {
    const nr = rotate(t.q.n),
      m = rotate(t.q.mid);
    // Perspective-correct hidden-face culling.
    if (-m[0] * nr[0] - m[1] * nr[1] + (dist - m[2]) * nr[2] <= 0) continue;
    const light = studioLight(nr, rig);
    items.push({
      depth: m[2],
      pts: t.q.c.map((p) => project(rotate(p))),
      fill: `rgba(${litStudioChannel(t.r, light, rig.color[0])},${litStudioChannel(t.green, light, rig.color[1])},${litStudioChannel(t.b, light, rig.color[2])},${t.alpha})`,
      alpha: t.alpha,
    });
  }
  items.sort((a, b) => a.depth - b.depth);
  g.lineWidth = 0.8;
  g.lineJoin = 'miter';
  for (const it of items) {
    g.beginPath();
    g.moveTo(...it.pts[0]!);
    for (let i = 1; i < 4; i++) g.lineTo(...it.pts[i]!);
    g.closePath();
    g.fillStyle = it.fill;
    g.fill();
    // Seal anti-alias gaps on opaque base texels; avoid double-alpha on transparent accessories.
    if (it.alpha === 1) {
      g.strokeStyle = it.fill;
      g.stroke();
    }
  }
}
function canAnimate(): boolean {
  return (
    document.documentElement.dataset.motion !== 'off' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function SkinViewer3D({
  skin,
  cape,
  version,
  lighting,
  onLightingChange,
}: {
  skin: HTMLCanvasElement;
  cape: HTMLCanvasElement | null;
  version: number;
  lighting: StudioLighting;
  onLightingChange(value: StudioLighting): void;
}): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null),
    look = useRef<Look>({ ...START });
  const drag = useRef<{ x: number; y: number; id: number } | null>(null);
  const quads = useMemo(buildQuads, []),
    texels = useRef<Texel[]>([]);
  const pending = useRef<number>(),
    spinFrame = useRef<number>();
  const rig = useMemo(() => prepareStudioLight(lighting), [lighting]);
  const currentRig = useRef(rig);
  currentRig.current = rig;
  const [spin, setSpin] = useState(false),
    [motion, setMotion] = useState(canAnimate);
  const draw = () => {
    const c = canvas.current;
    if (c) renderStudio(c, texels.current, look.current, currentRig.current);
  };
  const request = () => {
    if (pending.current !== undefined) return;
    pending.current = requestAnimationFrame(() => {
      pending.current = undefined;
      draw();
    });
  };
  const requestRef = useRef(request);
  requestRef.current = request;
  const adjustZoom = (amount: number) => {
    look.current.zoom = clamp(look.current.zoom + amount, 0.55, 1.85);
    request();
  };
  const reset = () => {
    setSpin(false);
    look.current = { ...START };
    request();
  };
  const face = (back: boolean) => {
    setSpin(false);
    look.current = { ...look.current, yaw: back ? Math.PI : 0, pitch: 0.1 };
    request();
  };

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(VIEW_W * dpr);
    c.height = Math.round(VIEW_H * dpr);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      look.current.zoom = clamp(look.current.zoom - e.deltaY * 0.001, 0.55, 1.85);
      requestRef.current();
    };
    c.addEventListener('wheel', wheel, { passive: false });
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      const enabled = canAnimate();
      setMotion(enabled);
      if (!enabled) setSpin(false);
    };
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-motion'],
    });
    mq.addEventListener('change', update);
    requestRef.current();
    return () => {
      observer.disconnect();
      mq.removeEventListener('change', update);
      c.removeEventListener('wheel', wheel);
      if (pending.current !== undefined) cancelAnimationFrame(pending.current);
      pending.current = undefined;
    };
  }, []);
  useEffect(() => {
    texels.current = pixels(quads, skin, cape);
    requestRef.current();
  }, [skin, cape, version, quads]);
  useEffect(() => { requestRef.current(); }, [rig]);
  useEffect(() => {
    if (!spin || !motion) return;
    let last = 0,
      painted = 0;
    const loop = (t: number) => {
      if (!document.hidden && !drag.current && last)
        look.current.yaw += Math.min(t - last, 70) * 0.00055;
      if (!document.hidden && t - painted >= 1000 / 30) {
        requestRef.current();
        painted = t;
      }
      last = t;
      spinFrame.current = requestAnimationFrame(loop);
    };
    spinFrame.current = requestAnimationFrame(loop);
    return () => {
      if (spinFrame.current !== undefined) cancelAnimationFrame(spinFrame.current);
      spinFrame.current = undefined;
    };
  }, [spin, motion]);
  return (
    <div className="skin3d">
      <div className="skin-preview-stage">
        <span className="skin-studio-tag">
          <i /> 3D · Студия
        </span>
        <canvas
          ref={canvas}
          className="skin3d-canvas"
          width={VIEW_W}
          height={VIEW_H}
          tabIndex={0}
          aria-label="Объёмный просмотр скина. Стрелки поворачивают, плюс и минус приближают, Home возвращает вид."
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId) return;
            look.current.yaw += (e.clientX - d.x) * 0.009;
            look.current.pitch = clamp(look.current.pitch + (e.clientY - d.y) * 0.009, -1.05, 1.05);
            drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
            request();
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
          onKeyDown={(e) => {
            if (
              !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', 'Home'].includes(
                e.key,
              )
            )
              return;
            e.preventDefault();
            if (e.key === 'Home') reset();
            else if (e.key === '+' || e.key === '=') adjustZoom(0.12);
            else if (e.key === '-') adjustZoom(-0.12);
            else {
              setSpin(false);
              if (e.key === 'ArrowLeft') look.current.yaw -= 0.12;
              if (e.key === 'ArrowRight') look.current.yaw += 0.12;
              if (e.key === 'ArrowUp')
                look.current.pitch = clamp(look.current.pitch - 0.1, -1.05, 1.05);
              if (e.key === 'ArrowDown')
                look.current.pitch = clamp(look.current.pitch + 0.1, -1.05, 1.05);
              request();
            }
          }}
        />
        <div className="skin-view-hint">Перетащите для поворота · Колесо для масштаба</div>
      </div>
      <div className="skin-view-controls" role="group" aria-label="Управление 3D">
        <button
          type="button"
          className="btn skin-view-icon"
          title="Спереди"
          aria-label="Камера спереди"
          onClick={() => face(false)}
        >
          <UserRound size={17} />
        </button>
        <button
          type="button"
          className="btn skin-view-icon"
          title="Сзади"
          aria-label="Камера сзади"
          onClick={() => face(true)}
        >
          <FlipHorizontal2 size={17} />
        </button>
        <span className="skin-control-divider" />
        <button
          type="button"
          className="btn skin-view-icon"
          aria-label="Отдалить"
          title="Отдалить"
          onClick={() => adjustZoom(-0.14)}
        >
          <ZoomOut size={17} />
        </button>
        <button
          type="button"
          className="btn skin-view-icon"
          aria-label="Приблизить"
          title="Приблизить"
          onClick={() => adjustZoom(0.14)}
        >
          <ZoomIn size={17} />
        </button>
        <button
          type="button"
          className={'btn skin-view-icon' + (spin ? ' on' : '')}
          aria-pressed={spin}
          disabled={!motion}
          title={motion ? 'Автовращение' : 'Анимация отключена'}
          aria-label="Автовращение"
          onClick={() => setSpin((v) => !v)}
        >
          <RotateCw size={17} />
        </button>
        <span className="skin-control-divider" />
        <button
          type="button"
          className="btn skin-view-icon"
          title="Сбросить вид"
          aria-label="Сбросить вид"
          onClick={reset}
        >
          <RotateCcw size={17} />
        </button>
      </div>
      <details className="skin-lighting">
        <summary><Sun size={16} aria-hidden="true" /><span>Освещение</span><ChevronDown size={16} className="skin-light-chevron" aria-hidden="true" /></summary>
        <div className="skin-lighting-controls">
          <label className="skin-light-slider">
            <span>Яркость</span><output>{lighting.intensity}%</output>
            <input type="range" min={70} max={135} step={5} value={lighting.intensity}
              aria-label="Яркость освещения" onChange={e => onLightingChange({...lighting,intensity:Number(e.currentTarget.value)})} />
          </label>
          <label className="skin-light-slider">
            <span>Направление</span><output>{lighting.direction === 0 ? 'Исходное' : `${lighting.direction}°`}</output>
            <input type="range" min={-180} max={180} step={15} value={lighting.direction}
              aria-label="Направление света" onChange={e => onLightingChange({...lighting,direction:Number(e.currentTarget.value)})} />
          </label>
          <div className="skin-light-presets" role="group" aria-label="Температура света">
            {([['warm','Тёплый'],['neutral','Нейтральный'],['cool','Холодный']] as [LightTemperature,string][]).map(([temperature,label]) => (
              <button key={temperature} type="button" className={lighting.temperature===temperature?'on':''}
                aria-pressed={lighting.temperature===temperature} onClick={() => onLightingChange({...lighting,temperature})}>{label}</button>
            ))}
          </div>
          <div className="skin-light-footer"><small>Только предпросмотр, PNG не изменяется.</small>
            <button type="button" onClick={() => onLightingChange({...DEFAULT_STUDIO_LIGHTING})}>Сбросить свет</button></div>
        </div>
      </details>
    </div>
  );
}
