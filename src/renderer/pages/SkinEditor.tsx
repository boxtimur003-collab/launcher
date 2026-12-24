/** Редактор скина: рисуем прямо на персонаже спереди и сзади или на развёртке. */
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as Press } from 'react';
import { get, ref, set } from 'firebase/database';
import {
  Brush,
  Download,
  Eraser,
  PaintBucket,
  Pipette,
  Trash2,
  Undo2,
  Upload,
  Shirt,
  Check,
  Layers,
} from 'lucide-react';
import { SkinViewer3D, starterSkin } from '../components/SkinViewer3D';
import { DEFAULT_STUDIO_LIGHTING, type StudioLighting } from '../../shared/skinStudio';
import { rtdb } from '../social/firebase';
import { useSocial } from '../social/SocialProvider';
import { useLauncher } from '../store';

/** Часть на экране: откуда в скине (x, y), размер и место в окне (dx, dy). */
type Part = [x: number, y: number, w: number, h: number, dx: number, dy: number];
const at = (p: number[][]): Part[] => p as Part[];
// порядок частей: голова, тело, две руки, две ноги
const VIEWS = {
  front: {
    label: 'Спереди',
    w: 16,
    h: 32,
    base: at([
      [8, 8, 8, 8, 4, 0],
      [20, 20, 8, 12, 4, 8],
      [44, 20, 4, 12, 0, 8],
      [36, 52, 4, 12, 12, 8],
      [4, 20, 4, 12, 4, 20],
      [20, 52, 4, 12, 8, 20],
    ]),
    outer: at([
      [40, 8, 8, 8, 4, 0],
      [20, 36, 8, 12, 4, 8],
      [44, 36, 4, 12, 0, 8],
      [52, 52, 4, 12, 12, 8],
      [4, 36, 4, 12, 4, 20],
      [4, 52, 4, 12, 8, 20],
    ]),
  },
  back: {
    label: 'Сзади',
    w: 16,
    h: 32,
    base: at([
      [24, 8, 8, 8, 4, 0],
      [32, 20, 8, 12, 4, 8],
      [52, 20, 4, 12, 12, 8],
      [44, 52, 4, 12, 0, 8],
      [12, 20, 4, 12, 8, 20],
      [28, 52, 4, 12, 4, 20],
    ]),
    outer: at([
      [56, 8, 8, 8, 4, 0],
      [32, 36, 8, 12, 4, 8],
      [52, 36, 4, 12, 12, 8],
      [60, 52, 4, 12, 0, 8],
      [12, 36, 4, 12, 8, 20],
      [12, 52, 4, 12, 4, 20],
    ]),
  },
  sheet: {
    label: 'Развёртка',
    w: 64,
    h: 64,
    base: at([[0, 0, 64, 64, 0, 0]]),
    outer: at([[0, 0, 64, 64, 0, 0]]),
  },
};
/** Вкладки редактора: три вида для рисования и просмотр в 3D. */
type Tab = keyof typeof VIEWS | 'view3d';
const TOOLS = {
  brush: ['Кисть', Brush],
  erase: ['Ластик', Eraser],
  fill: ['Заливка', PaintBucket],
  pick: ['Пипетка', Pipette],
} as const;
const PALETTE = [
  '#f1c7a3',
  '#c68642',
  '#8d5524',
  '#3b2414',
  '#ffffff',
  '#9aa0a6',
  '#202124',
  '#e5484d',
  '#f28c28',
  '#f5d547',
  '#3fbf5f',
  '#2a9d8f',
  '#3b82f6',
  '#27408b',
  '#8b5cf6',
  '#ec4899',
];
const SCALE = 16;

const hex = (d: Uint8ClampedArray): string =>
  `#${[0, 1, 2].map((i) => d[i]!.toString(16).padStart(2, '0')).join('')}`;

