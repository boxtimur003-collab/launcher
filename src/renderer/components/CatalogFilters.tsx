import { useEffect,useId,useLayoutEffect,useRef,useState } from 'react';
import { createPortal } from 'react-dom';
import { SettingSwitch } from './SettingSwitch';
import { ThemedSelect } from './ThemedSelect';
import { SlidersHorizontal,ChevronDown,X } from 'lucide-react';
import { catalogCategoryGroups,reconcileCatalogSelection,CATALOG_SORTS,type CatalogCategory,type CatalogSearchOptions,type CatalogSort } from '../../shared/catalogFilters';
import { categoryLabel,groupLabel } from '../../shared/catalogLabels';
import type { ContentKind } from '../../shared/types';
import '../styles/catalog-filters.css';
const SORT_LABEL:Record<CatalogSort,string>={relevance:'По релевантности',downloads:'По загрузкам',follows:'По подпискам',newest:'Сначала новые',updated:'Недавно обновлены'};
export function CatalogFilters({kind,categories,options,hideInstalled,setHideInstalled,apply,disabled}:{
 kind:ContentKind;categories:CatalogCategory[];options:CatalogSearchOptions;hideInstalled:boolean;setHideInstalled:(value:boolean)=>void;apply:(value:CatalogSearchOptions)=>void;disabled:boolean;
}):JSX.Element{
 const groups=catalogCategoryGroups(kind,categories),trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null),id=useId();
 const [draft,setDraft]=useState(options.categories),[open,setOpen]=useState(false);
 const selected=reconcileCatalogSelection(kind,categories,options.categories);
 const activeDraft=reconcileCatalogSelection(kind,categories,draft);
 const dismiss=(focus=false)=>{setOpen(false);if(focus)trigger.current?.focus({preventScroll:true});};
 const show=()=>{if(!disabled){setDraft(selected);setOpen(true);}};
 const toggle=(name:string)=>setDraft(prev=>{
  const current=reconcileCatalogSelection(kind,categories,prev);
  return current.includes(name)?current.filter(x=>x!==name):reconcileCatalogSelection(kind,categories,[...current,name]);
 });
 const commit=(next:string[])=>{apply({...options,categories:reconcileCatalogSelection(kind,categories,next)});if(open)dismiss(true);};
 useEffect(()=>{if(disabled)setOpen(false);},[disabled]);
 // A late provider metadata reply can remove an option while this menu is open.
 // Never keep invisible selections in the draft or send them on Apply.
 useEffect(()=>setDraft(prev=>{
  const next=reconcileCatalogSelection(kind,categories,open?prev:options.categories);
  return next.length===prev.length&&next.every((value,index)=>value===prev[index])?prev:next;
 }),[options.categories,categories,kind,open]);
 useLayoutEffect(()=>{
  if(!open||!trigger.current||!panel.current)return;
  const anchor=trigger.current,menu=panel.current;
  const position=()=>{
   const r=anchor.getBoundingClientRect(),v=window.visualViewport;
   const x=v?.offsetLeft??0,y=v?.offsetTop??0,w=v?.width??window.innerWidth,h=v?.height??window.innerHeight;
   const main=anchor.closest('main')?.getBoundingClientRect();
   const top=Math.max(y,main?.top??y),bottom=Math.min(y+h,main?.bottom??y+h);
   if(r.bottom<top||r.top>bottom||r.right<x||r.left>x+w){setOpen(false);return;}
   const column=anchor.closest('.catalog-results-column')?.getBoundingClientRect();
   const width=Math.max(0,Math.min(440,column?.width??w-16,w-16));
   const below=Math.max(0,bottom-r.bottom-14),above=Math.max(0,r.top-top-14);
   const upward=below<390&&above>below;
   const height=Math.min(390,upward?above:below);
   // If the trigger is scrolled out or squeezed into an unusably short sliver, close
   // rather than hiding the Apply/Reset buttons beyond the viewport.
   if(height<148){setOpen(false);return;}
   menu.style.width=width+'px';menu.style.maxHeight=height+'px';
   menu.style.left=Math.max(x+8,Math.min(r.left,x+w-width-8))+'px';
   menu.style.top=upward?'':r.bottom+6+'px';
   menu.style.bottom=upward?Math.max(8,window.innerHeight-r.top+6)+'px':'';
   menu.dataset.side=upward?'top':'bottom';menu.style.visibility='visible';
  };
  position();menu.focus({preventScroll:true});
  const resize=new ResizeObserver(position);resize.observe(anchor);
  window.addEventListener('resize',position);window.addEventListener('scroll',position,true);
  window.visualViewport?.addEventListener('resize',position);window.visualViewport?.addEventListener('scroll',position);
  return()=>{resize.disconnect();window.removeEventListener('resize',position);window.removeEventListener('scroll',position,true);
   window.visualViewport?.removeEventListener('resize',position);window.visualViewport?.removeEventListener('scroll',position);};
 },[open]);
 useEffect(()=>{
  if(!open)return;
  const outside=(event:PointerEvent|FocusEvent)=>{const node=event.target;if(node instanceof Node&&!trigger.current?.contains(node)&&!panel.current?.contains(node))setOpen(false);};
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setOpen(false);trigger.current?.focus({preventScroll:true});}};
  document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside,true);document.addEventListener('keydown',escape,true);
  return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',outside,true);document.removeEventListener('keydown',escape,true);};
 },[open]);
 return <div className={"catalog-filters"+(kind==='modpack'?" catalog-filters-two":"")}>
  <div className="catalog-category-menu">
    <button type="button" ref={trigger} className="btn catalog-category-trigger" aria-label="Выбрать категории" aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined} disabled={disabled} onClick={()=>open?dismiss():show()}><SlidersHorizontal size={15}/><span>Категории{selected.length? ` · ${selected.length}`:''}</span><ChevronDown size={14}/></button>
    {open&&createPortal(<div ref={panel} id={id} role="dialog" aria-label="Категории Modrinth" tabIndex={-1} className="catalog-category-panel no-drag">
      <small className="muted">В одной группе — любая из выбранных; между группами — все условия.</small>
      <div className="catalog-category-scroll">
       {!groups.size&&<p className="muted small" role="status">Категории сейчас недоступны. Поиск и сортировка работают без них.</p>}
       {[...groups].map(([group,items])=><fieldset key={group}><legend>{groupLabel(group)}</legend><div className="catalog-category-grid">
        {items.map(item=><label className="catalog-category-option choice-check" key={item.name}><input type="checkbox" checked={activeDraft.includes(item.name)} disabled={disabled||activeDraft.length>=30&&!activeDraft.includes(item.name)} onChange={()=>toggle(item.name)}/><span>{categoryLabel(item.name)}</span></label>)}
       </div></fieldset>)}
      </div>
      <div className="catalog-category-foot"><button className="btn" disabled={disabled} onClick={()=>{setDraft([]);commit([]);}}>Сбросить</button><button className="btn primary" disabled={disabled} onClick={()=>commit(activeDraft)}>Применить</button></div>
    </div>,document.body)}
  </div>
  <div className="catalog-sort"><ThemedSelect choices={CATALOG_SORTS.map(value=>({value,label:SORT_LABEL[value]}))} label="Сортировка результатов Modrinth" value={options.sort} disabled={disabled} onChange={sort=>apply({...options,categories:selected,sort})}/></div>
  {kind!=='modpack'&&<div className="catalog-hide-installed"><SettingSwitch label="Скрыть установленные" checked={hideInstalled} onChange={setHideInstalled}/></div>}
  {selected.length>0&&<div className="catalog-active-categories">{selected.map(category=><button className="catalog-category-chip" disabled={disabled} key={category} aria-label={`Убрать категорию ${categoryLabel(category)}`} onClick={()=>commit(selected.filter(c=>c!==category))}>{categoryLabel(category)}<X size={12}/></button>)}</div>}
 </div>;
}
