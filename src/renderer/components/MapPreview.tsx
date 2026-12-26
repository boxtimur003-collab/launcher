import { useState } from 'react';
import { Download, ExternalLink, FolderOpen, Globe2, Loader2, Image, Package, AlertTriangle, Upload } from 'lucide-react';
import { safeMapImage, mapInstallStatus, mapPackPage,mapReleaseLabel, type MapInstallStatus,type MapPackCandidate } from '../../shared/worldCatalog';
import { LOADER_LABEL, type Loader } from '../../shared/types';
import { Modal, formatBytes } from './ui';

/** One local path, placed ahead of the catalog rather than after all results. */
export function LocalWorldImport({busy,importing,running,onImport,onOpenFolder}:{
 busy:boolean;importing:boolean;running:boolean;onImport:()=>void;onOpenFolder:()=>void;
}):JSX.Element{
 return <section className="map-local-import" aria-labelledby="map-local-title">
  <h3 id="map-local-title">Импорт из ZIP</h3>
  <div className="map-local-actions">
   <button type="button" className="btn primary" disabled={busy||importing||running} onClick={onImport}>
    {importing?<Loader2 className="spin" size={16}/>:<Upload size={16}/>}{importing?'Импортирую…':'Импортировать мир (.zip)'}
   </button>
   <button type="button" className="btn" onClick={onOpenFolder}><FolderOpen size={16}/> Папка миров</button>
  </div>
  <p className="muted small">Выберите отдельный ZIP мира Java Edition. После проверки потребуется подтверждение с названием, версией и сводкой по файлам регионов; существующие миры не заменяются. Используйте карты от проверенных авторов: датапаки могут содержать игровые команды. Уточните совместимость с вашей версией Minecraft.</p>
  {running&&<p className="muted small" role="status">Закройте игру перед импортом.</p>}
 </section>;
}
/** Metadata-only status for the displayed result set, not a count of
 * validated/installable archives. Keep the local ZIP route distinct. */
