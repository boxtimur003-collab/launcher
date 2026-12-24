/**
 * Curated original illustrated avatars. Legacy profile IDs pk:category:0…49 remain valid;
 * their display maps deterministically to this category's artwork without rewriting profiles.
 * Uploaded photos are preserved.
 */
import { defaultGroupAvatarSrc, defaultUserAvatarSrc } from '../../../web/assets/default-avatar-art.mjs';
export { defaultGroupAvatarSrc, defaultUserAvatarSrc };
import { presetAvatarArt, PRESET_ART_COUNT } from '../../../web/assets/preset-avatar-art.mjs';

export interface AvatarCategory {
  id: string;
  label: string;
}

export const AVATAR_CATEGORIES: AvatarCategory[] = [
  { id: 'cat', label: 'Котики' },
  { id: 'dog', label: 'Собаки' },
  { id: 'fox', label: 'Лисы' },
  { id: 'bear', label: 'Медведи' },
  { id: 'bunny', label: 'Зайцы' },
  { id: 'owl', label: 'Совы' },
  { id: 'robot', label: 'Роботы' },
  { id: 'monster', label: 'Монстры' },
  { id: 'alien', label: 'Пришельцы' },
  { id: 'block', label: 'Блоки' },
];

/** Legacy ID limit (also enforced in Firebase rules). */
export const AVATARS_PER_CATEGORY = 50;
export const PRESET_AVATARS_PER_CATEGORY = PRESET_ART_COUNT;
/** Самый большой допустимый размер своего фото в символах data-URL (то же число в правилах Firestore). */
export const MAX_CUSTOM_AVATAR = 14000;
export const MAX_ABOUT = 80;

/** [фон, основной, тень, светлый, акцент] */
type Pal = [string, string, string, string, string];

const DARK = '#1b1b22';
const WHITE = '#ffffff';

const ANIMAL: Pal[] = [
  ['#3b2a1a', '#e8923a', '#b8691f', '#fff1d6', '#ff8fa3'],
  ['#262b36', '#9aa3b2', '#6b7384', '#eef1f6', '#f5a9b8'],
  ['#2e2a3d', '#3d3d4a', '#24242c', '#8a8a99', '#e8a33d'],
  ['#27384a', '#f1f1f1', '#c9ccd6', '#ffffff', '#ffb3c1'],
  ['#2d3a2a', '#8a5a36', '#5e3a20', '#e8d2b0', '#d98a6a'],
  ['#3a2f4a', '#f0d9a8', '#c9a96b', '#fff8e8', '#f29aa0'],
  ['#3a2630', '#7b95b8', '#566b8c', '#e6eefa', '#f5a0b8'],
  ['#1f3a3a', '#c8642a', '#8f3f14', '#ffe2c4', '#ffd36b'],
  ['#2a2f45', '#e6c15a', '#b08f2e', '#fff4cc', '#e07a5f'],
  ['#1f2f3f', '#e89ab8', '#b96a88', '#ffe6ef', '#8fd3ff'],
];

const ROBOT: Pal[] = [
  ['#1f2a3a', '#aab4c4', '#6f7b8f', '#e4ebf5', '#38e0ff'],
  ['#2a2230', '#c4b08a', '#8f7a52', '#f2e6c8', '#ff9d2e'],
  ['#1d2d25', '#9db8a8', '#62806f', '#dcefe3', '#4dff8a'],
  ['#2e1f2a', '#b8a0c4', '#7d6890', '#eadcf2', '#ff5ad1'],
  ['#2b2420', '#c49a8a', '#8f6454', '#f2d9cf', '#ff5252'],
  ['#202a36', '#7f93b0', '#546580', '#d5e0f2', '#ffe14d'],
  ['#262626', '#8c8c8c', '#5c5c5c', '#d9d9d9', '#7d9bff'],
  ['#1f3030', '#7fb5b5', '#4c8080', '#d3f0f0', '#ff7b4d'],
  ['#30261f', '#d0b27a', '#997c45', '#f7ead0', '#4de1c2'],
  ['#2a1f30', '#a08fd0', '#6c5aa0', '#e0d9f7', '#b6ff4d'],
];

