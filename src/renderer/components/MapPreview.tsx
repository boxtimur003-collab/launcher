import { useState } from 'react';
import { Download, ExternalLink, Globe2, Loader2, Image } from 'lucide-react';
import { safeMapImage, mapPackPage, type MapPackCandidate } from '../../shared/worldCatalog';
import { LOADER_LABEL } from '../../shared/types';
import { Modal, formatBytes } from './ui';

export function MapArtwork({map}:{map:MapPackCandidate}):JSX.Element{
 const src=safeMapImage(map.iconUrl,map.projectId);
 const [failed,setFailed]=useState(false);
 return <span className="map-project-icon">{src&&!failed?<img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<Globe2 size={26} aria-hidden="true"/>}</span>;
}
export function MapPreview({map,compatible,busy,installing,onClose,onInstall,onOpenAuthor}:{map:MapPackCandidate;compatible:boolean;busy:boolean;installing:boolean;onClose:()=>void;onInstall:()=>void;onOpenAuthor:(url:string)=>void}):JSX.Element{
 const images=(map.gallery??[]).slice(0,4).flatMap(u=>safeMapImage(u,map.projectId)??[]);
 const [failed,setFailed]=useState<Set<string>>(new Set());
 const [active,setActive]=useState(0);
 const src=images[active];
 return <Modal title={map.title} onClose={onClose} wide footer={<div className="map-preview-footer">
  <button className="btn" onClick={()=>onOpenAuthor(mapPackPage(map.projectId,map.versionId))}><ExternalLink size={16}/> На Modrinth</button>
  {!map.fullPackOnly&&<button className="btn primary" disabled={!compatible||busy} onClick={onInstall}>{installing?<Loader2 size={16} className="spin"/>:<Download size={16}/>} Проверить и установить</button>}
 </div>}>
  <div className="map-preview">
   <div className="map-preview-heading"><MapArtwork map={map}/><div><h3>{map.title}</h3><span className="muted small">Minecraft {map.mcVersion} · {LOADER_LABEL[map.loader]} · {formatBytes(map.size)}</span></div></div>
   {src&&!failed.has(src)?<img className="map-preview-hero" src={src} alt={'Скриншот карты '+(active+1)} decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(prev=>new Set(prev).add(src))}/>:<div className="map-preview-empty"><Image size={26}/><span>Нет доступного скриншота автора</span></div>}
   {images.length>1&&<div className="map-preview-thumbs" aria-label="Скриншоты автора">{images.map((url,i)=><button className={'map-thumb'+(active===i?' active':'')} key={url} aria-label={'Скриншот '+(i+1)} aria-pressed={i===active} onClick={()=>setActive(i)}>{!failed.has(url)?<img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(prev=>new Set(prev).add(url))}/>:<Image size={20}/>}</button>)}</div>}
   <p>{map.description}</p>
   <div className="map-preview-note"><strong>{map.fullPackOnly?'Нужна полная сборка':compatible?'Подходит к выбранной сборке':'Другая версия или загрузчик'}</strong>
    <p>{map.fullPackOnly?'Карта упакована вместе с другими файлами или мирами. Отдельный импорт небезопасен; откройте точный выпуск автора и установите полный модпак в отдельную сборку.':compatible?'Перед импортом проверим архив, версию, контрольные суммы и зависимости. Существующие миры останутся неизменными.':'Выберите сборку с указанными Minecraft и загрузчиком. Установка в несовместимую версию недоступна.'}</p>
    <small>{map.archiveListed?'В перечне архива найден level.dat. Полная проверка выполняется при импорте.':map.evidence==='author-map'?'Карта заявлена автором. Содержимое архива ещё не проверено.':'Версия с меткой Better Worlds. Наличие мира нужно подтвердить при импорте.'}</small>
   </div>
  </div>
 </Modal>;
}
