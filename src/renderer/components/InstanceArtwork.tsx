import { useState } from 'react';
import { loaderIcon } from '../assets';
import { iconArtworkImage, buildCover } from '../buildArtwork';
import { readIconArtwork } from '../../shared/buildArtwork';
import type { Instance } from '../../shared/types';
type Appearance = Pick<Instance, 'icon' | 'loader' | 'artwork' | 'iconArtwork'>;
export function InstanceIcon({ instance, size }: { instance: Appearance; size: number }): JSX.Element {
  const [failed, setFailed] = useState<string | null>(null);
  const preset = iconArtworkImage(readIconArtwork(instance.iconArtwork, instance.artwork));
  const preferred = preset ?? instance.icon;
  const custom = Boolean(preferred && failed !== preferred);
  const src = custom && preferred ? preferred : loaderIcon[instance.loader];
  return <img className={`instance-art-icon${custom ? ' custom' : ''}${preset && custom ? ' preset' : ''}`} src={src}
    alt="" width={size} height={size} draggable={false} decoding="async"
    onError={() => { if (preferred && custom) setFailed(preferred); }}/>;
}
export function InstanceArtwork({ instance }: { instance: Appearance }): JSX.Element {
  const cover = buildCover(instance);
  return <span className={`build-artwork${cover ? '' : ' no-cover'}`} aria-hidden="true">
    {cover && <img className="build-cover" src={cover} alt="" draggable={false} decoding="async" loading="lazy" />}
    <span className="build-icon"><InstanceIcon instance={instance} size={36}/></span>
  </span>;
}