const MONSTER: Pal[] = [
  ['#1f3022', '#5fbf5f', '#3d8f3d', '#e8ffd9', '#ffd84d'],
  ['#2a1f3a', '#9b6bd9', '#6c43a8', '#f0e3ff', '#ffd84d'],
  ['#3a1f1f', '#e05a4f', '#a83a32', '#ffe3de', '#ffe14d'],
  ['#1f2a3a', '#4f8fe0', '#325fa8', '#dcebff', '#ff9d4d'],
  ['#1f3333', '#3fbfb0', '#2a8a80', '#d8fff9', '#ff6b9a'],
  ['#3a2a1a', '#e08a3a', '#a85d1f', '#ffe9d1', '#6bd0ff'],
  ['#2a3318', '#a8d048', '#759a2a', '#f3ffd0', '#ff5a5a'],
  ['#3a1f30', '#e060a8', '#a83a78', '#ffe0f2', '#7bffd4'],
  ['#262a30', '#8a94a8', '#5c6678', '#e3e8f2', '#ff8f4d'],
  ['#2a1f40', '#7b5be0', '#5036b0', '#e6dcff', '#4dffa8'],
];

const ALIEN: Pal[] = [
  ['#16283a', '#7fe08a', '#4fb05a', '#e0ffe3', '#ff5ad1'],
  ['#2a1a3a', '#b08af0', '#7a55c0', '#efe5ff', '#4dffa8'],
  ['#1a3238', '#6fd8e8', '#3fa5b8', '#dcfaff', '#ffd84d'],
  ['#3a2a1a', '#e0c870', '#b09a3f', '#fff6d0', '#ff5a8f'],
  ['#32201a', '#f0a07a', '#c06f4a', '#ffe6d9', '#6bd0ff'],
  ['#1a2a1f', '#a0e060', '#70b030', '#efffd0', '#ff7b4d'],
  ['#2a2a38', '#c0c8e8', '#8590b8', '#f0f3ff', '#ff5252'],
  ['#381a2a', '#f08ab8', '#c05a88', '#ffe3f0', '#4de1ff'],
  ['#1a3330', '#5fe0c0', '#35b090', '#d6fff3', '#ff9d2e'],
  ['#22223a', '#7a8af0', '#4a5ac0', '#e0e5ff', '#d1ff4d'],
];

/** Блоки: [фон, кожа, волосы, белок, глаза] */
const BLOCK: Pal[] = [
  ['#2a3a4a', '#f2c9a0', '#4a3020', WHITE, '#3d7fe0'],
  ['#3a2a3a', '#d9a577', '#1f1f26', WHITE, '#3d9f4d'],
  ['#2a3a2f', '#a97a54', '#7a3a1f', WHITE, '#6b4a2a'],
  ['#3a352a', '#f5d6b8', '#e0b040', WHITE, '#3d7fe0'],
  ['#2f2a40', '#7b5238', '#14141a', WHITE, '#2a2a2a'],
  ['#3a2a2a', '#e8b890', '#c0452a', WHITE, '#3d9f4d'],
  ['#2a3a3a', '#f2c9a0', '#8a8a96', WHITE, '#3d7fe0'],
  ['#34303a', '#c89468', '#3a2a5a', WHITE, '#b04ad0'],
  ['#2a2f3a', '#f5d6b8', '#2a6a4a', WHITE, '#e0a030'],
  ['#3a2f34', '#9b6a45', '#e07ab0', WHITE, '#3d7fe0'],
];

const PALETTES: Record<string, Pal[]> = {
  cat: ANIMAL,
  dog: ANIMAL,
  fox: ANIMAL,
  bear: ANIMAL,
  bunny: ANIMAL,
  owl: ANIMAL,
  robot: ROBOT,
  monster: MONSTER,
  alien: ALIEN,
  block: BLOCK,
};

// ---------- рисование ----------

type Grid = Map<number, string>;
const SIZE = 16;

