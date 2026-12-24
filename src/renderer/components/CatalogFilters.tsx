import { useEffect,useRef,useState } from 'react';
import { SettingSwitch } from './SettingSwitch';
import { SlidersHorizontal,ChevronDown,X } from 'lucide-react';
import { catalogCategoryGroups,CATALOG_SORTS,type CatalogCategory,type CatalogSearchOptions,type CatalogSort } from '../../shared/catalogFilters';
import { categoryLabel,groupLabel } from '../../shared/catalogLabels';
import type { ContentKind } from '../../shared/types';
import '../styles/catalog-filters.css';
const SORT_LABEL:Record<CatalogSort,string>={relevance:'По релевантности',downloads:'По загрузкам',follows:'По подпискам',newest:'Сначала новые',updated:'Недавно обновлены'};
export function CatalogFilters({kind,categories,options,hideInstalled,setHideInstalled,apply,disabled}:{
 kind:ContentKind;categories:CatalogCategory[];options:CatalogSearchOptions;hideInstalled:boolean;setHideInstalled:(value:boolean)=>void;apply:(value:CatalogSearchOptions)=>void;disabled:boolean;
}):JSX.Element{
 const groups=catalogCategoryGroups(kind,categories),details=useRef<HTMLDetailsElement>(null);
 const [draft,setDraft]=useState(options.categories);
 useEffect(()=>setDraft(options.categories),[options.categories]);
 const selected=options.categories;
 const toggle=(name:string)=>setDraft(prev=>prev.includes(name)?prev.filter(x=>x!==name):[...prev,name]);
 const commit=(next:string[])=>{apply({...options,categories:next});if(details.current)details.current.open=false;};
 return <div className="catalog-filters">
  <details ref={details} className="catalog-category-menu">
    <summary className="btn" aria-label="Выбрать категории"><SlidersHorizontal size={15}/><span>Категории{selected.length? ` · ${selected.length}`:''}</span><ChevronDown size={14}/></summary>
    <div className="catalog-category-panel">
      <small className="muted">В одной группе — любая из выбранных; между группами — все условия.</small>
      <div className="catalog-category-scroll">
       {[...groups].map(([group,items])=><fieldset key={group}><legend>{groupLabel(group)}</legend><div className="catalog-category-grid">
        {items.map(item=><label className="catalog-category-option choice-check" key={item.name}><input type="checkbox" checked={draft.includes(item.name)} disabled={disabled||draft.length>=30&&!draft.includes(item.name)} onChange={()=>toggle(item.name)}/><span>{categoryLabel(item.name)}</span></label>)}
       </div></fieldset>)}
      </div>
      <div className="catalog-category-foot"><button className="btn" disabled={disabled} onClick={()=>{setDraft([]);commit([]);}}>Сбросить</button><button className="btn primary" disabled={disabled} onClick={()=>commit(draft)}>Применить</button></div>
    </div>
  </details>
  <label className="catalog-sort"><span className="muted">Сортировка</span><select aria-label="Сортировка результатов Modrinth" value={options.sort} disabled={disabled} onChange={e=>apply({...options,sort:e.target.value as CatalogSort})}>
   {CATALOG_SORTS.map(sort=><option key={sort} value={sort}>{SORT_LABEL[sort]}</option>)}
  </select></label>
  {kind!=='modpack'&&<div className="catalog-hide-installed"><SettingSwitch label="Скрыть установленные" checked={hideInstalled} onChange={setHideInstalled}/></div>}
  {selected.length>0&&<div className="catalog-active-categories">{selected.map(category=><button className="catalog-category-chip" disabled={disabled} key={category} aria-label={`Убрать категорию ${categoryLabel(category)}`} onClick={()=>commit(selected.filter(c=>c!==category))}>{categoryLabel(category)}<X size={12}/></button>)}</div>}
 </div>;
}
