import type { StyleName } from './types';

/** Что рисуем поверх интерфейса: частицы для настроения темы. */
export type StyleFxKind = 'matrix' | 'snow' | 'leaves' | 'petals' | 'bubbles' | null;

export interface StyleInfo {
  id: StyleName;
  label: string;
  /** Градиент для плитки выбора в настройках. */
  swatch: string;
  fx: StyleFxKind;
  /** Original CSS-only static compositions need no raster assets or network. */
  sceneKind?: 'gradient';
}

export const STYLES: StyleInfo[] = [
  { id: 'classic', label: 'Классика', swatch: 'linear-gradient(135deg,#1c1c22,#e8a33d)', fx: null },
  {
    id: 'neon',
    label: 'Неоновый',
    swatch: 'linear-gradient(135deg,#1b1040,#7c4dff 60%,#29b6ff)',
    fx: null,
  },
  {
    id: 'glass',
    label: 'Стеклянный',
    swatch: 'linear-gradient(135deg,#8f7aa8,#3d4a6b 60%,#c9a6d8)',
    fx: null,
  },
  {
    id: 'macos',
    label: 'macOS',
    swatch: 'linear-gradient(135deg,#101d39,#345a9e 45%,#55c8bb 75%,#6571b2)',
    fx: null,
    sceneKind: 'gradient',
  },
  {
    id: 'cyber',
    label: 'Киберпанк',
    swatch: 'linear-gradient(135deg,#1a0824,#ff2e88 55%,#19e6ff)',
    fx: null,
  },
  {
    id: 'autumn',
    label: 'Осенний',
    swatch: 'linear-gradient(135deg,#2a170a,#e8762b 60%,#ffb84d)',
    fx: 'leaves',
  },
  {
    id: 'matrix',
    label: 'Матрица',
    swatch: 'linear-gradient(135deg,#031007,#0b8f3a 60%,#43ff7a)',
    fx: 'matrix',
  },
  {
    id: 'winter',
    label: 'Зимний',
    swatch: 'linear-gradient(135deg,#0d1b36,#4a79c8 60%,#cfe6ff)',
    fx: 'snow',
  },
  {
    id: 'anime',
    label: 'Аниме',
    swatch: 'linear-gradient(135deg,#2a1840,#b07be0 60%,#ffc2e6)',
    fx: 'petals',
  },
  {
    id: 'minimal',
    label: 'Минимализм',
    swatch: 'linear-gradient(135deg,#0e0e0e,#2a2a2a 60%,#ff9a2e)',
    fx: null,
  },
  {
    id: 'bubbles',
    label: 'Пузыри',
    swatch: 'linear-gradient(135deg,#10263a,#4c87a9 55%,#c9b3ff)',
    fx: null,
  },
  {
    id: 'gradient',
    label: 'Градиентный',
    swatch: 'linear-gradient(135deg,#3a2a6b,#d7647f 60%,#ffb36b)',
    fx: null,
  },
];

export function isStyleName(v: unknown): v is StyleName {
  return typeof v === 'string' && STYLES.some((s) => s.id === v);
}

export const styleFx = (id: StyleName): StyleFxKind => STYLES.find((s) => s.id === id)?.fx ?? null;