function put(g: Grid, x: number, y: number, c: string): void {
  if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) g.set(y * SIZE + x, c);
}
function rect(g: Grid, x: number, y: number, w: number, h: number, c: string): void {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(g, x + i, y + j, c);
}
/** Точка и её зеркальное отражение. */
function mir(g: Grid, x: number, y: number, c: string): void {
  put(g, x, y, c);
  put(g, SIZE - 1 - x, y, c);
}
function mirRect(g: Grid, x: number, y: number, w: number, h: number, c: string): void {
  rect(g, x, y, w, h, c);
  rect(g, SIZE - x - w, y, w, h, c);
}

/** Голова со срезанными углами. */
function head(g: Grid, c: string, top = 4, bottom = 13, left = 3): void {
  for (let y = top; y <= bottom; y++) {
    const edge = y === top || y === bottom ? 1 : 0;
    rect(g, left + edge, y, SIZE - 2 * (left + edge), 1, c);
  }
}

function eyes(g: Grid, style: number, y = 7): void {
  switch (style) {
    case 0:
      mirRect(g, 5, y, 1, 2, DARK);
      break;
    case 1:
      mirRect(g, 4, y, 2, 2, DARK);
      mir(g, 4, y, WHITE);
      break;
    case 2:
      mir(g, 4, y + 1, DARK);
      mir(g, 5, y, DARK);
      mir(g, 6, y + 1, DARK);
      break;
    case 3:
      mirRect(g, 4, y + 1, 3, 1, DARK);
      break;
    default:
      rect(g, 5, y, 1, 2, DARK);
      rect(g, 9, y + 1, 3, 1, DARK);
  }
}

/** Отметины на мордочке: у каждой палитры своя. */
function mark(g: Grid, style: number, p: Pal): void {
  switch (style) {
    case 1:
      mir(g, 4, 10, p[4]);
      break;
    case 2:
      rect(g, 7, 4, 2, 1, p[2]);
      rect(g, 6, 5, 4, 1, p[2]);
      break;
    case 3:
      rect(g, 3, 6, 3, 3, p[2]);
      break;
    case 4:
      rect(g, 7, 4, 2, 3, p[3]);
      break;
    default:
  }
}

function muzzle(g: Grid, p: Pal, kind: 'cat' | 'dog' | 'fox' | 'bear' | 'bunny'): void {
  rect(g, 6, 10, 4, 3, p[3]);
  if (kind === 'fox') {
    rect(g, 3, 10, 3, 3, p[3]);
    rect(g, 10, 10, 3, 3, p[3]);
  }
  put(g, 7, 10, DARK);
  put(g, 8, 10, DARK);
  if (kind === 'cat') {
    put(g, 6, 12, DARK);
    put(g, 7, 11, DARK);
    put(g, 8, 11, DARK);
    put(g, 9, 12, DARK);
    mirRect(g, 1, 10, 2, 1, p[3]);
  } else if (kind === 'dog') {
    put(g, 7, 11, DARK);
    put(g, 8, 11, DARK);
    rect(g, 7, 12, 2, 1, p[4]);
  } else {
    put(g, 7, 11, DARK);
    put(g, 8, 11, DARK);
  }
}

function drawAnimal(
  g: Grid,
  kind: 'cat' | 'dog' | 'fox' | 'bear' | 'bunny',
  p: Pal,
  eye: number,
  mk: number,
): void {
  // уши
  if (kind === 'cat') {
    mir(g, 3, 3, p[1]);
    mirRect(g, 3, 4, 3, 1, p[1]);
    mir(g, 3, 2, p[1]);
    mir(g, 4, 3, p[4]);
  } else if (kind === 'fox') {
    mir(g, 4, 1, p[1]);
    mirRect(g, 4, 2, 2, 1, p[1]);
    mirRect(g, 3, 3, 3, 1, p[1]);
    mir(g, 4, 3, p[2]);
    mir(g, 4, 2, p[2]);
  } else if (kind === 'bear') {
    mirRect(g, 3, 2, 2, 2, p[1]);
    mir(g, 4, 3, p[4]);
  } else if (kind === 'bunny') {
    mirRect(g, 4, 0, 2, 5, p[1]);
    mirRect(g, 5, 1, 1, 3, p[4]);
  } else {
    mirRect(g, 2, 4, 2, 6, p[2]);
  }
  head(g, p[1]);
  if (kind === 'dog') mirRect(g, 2, 4, 2, 6, p[2]);
  mark(g, mk, p);
  eyes(g, eye);
  muzzle(g, p, kind);
}

