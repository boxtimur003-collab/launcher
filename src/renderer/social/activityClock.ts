import { useEffect, useState } from 'react';
import { presenceNow } from './presenceClock';
export { activityLabel, activityOnline } from '../../../web/assets/device-sessions.mjs';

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
