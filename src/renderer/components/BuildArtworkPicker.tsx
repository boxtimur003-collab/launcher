import { Check } from 'lucide-react';
import { BUILD_ARTWORK, type BuildArtworkId } from '../../shared/buildArtwork';
import { artworkImages } from '../buildArtwork';
import { assets } from '../assets';
export function BuildArtworkPicker({ value, onChange, disabled }: {
  value: BuildArtworkId | null; onChange(id: BuildArtworkId | null): void; disabled?: boolean;
}): JSX.Element {
  const tiles = [{ id:null, label:'Обычная обложка',src:assets.buildLandscape }, ...BUILD_ARTWORK.map(p=>({...p,src:artworkImages[p.id]}))];
  return <div className="build-art-grid" role="radiogroup" aria-label="Готовые рисунки">
    {tiles.map(p=><button key={p.id??'default'} type="button" role="radio" aria-checked={value===p.id}
      className={`build-art-choice${value===p.id?' selected':''}`} onClick={()=>onChange(p.id)} disabled={disabled}>
      <span className="build-art-thumb"><img src={p.src} alt="" draggable={false} decoding="async" loading="lazy"/>
        {value===p.id&&<i aria-hidden="true"><Check size={14} strokeWidth={3}/></i>}</span><span>{p.label}</span>
    </button>)}
  </div>;
}