function drawOwl(g: Grid, p: Pal, eye: number, mk: number): void {
  mir(g, 3, 3, p[2]);
  mir(g, 4, 3, p[2]);
  mir(g, 3, 2, p[2]);
  head(g, p[1], 4, 13, 2);
  mark(g, mk, p);
  // большие круглые глаза: белок и зрачок в разных местах
  mirRect(g, 3, 6, 4, 4, p[3]);
  const pupil: [number, number][] = [
    [5, 7],
    [4, 7],
    [5, 8],
    [4, 8],
    [6, 7],
  ];
  const [px, py] = pupil[eye] ?? [5, 7];
  mirRect(g, px, py, 2, 2, DARK);
  mir(g, px, py, WHITE);
  // клюв и грудка
  rect(g, 7, 10, 2, 2, p[4]);
  put(g, 7, 12, p[4]);
  rect(g, 5, 12, 6, 1, p[3]);
}

function drawRobot(g: Grid, p: Pal, eye: number, mk: number): void {
  rect(g, 7, 1, 2, 3, p[2]);
  rect(g, 7, 0, 2, 1, p[4]);
  rect(g, 3, 4, 10, 10, p[1]);
  rect(g, 3, 13, 10, 1, p[2]);
  mirRect(g, 1, 7, 2, 3, p[2]);
  // экран
  rect(g, 4, 6, 8, 4, DARK);
  switch (eye) {
    case 0:
      mirRect(g, 5, 7, 2, 2, p[4]);
      break;
    case 1:
      rect(g, 5, 7, 6, 2, p[4]);
      break;
    case 2:
      rect(g, 5, 8, 1, 1, p[4]);
      rect(g, 7, 7, 2, 2, p[4]);
      rect(g, 10, 8, 1, 1, p[4]);
      break;
    case 3:
      mir(g, 5, 7, p[4]);
      mir(g, 6, 8, p[4]);
      mir(g, 5, 8, p[4]);
      mir(g, 6, 7, DARK);
      break;
    default:
      rect(g, 5, 7, 2, 2, p[4]);
      put(g, 10, 8, p[4]);
  }
  // решётка рта
  for (let x = 5; x <= 10; x += 2) rect(g, x, 11, 1, 2, p[2]);
  if (mk === 1) mir(g, 4, 5, p[3]);
  if (mk === 2) rect(g, 3, 4, 10, 1, p[3]);
  if (mk === 3) mir(g, 3, 12, p[4]);
  if (mk === 4) rect(g, 7, 13, 2, 1, p[4]);
}

function drawMonster(g: Grid, p: Pal, eye: number, mk: number): void {
  // рога
  mir(g, 3, 3, p[4]);
  mir(g, 3, 2, p[4]);
  mir(g, 4, 3, p[4]);
  head(g, p[1], 4, 13, 2);
  rect(g, 3, 12, 10, 1, p[2]);
  mark(g, mk, p);
  const eyeAt = (x: number, y: number, w = 2): void => {
    rect(g, x, y, w, w, p[3]);
    rect(g, x + (w > 2 ? 1 : 0), y + (w > 2 ? 1 : 0), 1, 1, DARK);
    if (w > 2) put(g, x + 1, y + 1, DARK);
    else put(g, x, y, DARK);
  };
  if (eye === 0) eyeAt(6, 6, 4);
  else if (eye === 2) {
    eyeAt(4, 6);
    eyeAt(7, 5);
    eyeAt(10, 6);
  } else {
    eyeAt(4, 6, 3);
    eyeAt(9, 6, 3);
    if (eye === 3) {
      mir(g, 4, 5, DARK);
      mir(g, 5, 5, DARK);
    }
  }
  // зубы
  rect(g, 4, 10, 8, 2, DARK);
  for (let x = 4; x < 12; x += 2) put(g, x, 10, p[3]);
  if (eye === 4) for (let x = 5; x < 12; x += 2) put(g, x, 11, p[3]);
}