export function MapCatalogSummary({maps,total,target,searching}:{maps:readonly MapPackCandidate[];total:number;target:{mcVersion:string;loader:Loader;loaderVersion:string|null};searching:boolean}):JSX.Element{
 const statuses=maps.map(map=>mapInstallStatus(map,target));
 const checkCount=statuses.filter(status=>status==='check-required').length;
 const fullPackCount=statuses.filter(status=>status==='full-pack').length;
 return <div aria-live="polite">
  <p className="muted small">Показано {maps.length} из {total} выпусков · Для проверки архива: {checkCount} · Требуют полной сборки: {fullPackCount} · нажмите карточку для просмотра</p>
  {!searching&&(maps.length===0?<p className="muted">Подтверждённых заявленных карт не найдено. Попробуйте другой запрос, версию или локальный ZIP.</p>:checkCount===0?<p className="muted small">В показанном списке нет выпусков для отдельной проверки архива в выбранной сборке. Если автор предлагает отдельный ZIP мира, импортируйте его с помощью кнопки выше.</p>:<p className="muted small">Число выпусков для проверки учитывает только метаданные и версию сборки. Содержимое архивов ещё не проверено. {fullPackCount>0?'Для полной сборки доступен выпуск автора.':''}</p>)}
 </div>;
}
export function MapPreviewActions({status,authorPage,busy,installing,onOpenAuthor,onInstall}:{
 status:MapInstallStatus;authorPage:string;busy:boolean;installing:boolean;onOpenAuthor:(url:string)=>void;onInstall:()=>void;
}):JSX.Element{
 return <div className="map-preview-footer">
  <button type="button" className="btn" disabled={!authorPage} onClick={()=>{if(authorPage)onOpenAuthor(authorPage);}}><ExternalLink size={16}/> {status==='full-pack'?'Открыть выпуск автора':'На Modrinth'}</button>
  {status!=='full-pack'&&<button type="button" className="btn primary" disabled={status!=='check-required'||busy||installing} onClick={onInstall}>{installing?<Loader2 size={16} className="spin"/>:<Download size={16}/>} {installing?'Проверяем карту…':'Скачать и проверить'}</button>}
 </div>;
}
export function MapPreviewNote({map,status,blockedReason}:{
 map:MapPackCandidate;status:MapInstallStatus;blockedReason:string|null;
}):JSX.Element{
 const installable=status==='check-required';
 return <div className="map-preview-note" data-map-status={status}><strong>{status==='full-pack'?<Package size={18}/>:<AlertTriangle size={18}/>} {status==='full-pack'?'Отдельный импорт недоступен':installable?'Версия совпадает · нужна проверка архива':status==='loader-version-required'?'Нужна точная версия загрузчика':'Другая версия или загрузчик'}</strong>
  <p>{status==='full-pack'?'Карта распространяется в составе полной сборки. Откройте точный выпуск автора. Если автор публикует отдельный ZIP мира, скачайте его с его страницы и воспользуйтесь кнопкой «Импортировать мир (.zip)» в каталоге.':installable?'Сначала скачивается точный официальный архив и проверяются версия, контрольные суммы и обязательные зависимости. Затем нужно отдельно подтвердить добавление одного мира. Дополнительные моды не скачиваются; существующие миры останутся неизменными.':status==='loader-version-required'?'Укажите точную версию загрузчика в настройках выбранного инстанса.':'Выберите сборку с указанными Minecraft и загрузчиком. Установка в несовместимую версию недоступна.'}</p>
  <small>{map.archiveListed?'В перечне архива найден level.dat. Это не полная проверка содержимого.':map.evidence==='author-map'?'Карта заявлена автором. Содержимое архива ещё не проверено.':'Версия с меткой Better Worlds. Наличие совместимого мира нужно подтвердить при импорте.'}</small>
  {installable&&blockedReason&&<p role="status" className="muted small">{blockedReason}</p>}
 </div>;
}
export function MapArtwork({map}:{map:MapPackCandidate}):JSX.Element{
 const src=safeMapImage(map.iconUrl,map.projectId);
 const [failedSrc,setFailedSrc]=useState<string|null>(null);
 return <span className="map-project-icon">{src&&src!==failedSrc?<img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailedSrc(src)}/>:<Globe2 size={26} aria-hidden="true"/>}</span>;
}
export function MapPreview({map,target,busy,installing,blockedReason,onClose,onInstall,onOpenAuthor}:{map:MapPackCandidate;target:{id:string;name:string;mcVersion:string;loader:Loader;loaderVersion:string|null};busy:boolean;installing:boolean;blockedReason:string|null;onClose:()=>void;onInstall:()=>void;onOpenAuthor:(url:string)=>void}):JSX.Element{
 const images=[...new Set((map.gallery??[]).slice(0,4).flatMap(u=>safeMapImage(u,map.projectId)??[]))];
 const [failed,setFailed]=useState<Set<string>>(new Set());
 const [active,setActive]=useState(0);
 // If the first screenshot is unavailable, show another surviving author image.
 const activeIndex=images[active]&&!failed.has(images[active])?active:images.findIndex(url=>!failed.has(url));
 const src=images[activeIndex];
 const status=mapInstallStatus(map,target);
 const authorPage=mapPackPage(map.projectId,map.versionId);
 return <Modal title={map.title} onClose={onClose} wide footer={<MapPreviewActions status={status} authorPage={authorPage}
  busy={busy} installing={installing} onOpenAuthor={onOpenAuthor} onInstall={onInstall}/>}>
  <div className="map-preview">
   <div className="map-preview-heading"><MapArtwork map={map}/><div><h3>{map.title}</h3><span className="muted small">Minecraft {map.mcVersion} · {LOADER_LABEL[map.loader]} · {formatBytes(map.size)}</span><small className="muted map-release-label">Выпуск {mapReleaseLabel(map)}</small></div></div>
   {src?<figure className="map-preview-figure"><img className="map-preview-hero" src={src} alt={'Скриншот карты '+(activeIndex+1)} decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(prev=>new Set(prev).add(src))}/><figcaption>Скриншот автора · {activeIndex+1} из {images.length}</figcaption></figure>:<div className="map-preview-empty"><Image size={26}/><span>Нет доступного скриншота автора</span></div>}
   {src&&images.filter(url=>!failed.has(url)).length>1&&<div className="map-preview-thumbs" aria-label="Скриншоты автора">{images.map((url,i)=><button className={'map-thumb'+(activeIndex===i?' active':'')} key={url} aria-label={'Скриншот '+(i+1)+(failed.has(url)?' недоступен':'')} aria-pressed={i===activeIndex} disabled={failed.has(url)} onClick={()=>setActive(i)}>{!failed.has(url)?<img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(prev=>new Set(prev).add(url))}/>:<Image size={20}/>}</button>)}</div>}
   <p>{map.description}</p>
   <div className="map-target"><span className="muted small">Выбранная сборка</span><strong>{target.name}</strong><span>Minecraft {target.mcVersion} · {LOADER_LABEL[target.loader]}{target.loaderVersion?' '+target.loaderVersion:''}</span>{target.id!==target.name&&<small className="muted">Папка сборки: {target.id}</small>}</div>
   <MapPreviewNote map={map} status={status} blockedReason={blockedReason}/>
  </div>
 </Modal>;
}