export function SkinEditor(): JSX.Element {
  const { uid } = useSocial();
  const L = useLauncher();
  const nick = L.settings?.nickname.toLowerCase() ?? '';
  const [skin] = useState(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    starterSkin(c);
    return c;
  });
  const view = useRef<HTMLCanvasElement>(null);
  const undo = useRef<ImageData[]>([]);
  const [tab, setTab] = useState<Tab>('view3d');
  const [lighting, setLighting] = useState<StudioLighting>({...DEFAULT_STUDIO_LIGHTING});
  const [cape, setCape] = useState<HTMLCanvasElement | null>(null);
  const side: keyof typeof VIEWS = tab === 'view3d' ? 'front' : tab;
  const [outer, setOuter] = useState(false);
  const [tool, setTool] = useState<keyof typeof TOOLS>('brush');
  const [color, setColor] = useState('#e5484d');
  const [version, setVersion] = useState(0);
  const redraw = (): void => setVersion((v) => v + 1);
  const g = skin.getContext('2d')!;
  const shape = VIEWS[side];
  const parts = outer ? shape.outer : shape.base;

  const remember = (): void => {
    undo.current = [...undo.current.slice(-49), g.getImageData(0, 0, 64, 64)];
  };

  const openCape = (src: string, current = () => true): void => {
    const img = new Image();
    img.onload = () => {
      if (!current()) return;
      if (img.width !== 64 || img.height !== 32)
        return L.toast('error', 'Плащ должен быть PNG ровно 64×32.');
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 32;
      c.getContext('2d', { willReadFrequently: true })!.drawImage(img, 0, 0);
      setCape(c);
    };
    img.src = src;
  };

  const open = (src: string, current = () => true, rememberPrevious = true): void => {
    const img = new Image();
    img.onload = () => {
      if (!current()) return;
      if (img.width !== 64 || (img.height !== 64 && img.height !== 32))
        return L.toast('error', 'Нужен PNG 64×64 или 64×32.');
      if (rememberPrevious) remember();
      g.clearRect(0, 0, 64, 64);
      g.drawImage(img, 0, 0);
      if (img.height === 32) {
        // старый формат: левые конечности берём с правых
        g.drawImage(img, 0, 16, 16, 16, 16, 48, 16, 16);
        g.drawImage(img, 40, 16, 16, 16, 32, 48, 16, 16);
      }
      redraw();
    };
    img.src = src;
  };

  useEffect(() => {
    let alive = true;
    starterSkin(skin);
    undo.current = [];
    setCape(null);
    redraw();
    if (!nick) return;
    const apply = (png: string | null, capePng: string | null): void => {
      if (!alive) return;
      if (png) open(`data:image/png;base64,${png}`, () => alive, false);
      if (capePng) openCape(`data:image/png;base64,${capePng}`, () => alive);
    };
    // Сначала кэш на диске: он обновляется при входе в игру, поэтому редактор не ходит в базу
    // при каждом открытии. В базу идём только один раз, если в кэше этого ника ещё ничего нет.
    void window.timor.skins
      .cached(nick)
      .then((c) => {
        if (c) return apply(c.png, c.cape);
        if (!uid) return;
        return get(ref(rtdb, `skins/${nick}`))
          .then((snap) => {
            const v = snap.val() as { png?: string; cape?: string } | null;
            apply(v?.png ?? null, v?.cape ?? null);
            if (v?.png) void window.timor.skins.store(nick, v.png, v.cape ?? null);
          })
          .catch(() => L.toast('error', 'Не удалось загрузить сохранённый скин.'));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, nick]);

  useEffect(() => {
    const c = view.current;
    const out = c?.getContext('2d');
    if (!c || !out) return;
    c.width = shape.w * SCALE;
    c.height = shape.h * SCALE;
    out.imageSmoothingEnabled = false;
    const draw = (list: Part[]): void =>
      list.forEach(([x, y, w, h, dx, dy]) =>
        out.drawImage(skin, x, y, w, h, dx * SCALE, dy * SCALE, w * SCALE, h * SCALE),
      );
    draw(shape.base);
    if (outer && side !== 'sheet') draw(shape.outer);
    out.strokeStyle = '#ffffff1f';
    parts.forEach(([, , w, h, dx, dy]) => {
      const step = side === 'sheet' ? 8 : 1;
      for (let i = 0; i < w; i += step)
        for (let j = 0; j < h; j += step)
          out.strokeRect(
            (dx + i) * SCALE + 0.5,
            (dy + j) * SCALE + 0.5,
            step * SCALE,
            step * SCALE,
          );
    });
  }, [skin, shape, parts, outer, side, version, tab]);

  const paint = (e: Press<HTMLCanvasElement>, first: boolean): void => {
    if (!(e.buttons & 1)) return;
    const box = e.currentTarget.getBoundingClientRect();
    const vx = Math.floor(((e.clientX - box.left) / box.width) * shape.w);
    const vy = Math.floor(((e.clientY - box.top) / box.height) * shape.h);
    const part = parts.find(
      ([, , w, h, dx, dy]) => vx >= dx && vx < dx + w && vy >= dy && vy < dy + h,
    );
    if (!part) return;
    const [px, py, w, h, dx, dy] = part;
    const x = px + vx - dx;
    const y = py + vy - dy;
    if (tool === 'pick') {
      const d = g.getImageData(x, y, 1, 1).data;
      if (d[3]) {
        setColor(hex(d));
        setTool('brush');
      }
      return;
    }
    if (first) remember();
    g.fillStyle = color;
    if (tool === 'brush') g.fillRect(x, y, 1, 1);
    else if (tool === 'erase') g.clearRect(x, y, 1, 1);
    else if (first) {
      // заливка соседних пикселей того же цвета в пределах одной части
      const key = (i: number, j: number): string => g.getImageData(i, j, 1, 1).data.join();
      const from = key(x, y);
      const seen = new Set<string>();
      const queue: [number, number][] = [[x, y]];
      while (queue.length) {
        const [i, j] = queue.pop()!;
        if (i < px || j < py || i >= px + w || j >= py + h || seen.has(`${i},${j}`)) continue;
        seen.add(`${i},${j}`);
        if (key(i, j) !== from) continue;
        g.clearRect(i, j, 1, 1);
        g.fillRect(i, j, 1, 1);
        queue.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
      }
    }
    redraw();
  };

  const back = (): void => {
    const last = undo.current.pop();
    if (!last) return;
    g.putImageData(last, 0, 0);
    redraw();
  };

  const save = (): void => {
    if (!uid) return L.toast('error', 'Сначала войдите в аккаунт.');
    const png = skin.toDataURL('image/png').split(',')[1]!;
    if (png.length >= 30_000)
      return L.toast('error', 'Скин слишком тяжёлый. Уберите шум и мелкие детали.');
    const capePng = cape ? cape.toDataURL('image/png').split(',')[1]! : null;
    if (capePng && capePng.length >= 30_000) return L.toast('error', 'Плащ слишком тяжёлый.');
    // скин привязан к нику, поэтому сохраняем его под всеми никами игрока
    const nicks = [
      ...new Set([nick, ...(L.settings?.nicknames ?? []).map((n) => n.toLowerCase())]),
    ].filter((n) => /^[a-z0-9_]{3,16}$/.test(n));
    if (!nicks.length)
      return L.toast('error', 'Ник должен состоять из 3–16 латинских букв, цифр или _.');
    void Promise.allSettled(
      nicks.map((n) =>
        set(ref(rtdb, `skins/${n}`), capePng ? { uid, png, cape: capePng } : { uid, png }),
      ),
    ).then((r) => {
      const busy = nicks.filter((_, i) => r[i]!.status === 'rejected');
      // то, что записалось в базу, сразу кладём в кэш: игра и редактор возьмут это без скачивания
      nicks.forEach((n, i) => {
        if (r[i]!.status === 'fulfilled') void window.timor.skins.store(n, png, capePng);
      });
      if (!busy.length) return L.toast('success', 'Скин сохранён');
      const msg = `Не сохранено для: ${busy.join(', ')}. Ник занят другим игроком или не обновлены правила базы (для плаща их нужно опубликовать заново).`;
      L.toast(busy.length === nicks.length ? 'error' : 'info', msg);
    });
  };

  return (
    <div className="skin skin-studio">
      <header className="skin-editor-head">
        <div>
          <div className="skin-editor-kicker">
            <Shirt size={15} /> Мастерская Minecraft
          </div>
          <h1>Редактор скина</h1>
          <p className="muted">
            Создайте свой образ или проверьте готовую текстуру в студийном свете.
          </p>
        </div>
        <div className="skin-format-badge">
          <span>PNG</span>
          <strong>64 × 64</strong>
          <small>Скин Minecraft</small>
        </div>
      </header>
      <section className="skin-tools skin-work-card" aria-label="Инструменты рисования">
        <h2>Инструменты</h2>
        {(Object.keys(TOOLS) as (keyof typeof TOOLS)[]).map((k) => {
          const [label, Icon] = TOOLS[k];
          return (
            <button
              key={k}
              type="button"
              aria-pressed={tool === k}
              disabled={tab === 'view3d'}
              className={tool === k ? 'on' : ''}
              onClick={() => setTool(k)}
            >
              <Icon size={18} /> {label}
            </button>
          );
        })}
        <button type="button" disabled={!undo.current.length} onClick={back}>
          <Undo2 size={18} /> Отменить
        </button>
        {tab === 'view3d' && (
          <small className="muted skin-tools-note">Выберите плоский вид, чтобы рисовать.</small>
        )}
      </section>
      <section className="skin-stage skin-work-card" aria-label="Область редактирования">
        <div className="skin-tabs" role="group" aria-label="Вид скина">
          <button
            type="button"
            aria-pressed={tab === 'view3d'}
            className={tab === 'view3d' ? 'on' : ''}
            onClick={() => setTab('view3d')}
          >
            3D
          </button>
          {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={tab === k}
              className={tab === k ? 'on' : ''}
              onClick={() => setTab(k)}
            >
              {VIEWS[k].label}
            </button>
          ))}
        </div>
        {tab === 'view3d' ? (
          <SkinViewer3D skin={skin} cape={cape} version={version} lighting={lighting} onLightingChange={setLighting} />
        ) : (
          <div className="skin-paint-stage">
            <canvas
              ref={view}
              className="skin-paint-canvas"
              aria-label={'Рисование: ' + shape.label}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                paint(e, true);
              }}
              onPointerMove={(e) => paint(e, false)}
            />
          </div>
        )}
        {tab !== 'view3d' && side !== 'sheet' && (
          <label className="skin-layer-control">
            <Layers size={17} />
            <span>
              Второй слой<small className="muted">Одежда, шлем</small>
            </span>
            <input className="switch-input" role="switch" type="checkbox" checked={outer} onChange={(e) => setOuter(e.target.checked)} />
          </label>
        )}
      </section>
      <aside className="skin-side skin-work-card">
        <div className="skin-side-heading">
          <h2>Палитра</h2>
          <span className="skin-color-value" style={{ '--swatch': color } as CSSProperties}>
            {color.toUpperCase()}
          </span>
        </div>
        <div className="skin-palette" role="group" aria-label="Цвета">
          {PALETTE.map((c) => (
            <button
              key={c}
              title={c}
              aria-label={'Цвет ' + c}
              aria-pressed={c === color}
              className={c === color ? 'on' : ''}
              style={{ background: c }}
              onClick={() => setColor(c)}
            />
          ))}
        </div>
        <label className="skin-custom-color">
          Свой цвет{' '}
          <input
            aria-label="Свой цвет"
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
        </label>
        <div className="skin-side-divider" />
        <h2>Файлы и плащ</h2>
        <label className="btn">
          <Upload size={16} /> Открыть PNG
          <input
            type="file"
            accept="image/png"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              const r = new FileReader();
              r.onload = () => open(String(r.result));
              r.readAsDataURL(f);
            }}
          />
        </label>
        <label className="btn">
          <Upload size={16} /> {cape ? 'Заменить плащ' : 'Загрузить плащ'}
          <input
            type="file"
            accept="image/png"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              const r = new FileReader();
              r.onload = () => openCape(String(r.result));
              r.readAsDataURL(f);
            }}
          />
        </label>
        {cape && (
          <button className="btn" onClick={() => setCape(null)}>
            <Trash2 size={16} /> Убрать плащ
          </button>
        )}
        <button
          className="btn"
          onClick={() => {
            const a = document.createElement('a');
            a.href = skin.toDataURL('image/png');
            a.download = `${nick || 'skin'}.png`;
            a.click();
          }}
        >
          <Download size={16} /> Скачать PNG
        </button>
        <button className="btn primary skin-save" onClick={save}>
          <Check size={17} /> Сохранить скин
        </button>
        <small className="muted skin-help">
          Скин и плащ сохраняются вместе и видны в сборках с Fabric, Forge, Quilt и NeoForge у тех,
          кто играет через Тимор лаунчер. Плащ: PNG ровно 64×32. В чистой (vanilla) сборке скины не
          работают.
        </small>
      </aside>
    </div>
  );
}