function drawAlien(g: Grid, p: Pal, eye: number, mk: number): void {
  // антенны
  mir(g, 4, 1, p[4]);
  mir(g, 4, 2, p[2]);
  mir(g, 4, 3, p[2]);
  rect(g, 4, 3, 8, 1, p[1]);
  for (let y = 3; y <= 12; y++) {
    const inset = y === 3 ? 3 : y >= 11 ? y - 8 : 2;
    rect(g, inset, y, SIZE - 2 * inset, 1, p[1]);
  }
  rect(g, 6, 13, 4, 1, p[1]);
  mark(g, mk, p);
  // большие тёмные глаза
  const e: [number, number, number, number][] = [
    [3, 6, 4, 3],
    [3, 7, 4, 3],
    [4, 6, 3, 4],
    [3, 6, 3, 3],
    [3, 7, 5, 2],
  ];
  const [x, y, w, h] = e[eye] ?? [3, 6, 4, 3];
  mirRect(g, x, y, w, h, DARK);
  mir(g, x + 1, y, p[3]);
  // рот
  rect(g, 7, 11, 2, 1, DARK);
}

function drawBlock(g: Grid, p: Pal, eye: number, mk: number): void {
  rect(g, 2, 3, 12, 11, p[1]);
  // немного «текстуры»
  mir(g, 3, 12, shade(p[1]));
  mir(g, 5, 5, shade(p[1]));
  // причёска
  if (mk === 4) {
    rect(g, 2, 3, 12, 2, p[2]);
  } else if (mk === 3) {
    rect(g, 2, 3, 12, 3, p[2]);
    rect(g, 2, 6, 2, 3, p[2]);
  } else if (mk === 2) {
    rect(g, 2, 3, 12, 2, p[2]);
    mirRect(g, 3, 1, 2, 2, p[2]);
    rect(g, 7, 1, 2, 2, p[2]);
  } else if (mk === 1) {
    rect(g, 2, 3, 12, 3, p[2]);
    rect(g, 2, 5, 5, 1, p[1]);
    rect(g, 7, 5, 7, 1, p[2]);
  } else {
    rect(g, 2, 3, 12, 2, p[2]);
    mirRect(g, 2, 5, 1, 3, p[2]);
  }
  // глаза: белок и цветной зрачок
  const inner = eye % 2 === 0;
  mirRect(g, 3, 7, 3, 2, p[3]);
  mirRect(g, inner ? 4 : 3, 7, 2, 2, p[4]);
  mirRect(g, inner ? 5 : 3, 8, 1, 1, DARK);
  if (eye === 3) rect(g, 3, 6, 10, 1, p[2]);
  // рот
  const mouth = eye === 1 ? [6, 11, 4, 1] : eye === 4 ? [5, 11, 6, 1] : [6, 11, 4, 1];
  rect(g, mouth[0]!, mouth[1]!, mouth[2]!, mouth[3]!, shade(p[1], 0.55));
  if (eye === 4) rect(g, 6, 12, 4, 1, shade(p[1], 0.55));
}

function shade(hex: string, k = 0.82): string {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) =>
    Math.round(v * k)
      .toString(16)
      .padStart(2, '0'),
  );
  return `#${c.join('')}`;
}

