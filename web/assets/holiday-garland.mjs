/** Original winter decoration, visible according to shared owner settings. */
import {visualFeatures,subscribeVisualFeatures} from './global-visual-features.mjs';
const VARIANTS=['classic','warm','frost','jewel','candy'];

/** Use device-local calendar and keep the same style for a single Dec-Jan season. */
export function holidaySeason(date=new Date()){
  if(!Number.isFinite(date.getTime()))return null;
  const month=date.getMonth();
  if(month!==11&&month!==0)return null;
  return date.getFullYear()-(month===0?1:0);
}
export function holidayVariant(date=new Date()){
  const season=holidaySeason(date);
  return season===null?null:VARIANTS[((season-2026)%VARIANTS.length+VARIANTS.length)%VARIANTS.length];
}
export function holidayRefreshDelay(date=new Date()){
  if(!Number.isFinite(date.getTime()))return 60_000;
  const next=new Date(date.getFullYear(),date.getMonth(),date.getDate()+1,0,0,0,20);
  // A bounded periodic check also catches manual clock or time-zone changes.
  return Math.max(20,Math.min(60_000,next.getTime()-date.getTime()));
}
export function holidayGarlandEnabled(){return visualFeatures().holidayGarland;}
export function mountHolidayGarland(platform='web'){
  const win=window,doc=document;
  let element=null,timer;
  const clear=()=>{win.clearTimeout(timer);timer=undefined;};
  const hide=()=>{element?.remove();element=null;};
  const update=()=>{
    clear();
    const date=new Date(),variant=holidayGarlandEnabled()?holidayVariant(date):null;
    if(!variant)hide();
    else{
      if(!element){
        element=doc.createElement('div');element.className='holiday-garland';
        element.setAttribute('aria-hidden','true');element.setAttribute('inert','');
        element.dataset.platform=platform==='desktop'?'desktop':platform==='mobile'?'mobile':'web';
        for(let i=0;i<32;i++){
          const cell=doc.createElement('span');cell.className='holiday-garland__unit';
          const bulb=doc.createElement('i');bulb.className='holiday-garland__bulb';cell.appendChild(bulb);element.appendChild(cell);
        }
        doc.body.appendChild(element);
      }
      element.dataset.variant=variant;
      element.dataset.paused=doc.hidden?'true':'false';
    }
    if(!doc.hidden)timer=win.setTimeout(update,holidayRefreshDelay(date));
  };
  const unsubscribe=subscribeVisualFeatures(update);
  doc.addEventListener('visibilitychange',update);
  win.addEventListener('focus',update);
  win.addEventListener('pageshow',update);
  update();
  return()=>{clear();hide();doc.removeEventListener('visibilitychange',update);win.removeEventListener('focus',update);win.removeEventListener('pageshow',update);unsubscribe();};
}
