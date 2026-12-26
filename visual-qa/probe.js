// Read layout from the actual rendered components. This does not change any
// production code, styles, state, or physics implementation.
export function installProbe(){
 const output=document.getElementById('qa-probe');
 let scheduled=false;
 const rect=element=>{const r=element?.getBoundingClientRect();return r&&{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
 const overlap=(a,b)=>a&&b&&Math.min(a.right,b.right)-Math.max(a.left,b.left)>.8&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.8;
 const inside=r=>!!r&&r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1;
 const measure=()=>{
  scheduled=false;
  const lines=[`QA viewport ${innerWidth}×${innerHeight} · DPR ${devicePixelRatio}`];
  const toolbar=document.querySelector('.catalog-filters');
  if(toolbar){
   const controls=['.catalog-category-trigger','.catalog-sort','.catalog-hide-installed'].map(s=>rect(toolbar.querySelector(s))).filter(Boolean);
   const paired=controls.some((a,i)=>controls.slice(i+1).some(b=>overlap(a,b)));
   lines.push(`Toolbar: ${controls.length} · ${!paired&&controls.every(inside)?'NO OVERLAP / IN VIEW':'CHECK LAYOUT'}`);
   const panel=rect(document.querySelector('.catalog-category-panel,.themed-select-list'));
   if(panel)lines.push(`Popup ${Math.round(panel.width)}×${Math.round(panel.height)}: ${inside(panel)?'IN VIEW':'CHECK CLIP'}`);
  }
  const canvas=document.querySelector('canvas.style-fx-chat,#tc-fx-chat'),wall=document.querySelector('[data-chat-wall]')?.getAttribute('data-chat-wall')??document.documentElement.dataset.wall;
  if(wall)lines.push('Chat wall: '+wall);
  if(canvas){
   const r=rect(canvas);lines.push(`Canvas ${canvas.width}×${canvas.height} = ${canvas.width*canvas.height}px · CSS ${Math.round(r?.width??0)}×${Math.round(r?.height??0)} · ${canvas.hidden?'HIDDEN':'PRESENT'}`);
  }else if(wall)lines.push('Canvas absent (static/off or settings)');
  const text=lines.join(' | ');if(output.textContent!==text)output.textContent=text;
 };
 const schedule=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(measure);}};
 new MutationObserver(records=>{if(records.some(r=>r.target!==output&&!output.contains(r.target)))schedule();}).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','width','height','hidden','data-chat-wall','data-wall','data-theme','data-style','aria-expanded']});
 window.addEventListener('resize',schedule);window.addEventListener('scroll',schedule,true);window.addEventListener('timor:fx-preference',schedule);schedule();
}
