import { useEffect, useState } from 'react';
import { presenceNow } from './presenceClock';
import { activityLabel as sessionLabel, activityOnline as sessionOnline } from '../../../web/assets/device-sessions.mjs';
export const activityLabel=(at:unknown,now:number,connected:boolean,enabled:boolean):string=>enabled?sessionLabel(at,now,connected):connected?'В сети':'Не в сети';
export const activityOnline=(at:unknown,now:number,connected:boolean,enabled:boolean):boolean=>enabled?sessionOnline(at,now):connected;

/** UI-only coarse last-active clock; does not write presence or tick in hidden tabs. */
export function useActivityClock(): number {
  const [now,setNow]=useState(presenceNow);
  useEffect(()=>{
    let timer=0;
    const refresh=():void=>{
      window.clearInterval(timer);
      if(document.hidden)return;
      setNow(presenceNow());
      timer=window.setInterval(()=>setNow(presenceNow()),10000);
    };
    refresh();
    document.addEventListener('visibilitychange',refresh);
    return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[]);
  return now;
}
