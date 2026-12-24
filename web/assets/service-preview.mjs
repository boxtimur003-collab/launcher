/** Visual-only placeholders. No provider URLs, credentials, login state or API. */
import {visualFeatures,subscribeVisualFeatures} from './global-visual-features.mjs';
export const SERVICE_PREVIEW_LABEL='Панель сервисов (макет)';
export const SERVICE_PREVIEW_HINT='Только значки. Внешние сервисы ещё недоступны; обычные чаты Timor работают как раньше.';
export const SERVICE_PREVIEW_ICONS=Object.freeze([
  Object.freeze({id:'vk',name:'ВКонтакте',mark:'VK'}),
  Object.freeze({id:'max',name:'MAX',mark:'MAX'}),
  Object.freeze({id:'telegram',name:'Telegram',path:'M22 3 2 11l7 3 3 7 10-18ZM9 14 22 3'}),
  Object.freeze({id:'telemost',name:'Яндекс Телемост',path:'M15 9l6-3v12l-6-3M5 5h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z'}),
]);
export function servicePreviewEnabled(){return visualFeatures().servicePreview;}
export function subscribeServicePreview(listener){return subscribeVisualFeatures(listener);}
export function unavailableServiceLabel(name){return name+' — пока недоступен';}
/** Scroll only when the framed row actually overflows; keep ordinary page scrolling at edges. */
export function bindServicePreviewWheel(node){
  if(!node)return()=>{};
  const wheel=event=>{
    if(event.ctrlKey||node.scrollWidth<=node.clientWidth+1)return;
    const delta=Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY;
    if(!delta)return;
    const movement=delta*(event.deltaMode===1?16:event.deltaMode===2?node.clientWidth:1);
    if((movement<0&&node.scrollLeft<=0)||(movement>0&&node.scrollLeft>=node.scrollWidth-node.clientWidth-1))return;
    event.preventDefault();node.scrollLeft+=movement;
  };
  node.addEventListener('wheel',wheel,{passive:false});
  return()=>node.removeEventListener('wheel',wheel);
}
