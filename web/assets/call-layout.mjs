/** Local-only call layout. Never moves media streams or sends participant metadata. */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function swapTiles(order,from,to){
 const a=order.indexOf(from),b=order.indexOf(to);if(a<0||b<0||a===b)return order.slice();
 const next=order.slice();[next[a],next[b]]=[next[b],next[a]];return next;
}
export function layoutTiles(ids,width,height,featured=null,share=.5){
 const W=Math.max(1,width),H=Math.max(1,height),wide=W>=H*1.12, gap=Math.min(8,Math.floor(Math.min(W,H)/18)),out=Object.create(null);
 const put=(id,x,y,w,h)=>out[id]={x,y,w:Math.max(0,w),h:Math.max(0,h)};
 const grid=(list,x,y,w,h)=>{
  if(!list.length)return;
  const cols=list.length===1?1:list.length===2?(w>=h*1.05?2:1):Math.min(list.length,Math.max(1,Math.ceil(Math.sqrt(list.length*w/Math.max(1,h)*.8))));
  const rows=Math.ceil(list.length/cols),rowH=(h-gap*(rows-1))/rows;
  list.forEach((id,i)=>{const row=Math.floor(i/cols),col=i%cols,n=Math.min(cols,list.length-row*cols),cw=(w-gap*(n-1))/n;put(id,x+col*(cw+gap),y+row*(rowH+gap),cw,rowH)});
 };
 if(ids.length<2||!featured||!ids.includes(featured)){grid(ids,0,0,W,H);return {rects:out,wide}}
 const rest=ids.filter(id=>id!==featured),ratio=clamp(Number.isFinite(share)?share:.5,.28,.74);
 if(wide){const primary=(W-gap)*ratio;put(featured,0,0,primary,H);grid(rest,primary+gap,0,W-primary-gap,H)}
 else{const primary=(H-gap)*ratio;put(featured,0,0,W,primary);grid(rest,0,primary+gap,W,H-primary-gap)}
 return {rects:out,wide};
}
export function attachCallLayout(root){
 const stage=root.querySelector('[data-call-stage]');if(!stage)return ()=>{};
 let order=[],featured=null,share=.5,manual=false,gesture=null,highlight=null,lastPointer=null,live=true;
 const items=()=>[...stage.children].filter(el=>el instanceof HTMLElement&&el.hasAttribute('data-call-item'));
 const itemId=el=>el.dataset.callItem;
 const clearHighlight=()=>{highlight?.removeAttribute('data-call-target');highlight=null;};
 // Detached controls no longer receive pointerup/lostpointercapture through root.
 const cancelGesture=()=>{
  const g=gesture;gesture=null;clearHighlight();delete root.dataset.callAdjusting;
  if(g){lastPointer={control:g.control,at:performance.now()};try{g.control.releasePointerCapture(g.pointer)}catch{};}
 };
 const sync=()=>{
  if(!live)return;const nodes=items(),ids=nodes.map(itemId);
  if(gesture&&(!stage.contains(gesture.control)||!ids.includes(gesture.id)))cancelGesture();
  else if(highlight&&!stage.contains(highlight))clearHighlight();
  order=order.filter(id=>ids.includes(id));ids.forEach(id=>{if(!order.includes(id))order.push(id)});
  if(featured&&!ids.includes(featured)){featured=null;share=.5;}
  if(!manual){const screen=nodes.find(el=>el.dataset.callPrimary==='true');featured=screen?itemId(screen):null;share=screen ? .66 : .5;}
  const width=stage.clientWidth,height=stage.clientHeight;if(!width||!height)return;
  const {rects}=layoutTiles(order,width,height,featured,share);
  for(const node of nodes){const r=rects[itemId(node)];if(!r)continue;Object.assign(node.style,{left:`${r.x}px`,top:`${r.y}px`,width:`${r.w}px`,height:`${r.h}px`});}
  for(const node of nodes){
    const focus=node.querySelector('[data-call-focus]'),expanded=featured===itemId(node)&&share>=.7;
    if(focus){focus.setAttribute('aria-pressed',String(expanded));focus.setAttribute('aria-label',expanded?'Вернуть размер плитки':'Увеличить плитку');focus.setAttribute('title',expanded?'Вернуть размер плитки':'Увеличить плитку');}
  }
  const reset=root.querySelector('[data-call-reset]');if(reset)reset.disabled=!manual;
  root.dataset.callWide=width>=height*1.12?'true':'false';
 };
 const reset=()=>{cancelGesture();order=items().map(itemId);manual=false;featured=null;share=.5;sync()};
 const near=(id,delta)=>{const i=order.indexOf(id);return i<0?null:order[(i+delta+order.length)%order.length]};
 const move=(id,to)=>{if(!to||to===id)return;manual=true;if(featured){if(featured===id)featured=to;else if(featured===to)featured=id;}order=swapTiles(order,id,to);sync()};
 const size=(id,delta)=>{if(order.length<2)return;manual=true;if(featured!==id){featured=id;share=.5;}share=clamp(share+delta,.28,.74);sync()};
 const focus=(id)=>{manual=true;if(featured===id&&share>=.7){featured=null;share=.5}else{featured=id;share=.74}sync()};
 const getControl=e=>e.target instanceof Element?e.target.closest('[data-call-move],[data-call-resize],[data-call-focus]'):null;
 const onDown=e=>{
  if(gesture)return;
  const control=getControl(e),tile=control?.closest('[data-call-item]');if(!tile||!stage.contains(tile)||e.button!==0||control.hasAttribute('data-call-focus')||order.length<2)return;
  e.preventDefault();control.focus({preventScroll:true});const id=itemId(tile),resizing=control.hasAttribute('data-call-resize');
  gesture={control,id,resizing,pointer:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false};
  try{control.setPointerCapture(e.pointerId)}catch{};root.dataset.callAdjusting='true';
 };
 const onMove=e=>{
  const g=gesture;if(!g||e.pointerId!==g.pointer)return;
  if(!stage.contains(g.control)){cancelGesture();return;}
  if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>6)g.moved=true;if(!g.moved)return;
  if(g.resizing){const wide=root.dataset.callWide==='true',axis=wide?'clientX':'clientY',last=wide?'lastX':'lastY',span=wide?stage.clientWidth:stage.clientHeight;size(g.id,(e[axis]-g[last])/Math.max(1,span));}
  else{clearHighlight();const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-call-item]');if(target&&stage.contains(target)&&itemId(target)!==g.id){highlight=target;target.dataset.callTarget='true'}}
  g.lastX=e.clientX;g.lastY=e.clientY;
 };
 const end=(e,cancel=false)=>{
  const g=gesture;if(!g||e.pointerId!==g.pointer)return;
  if(!stage.contains(g.control)){cancelGesture();return;}
  gesture=null;lastPointer={control:g.control,at:performance.now()};
  if(!cancel){if(g.resizing&&!g.moved)size(g.id,featured===g.id&&share>=.7?-.24:.12);else if(!g.resizing)move(g.id,g.moved?highlight&&itemId(highlight):near(g.id,1));}
  clearHighlight();delete root.dataset.callAdjusting;try{g.control.releasePointerCapture(e.pointerId)}catch{}
 };
 const onUp=e=>end(e),onCancel=e=>end(e,true);
 const onClick=e=>{const el=e.target instanceof Element?e.target.closest('[data-call-reset],[data-call-move],[data-call-resize],[data-call-focus]'):null;if(!el)return;
  if(el.hasAttribute('data-call-reset')){reset();return}const tile=el.closest('[data-call-item]');if(!tile)return;const id=itemId(tile);
  if(el.hasAttribute('data-call-focus'))focus(id);else if(e.detail===0&&!e.pointerType&&!(lastPointer?.control===el&&performance.now()-lastPointer.at<350)){if(el.hasAttribute('data-call-move'))move(id,near(id,1));else if(el.hasAttribute('data-call-resize'))size(id,featured===id&&share>=.7?-.24:.12);}
 };
 const onKey=e=>{const control=getControl(e),tile=control?.closest('[data-call-item]');if(!tile||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','+','-'].includes(e.key))return;const delta=['ArrowUp','ArrowLeft','-'].includes(e.key)?-1:1,id=itemId(tile);if(control.hasAttribute('data-call-move'))move(id,near(id,delta));else if(control.hasAttribute('data-call-resize'))size(id,delta*.08);else return;e.preventDefault()};
 root.addEventListener('pointerdown',onDown);root.addEventListener('pointermove',onMove);root.addEventListener('pointerup',onUp);root.addEventListener('pointercancel',onCancel);root.addEventListener('lostpointercapture',onCancel);root.addEventListener('click',onClick);root.addEventListener('keydown',onKey);
 const ro=new ResizeObserver(sync);ro.observe(stage);const mo=new MutationObserver(sync);mo.observe(stage,{childList:true,attributes:true,subtree:true,attributeFilter:['data-call-primary']});sync();
 return ()=>{live=false;ro.disconnect();mo.disconnect();cancelGesture();root.removeEventListener('pointerdown',onDown);root.removeEventListener('pointermove',onMove);root.removeEventListener('pointerup',onUp);root.removeEventListener('pointercancel',onCancel);root.removeEventListener('lostpointercapture',onCancel);root.removeEventListener('click',onClick);root.removeEventListener('keydown',onKey);};
}
