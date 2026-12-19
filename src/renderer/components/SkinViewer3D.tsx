/**
 * 3D-просмотр скина: персонаж и плащ из квадратиков-пикселей, рисуются на обычном canvas.
 * Тянете мышкой, чтобы повернуть, колесом меняете размер. Без сторонних библиотек.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

type Vec = [number, number, number];

/** Одна клеточка текстуры, превращённая в плоский квадрат в пространстве. */
interface Quad {
  c: [Vec, Vec, Vec, Vec];
  n: Vec;
  cape: boolean;
  tx: number;
  ty: number;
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
          // сдвиг в место на теле (плащ ещё и развёрнут на 180° вокруг вертикали)
          const place = (q: Vec): Vec => [
            q[0] * flip + b.at[0],
            q[1] + b.at[1] - 16,
            q[2] * flip + b.at[2],
          ];
          out.push({
            c: p.map(place) as Quad['c'],
            n: [n[0] * flip, n[1], n[2] * flip],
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

const VIEW_W = 340;
const VIEW_H = 460;
const START = { yaw: 0.6, pitch: 0.15, zoom: 1 };

export function SkinViewer3D(props: {
  skin: HTMLCanvasElement;
  cape: HTMLCanvasElement | null;
  version: number;
}): JSX.Element {
  const { skin, cape, version } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const quads = useMemo(buildQuads, []);
  const look = useRef({ ...START });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [spin, setSpin] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = VIEW_W * dpr;
    c.height = VIEW_H * dpr;
    const skinPx = skin.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, 64, 64);
    const capePx = cape?.getContext('2d', { willReadFrequently: true })?.getImageData(0, 0, 64, 32);
    let raf = 0;
    let last = performance.now();

    const draw = (): void => {
      const { yaw, pitch, zoom } = look.current;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const rot = (p: Vec): Vec => {
        const x1 = p[0] * cy + p[2] * sy;
        const z1 = -p[0] * sy + p[2] * cy;
        return [x1, p[1] * cp - z1 * sp, p[1] * sp + z1 * cp];
      };
      const dist = 110;
      const k = 8.5 * zoom * dpr;
      const cx = (VIEW_W * dpr) / 2;
      const cyScreen = (VIEW_H * dpr) / 2;
      const proj = (p: Vec): [number, number] => {
        const f = dist / (dist - p[2]);
        return [cx + p[0] * k * f, cyScreen - p[1] * k * f];
      };

      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      type Item = { z: number; pts: [number, number][]; fill: string };
      const items: Item[] = [];
      for (const q of quads) {
        const src = q.cape ? capePx : skinPx;
        if (!src) continue;
        const o = (q.ty * 64 + q.tx) * 4;
        const a = src.data[o + 3]!;
        if (a < 10) continue;
        const nr = rot(q.n);
        const mid: Vec = [0, 0, 0];
        for (const p of q.c) {
          mid[0] += p[0] / 4;
          mid[1] += p[1] / 4;
          mid[2] += p[2] / 4;
        }
        const m = rot(mid);
        // обратную сторону не рисуем
        if ((0 - m[0]) * nr[0] + (0 - m[1]) * nr[1] + (dist - m[2]) * nr[2] <= 0) continue;
        const shade = 0.6 + 0.4 * Math.max(0, nr[2] * 0.8 + nr[1] * 0.5);
        const r = Math.round(src.data[o]! * shade);
        const gr = Math.round(src.data[o + 1]! * shade);
        const b = Math.round(src.data[o + 2]! * shade);
        items.push({
          z: m[2],
          pts: q.c.map((p) => proj(rot(p))),
          fill: `rgba(${r},${gr},${b},${a / 255})`,
        });
      }
      // от дальних к ближним
      items.sort((p, q) => p.z - q.z);
      g.lineWidth = 0.7 * dpr;
      g.lineJoin = 'round';
      for (const it of items) {
        g.beginPath();
        g.moveTo(it.pts[0]![0], it.pts[0]![1]);
        for (let i = 1; i < 4; i++) g.lineTo(it.pts[i]![0], it.pts[i]![1]);
        g.closePath();
        g.fillStyle = it.fill;
        g.strokeStyle = it.fill;
        g.fill();
        g.stroke();
      }
    };

    const loop = (t: number): void => {
      if (spin && !drag.current) look.current.yaw += (t - last) * 0.0012;
      last = t;
      draw();
      if (spin) raf = requestAnimationFrame(loop);
    };
    if (spin) raf = requestAnimationFrame(loop);
    else draw();
    return () => cancelAnimationFrame(raf);
    // tick — повод перерисовать после поворота мышкой
  }, [skin, cape, version, quads, spin, tick]);

  return (
    <div className="skin3d">
      <canvas
        ref={canvas}
        className="skin3d-canvas"
        style={{ width: VIEW_W, height: VIEW_H }}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          look.current.yaw += (e.clientX - d.x) * 0.01;
          look.current.pitch = Math.max(-1.2, Math.min(1.2, look.current.pitch + (e.clientY - d.y) * 0.01));
          drag.current = { x: e.clientX, y: e.clientY };
          setTick((n) => n + 1);
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onWheel={(e) => {
          look.current.zoom = Math.max(0.6, Math.min(2, look.current.zoom - e.deltaY * 0.001));
          setTick((n) => n + 1);
        }}
      />
      <div className="row">
        <label className="check">
          <input type="checkbox" checked={spin} onChange={(e) => setSpin(e.target.checked)} />
          Крутить сам
        </label>
        <button
          className="btn small"
          onClick={() => {
            look.current = { ...START };
            setTick((n) => n + 1);
          }}
        >
          <RotateCcw size={14} /> Сбросить вид
        </button>
      </div>
      <small className="muted">Потяните мышкой, чтобы повернуть. Колесо мыши — приблизить.</small>
    </div>
  );
}
