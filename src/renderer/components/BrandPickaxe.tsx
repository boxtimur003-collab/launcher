import type { CSSProperties } from 'react';
import { pickaxeMaterial, type PickaxeMaterial } from '../../shared/pickaxeMaterial';
import wood from '../assets/pickaxes/wood.webp';
import stone from '../assets/pickaxes/stone.webp';
import iron from '../assets/pickaxes/iron.webp';
import gold from '../assets/pickaxes/gold.webp';
import diamond from '../assets/pickaxes/diamond.webp';
import netherite from '../assets/pickaxes/netherite.webp';
import './brand-pickaxe.css';

const artwork: Record<PickaxeMaterial, string> = { wood, stone, iron, gold, diamond, netherite };
const labels: Record<PickaxeMaterial, string> = {
  wood: 'Деревянная кирка', stone: 'Каменная кирка', iron: 'Железная кирка', gold: 'Золотая кирка',
  diamond: 'Алмазная кирка', netherite: 'Незеритовая кирка',
};
export function BrandPickaxe({ style }: { style: unknown }): JSX.Element {
  const material = pickaxeMaterial(style);
  const src = artwork[material];
  return <span className="brand-pickaxe" title={labels[material]} data-material={material}
    style={{ '--pickaxe-image': `url("${src}")` } as CSSProperties} aria-hidden="true">
    <img src={src} alt="" width={30} height={30} draggable={false}/>
    <span className="brand-pickaxe-glint" />
  </span>;
}
