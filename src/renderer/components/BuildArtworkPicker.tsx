import { Check, ImageOff, Boxes } from 'lucide-react';
import { BUILD_ARTWORK, BUILD_ICONS, type BuildArtworkId, type BuildIconId } from '../../shared/buildArtwork';
import { artworkImages, iconImages } from '../buildArtwork';
type Common = { disabled?: boolean };
type Props = Common & ({mode?: 'cover'; value: BuildArtworkId | null; onChange(id: BuildArtworkId | null): void} |
  {mode: 'icon'; value: BuildIconId | null; onChange(id: BuildIconId | null): void});
type Tile<T> = {id:T|null; label:string; src:string|null};
function Grid<T extends string>({tiles,value,onChange,disabled,icon,label}: {
  tiles: Tile<T>[]; value:T|null; onChange(id:T|null):void; disabled?:boolean; icon:boolean; label:string;
}): JSX.Element {
  return <div className={`build-art-grid ${icon ? 'icon-choices' : ''}`} role="radiogroup" aria-label={label}>
    {tiles.map(p=><button key={p.id??'default'} type="button" role="radio" aria-checked={value===p.id}
      className={`build-art-choice${value===p.id?' selected':''}`} onClick={()=>onChange(p.id)} disabled={disabled}>
      <span className="build-art-thumb">{p.src ? <img src={p.src} alt="" draggable={false} decoding="async" loading="lazy"/> : icon ? <Boxes size={22} aria-hidden="true"/> : <ImageOff size={22} aria-hidden="true"/>}
        {value===p.id&&<i aria-hidden="true"><Check size={14} strokeWidth={3}/></i>}</span><span>{p.label}</span>
    </button>)}
  </div>;
}
export function BuildArtworkPicker(props: Props): JSX.Element {
  if (props.mode === 'icon') {
    const icons: Tile<BuildIconId>[] = [{id:null,label:'Обычный / свой',src:null}, ...BUILD_ICONS.map(p=>({...p,src:iconImages[p.id]}))];
    const legacy = BUILD_ARTWORK.map(p=>({...p,src:iconImages[p.id]}));
    return <><Grid {...props} icon label="Новые значки сборки" tiles={icons}/>
      <details open={BUILD_ARTWORK.some(p=>p.id === props.value) || undefined}><summary>Прежние значки</summary>
        <Grid {...props} icon label="Прежние значки сборки" tiles={legacy}/></details></>;
  }
  const covers: Tile<BuildArtworkId>[] = [{id:null,label:'Без обложки',src:null}, ...BUILD_ARTWORK.map(p=>({...p,src:artworkImages[p.id]}))];
  return <Grid {...props} icon={false} label="Обложка сборки" tiles={covers}/>;
}
