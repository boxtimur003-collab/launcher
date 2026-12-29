import { isStyleName } from './styles';
import type { StyleName } from './types';

export type PickaxeMaterial = 'wood' | 'stone' | 'iron' | 'gold' | 'diamond' | 'netherite';
/** Authentic Minecraft Java materials only. No theme name is used as an asset path. */
const MATERIALS: Record<StyleName, PickaxeMaterial> = {
  classic: 'gold', autumn: 'wood', minimal: 'stone', glass: 'iron', macos: 'iron', winter: 'iron',
  neon: 'diamond', matrix: 'diamond', bubbles: 'diamond', cyber: 'netherite',
  anime: 'netherite', gradient: 'gold',
};
export const pickaxeMaterial = (style: unknown): PickaxeMaterial => isStyleName(style) ? MATERIALS[style] : 'gold';