function toSvg(g: Grid, bg: string): string {
  let out = `<rect width="${SIZE}" height="${SIZE}" fill="${bg}"/>`;
  for (let y = 0; y < SIZE; y++) {
    let x = 0;
    while (x < SIZE) {
      const c = g.get(y * SIZE + x);
      if (!c) {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < SIZE && g.get(y * SIZE + x + w) === c) w++;
      out += `<rect x="${x}" y="${y}" width="${w}" height="1" fill="${c}"/>`;
      x += w;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" shape-rendering="crispEdges">${out}</svg>`;
}

/** SVG готового аватара. Номер 0…49 внутри категории. */
export function avatarSvg(cat: string, n: number): string {
  const pals = PALETTES[cat];
  if (!pals) return '';
  const idx = ((n % AVATARS_PER_CATEGORY) + AVATARS_PER_CATEGORY) % AVATARS_PER_CATEGORY;
  const p = pals[idx % 10]!;
  const variant = Math.floor(idx / 10);
  const mk = (variant + (idx % 10)) % 5;
  const g: Grid = new Map();
  switch (cat) {
    case 'cat':
    case 'dog':
    case 'fox':
    case 'bear':
    case 'bunny':
      drawAnimal(g, cat, p, variant, mk);
      break;
    case 'owl':
      drawOwl(g, p, variant, mk);
      break;
    case 'robot':
      drawRobot(g, p, variant, mk);
      break;
    case 'monster':
      drawMonster(g, p, variant, mk);
      break;
    case 'alien':
      drawAlien(g, p, variant, mk);
      break;
    default:
      drawBlock(g, p, variant, mk);
  }
  return toSvg(g, p[0]);
}

// ---------- идентификаторы ----------

export function avatarId(cat: string, n: number): string {
  return `pk:${cat}:${n}`;
}

export function parseAvatarId(value: string): { cat: string; n: number } | null {
  const m = /^pk:([a-z]+):(\d{1,2})$/.exec(value);
  if (!m) return null;
  const cat = m[1]!;
  const n = Number(m[2]);
  if (!PALETTES[cat] || n >= AVATARS_PER_CATEGORY) return null;
  return { cat, n };
}

const CUSTOM_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

/** Пустая строка = «по умолчанию». Те же ограничения стоят в правилах Firestore. */
export function isValidAvatar(value: string): boolean {
  if (value === '') return true;
  if (parseAvatarId(value)) return true;
  return value.length <= MAX_CUSTOM_AVATAR && CUSTOM_RE.test(value);
}

export function cleanAbout(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_ABOUT);
}

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Legacy preset ID; retained for saved pixel-art selections and backward compatibility. */
export function defaultAvatar(seed: string): string {
  const h = hashStr(seed || '?');
  const cat = AVATAR_CATEGORIES[h % AVATAR_CATEGORIES.length]!.id;
  return avatarId(cat, (h >>> 8) % AVATARS_PER_CATEGORY);
}

/** Old IDs retain their selection in the curated gallery without a profile write. */
export function presetAvatarMatches(value: string, cat: string, n: number): boolean {
  const saved = parseAvatarId(value);
  return !!saved && saved.cat === cat && saved.n % PRESET_ART_COUNT === n;
}

const srcCache = new Map<string, string>();

/** Адрес картинки для <img>: готовый аватар превращается в data-URL (CSP его разрешает). */
export function avatarSrc(value: string): string {
  const pk = parseAvatarId(value);
  if (!pk) return isValidAvatar(value) && value ? value : '';
  const hit = srcCache.get(value);
  if (hit) return hit;
  const src = presetAvatarArt(pk.cat, pk.n);
  srcCache.set(value, src);
  return src;
}

/** Never overwrite a selected or uploaded picture; artwork is a display-only default. */
export function avatarViewSrc(value: string, seed: string): string {
  return avatarSrc(value) || defaultUserAvatarSrc(seed);
}

/** Значок группы должен совпадать во всех списках и на экране самой группы. */
export function groupIconSrc(id: string, icon?: string): string {
  return icon || defaultGroupAvatarSrc(id);
}

const NAME_COLORS = [
  '#e8a33d',
  '#6fd08c',
  '#5aa9ff',
  '#c58cff',
  '#ff8f8f',
  '#4fd1c5',
  '#f2b441',
  '#ff8fd0',
];

/** Цвет ника в чате: один и тот же у человека везде. */
export function nameColor(uid: string): string {
  return NAME_COLORS[hashStr(uid) % NAME_COLORS.length]!;
}
