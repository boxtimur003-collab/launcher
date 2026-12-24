import {useEffect,useId,useLayoutEffect,useRef,useState,type KeyboardEvent} from 'react';
import {createPortal} from 'react-dom';
import {Check,ChevronDown} from 'lucide-react';
import './themed-select.css';

interface Choice<T extends string>{value:T;label:string}
export function ThemedSelect<T extends string>({choices,value,onChange,label,disabled=false}:{
 choices:readonly Choice<T>[];value:T;onChange:(value:T)=>void;label:string;disabled?:boolean;
}):JSX.Element{
 const id=useId(),trigger=useRef<HTMLButtonElement>(null),list=useRef<HTMLDivElement>(null);
 const [open,setOpen]=useState(false),[active,setActive]=useState(0);
 const chars=useRef({value:'',time:0});
 const selected=Math.max(0,choices.findIndex(c=>c.value===value));
 const close=()=>{setOpen(false);chars.current={value:'',time:0};};
 const show=(index=selected)=>{if(!disabled&&choices.length){setActive(index);setOpen(true);}};
 const choose=(index:number)=>{const choice=choices[index];if(choice&&!disabled&&choice.value!==value)onChange(choice.value);close();trigger.current?.focus({preventScroll:true});};
 useEffect(()=>{if(disabled)setOpen(false);},[disabled]);
 useLayoutEffect(()=>{
   if(!open||!trigger.current||!list.current)return;
   const b=trigger.current,m=list.current;
   const position=()=>{
     const r=b.getBoundingClientRect(),v=window.visualViewport;
     const vx=v?.offsetLeft??0,vy=v?.offsetTop??0,vw=v?.width??window.innerWidth,vh=v?.height??window.innerHeight;
     if(r.bottom<vy||r.top>vy+vh||r.right<vx||r.left>vx+vw){setOpen(false);return;}
     const width=Math.max(0,Math.min(r.width,vw-16));
     m.style.width=width+'px';
     const below=Math.max(0,vy+vh-r.bottom-14),above=Math.max(0,r.top-vy-14);
     const desired=Math.min(m.scrollHeight+2,300);
     const up=below<desired&&above>below;
     m.dataset.side=up?'top':'bottom';
     m.style.maxHeight=Math.min(300,up?above:below)+'px';
     m.style.left=Math.max(vx+8,Math.min(r.left,vx+vw-width-8))+'px';
     m.style.top=up?'':Math.max(vy+8,r.bottom+6)+'px';
     m.style.bottom=up?Math.max(8,window.innerHeight-r.top+6)+'px':'';
     m.style.visibility='visible';
   };
   position();
   const resize=new ResizeObserver(position);resize.observe(b);
   window.addEventListener('resize',position);
   window.addEventListener('scroll',position,true);
   window.visualViewport?.addEventListener('resize',position);
   window.visualViewport?.addEventListener('scroll',position);
   return()=>{resize.disconnect();window.removeEventListener('resize',position);window.removeEventListener('scroll',position,true);window.visualViewport?.removeEventListener('resize',position);window.visualViewport?.removeEventListener('scroll',position);};
 },[open]);
 useLayoutEffect(()=>{
   if(!open||!list.current)return;
   const option=list.current.children[active] as HTMLElement|undefined;
   if(option){
     const m=list.current,rr=m.getBoundingClientRect(),r=option.getBoundingClientRect();
     if(r.top<rr.top+4)m.scrollTop+=r.top-rr.top-4;
     else if(r.bottom>rr.bottom-4)m.scrollTop+=r.bottom-rr.bottom+4;
   }
 },[open,active]);
 useEffect(()=>{
   if(!open)return;
   const outside=(e:PointerEvent|FocusEvent)=>{const n=e.target as Node;if(!trigger.current?.contains(n)&&!list.current?.contains(n)){chars.current={value:'',time:0};setOpen(false);}};
   document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside,true);
   return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',outside,true);};
 },[open]);
 const key=(e:KeyboardEvent<HTMLButtonElement>)=>{
   const n=choices.length;
   if(!n||disabled)return;
   switch(e.key){
     case 'ArrowDown':case 'ArrowUp':
       e.preventDefault();e.stopPropagation();
       if(!open)show();else setActive(i=>Math.max(0,Math.min(n-1,i+(e.key==='ArrowDown'?1:-1))));return;
     case 'Home':case 'End':
       e.preventDefault();if(!open)show(e.key==='Home'?0:n-1);else setActive(e.key==='Home'?0:n-1);return;
     case 'Enter':case ' ':
       e.preventDefault();if(open)choose(active);else show();return;
     case 'Escape':
       if(open){e.preventDefault();e.stopPropagation();close();}return;
     case 'Tab':close();return;
   }
   if(e.key.length!==1||e.ctrlKey||e.altKey||e.metaKey)return;
   const now=Date.now(),letter=e.key.toLocaleLowerCase('ru'),previous=now-chars.current.time<700?chars.current.value:'';
   const prefix=previous&&[...previous].every(c=>c===letter)?letter:previous+letter;
   chars.current={value:prefix,time:now};
   const start=open?active:selected;
   for(let j=1;j<=n;j++){
     const i=(start+j)%n;
     if(choices[i].label.toLocaleLowerCase('ru').startsWith(prefix)){e.preventDefault();if(open)setActive(i);else show(i);break;}
   }
 };
 return <>
   <button ref={trigger} type="button" className="themed-select-trigger" role="combobox"
     aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={open?id:undefined}
     aria-activedescendant={open?id+'-'+active:undefined} disabled={disabled}
     onClick={()=>open?close():show()} onKeyDown={key}>
     <span title={choices[selected]?.label}>{choices[selected]?.label??''}</span><ChevronDown size={16} aria-hidden="true"/>
   </button>
   {open&&createPortal(<div ref={list} id={id} role="listbox" aria-label={label} className="themed-select-list no-drag">
     {choices.map((choice,i)=><div id={id+'-'+i} key={choice.value} role="option" aria-selected={choice.value===value}
       className={'themed-select-option'+(i===active?' active':'')} onPointerMove={e=>{if(e.pointerType==='mouse')setActive(i);}}
       onMouseDown={e=>e.preventDefault()} onClick={()=>choose(i)}>
       <span>{choice.label}</span>{choice.value===value&&<Check size={16} aria-hidden="true"/>}
     </div>)}
   </div>,document.body)}
 </>;
}
