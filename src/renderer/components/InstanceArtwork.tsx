import { useState } from 'react';
import { loaderIcon } from '../assets';
import { artworkImage, buildCover } from '../buildArtwork';
import type { Instance } from '../../shared/types';
type Appearance = Pick<Instance, 'icon' | 'loader' | 'artwork'>;
export function InstanceIcon({ instance, size }: { instance: Appearance; size: number }): JSX.Element {
  const [failed, setFailed] = useState<string | null>(null);
  const preset = artworkImage(instance.artwork);
  const preferred = preset ?? instance.icon;
  const custom = Boolean(preferred && failed !== preferred);
  const src = custom && preferred ? preferred : loaderIcon[instance.loader];
  return <img className={`instance-art-icon${custom ? ' custom' : ''}${preset && custom ? ' preset' : ''}`} src={src}
    alt="" width={size} height={size} draggable={false} decoding="async"
    onError={() => { if (preferred && custom) setFailed(preferred); }}/>;
}
export function InstanceArtwork({ instance }: { instance: Appearance }): JSX.Element {
  return <span className="build-artwork" aria-hidden="true">
    <img className="build-cover" src={buildCover(instance)} alt="" draggable={false} decoding="async" loading="lazy" />
    <span className="build-icon"><InstanceIcon instance={instance} size={36}/></span>
  </span>;
}
