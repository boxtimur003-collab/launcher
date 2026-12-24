import { Check, ImageOff, Boxes } from 'lucide-react';
import { BUILD_ARTWORK, type BuildArtworkId } from '../../shared/buildArtwork';
import { artworkImages } from '../buildArtwork';
export function BuildArtworkPicker({ value, onChange, disabled, mode = 'cover' }: {
  value: BuildArtworkId | null; onChange(id: BuildArtworkId | null): void; disabled?: boolean; mode?: 'cover' | 'icon';
}): JSX.Element {
  const tiles = [{ id:null, label:mode === 'cover' ? 'Без обложки' : 'Обычный значок',src:null }, ...BUILD_ARTWORK.map(p=>({...p,src:artworkImages[p.id]}))];
  return <div className={`build-art-grid ${mode === 'icon' ? 'icon-choices' : ''}`} role="radiogroup" aria-label={mode === 'cover' ? 'Обложка сборки' : 'Значок сборки'}>
    {tiles.map(p=><button key={p.id??'default'} type="button" role="radio" aria-checked={value===p.id}
      className={`build-art-choice${value===p.id?' selected':''}`} onClick={()=>onChange(p.id)} disabled={disabled}>
      <span className="build-art-thumb">{p.src ? <img src={p.src} alt="" draggable={false} decoding="async" loading="lazy"/> : mode === 'cover' ? <ImageOff size={22} aria-hidden="true"/> : <Boxes size={22} aria-hidden="true"/>}
        {value===p.id&&<i aria-hidden="true"><Check size={14} strokeWidth={3}/></i>}</span><span>{p.label}</span>
    </button>)}
  </div>;
}
