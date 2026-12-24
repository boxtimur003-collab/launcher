import { useEffect, useRef, useState } from 'react';
import { useLauncher } from '../store';
import { NEWS_URL } from '../../shared/config';
import type { UpdateState } from '../../shared/types';
import { UpdateBannerStatus } from './UpdateBannerStatus';
import { boundedUpdateCheck, updateCheckMessage } from '../../shared/updateCheck';

export function useUpdateController() {
  const [update, setUpdate] = useState<UpdateState | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkedAt, setCheckedAt] = useState(0);
  const activeCheck = useRef(false);
  useEffect(() => {
    let live=true,received=false;
    const off=window.timor.on.update(value=>{received=true;if(live)setUpdate(value);});
    void window.timor.updates.state().then(value=>{if(live&&!received&&!activeCheck.current)setUpdate(value);}).catch(()=>undefined);
    return()=>{live=false;off();};
  }, []);
  const check = async (): Promise<void> => {
    if (activeCheck.current || update?.status === 'downloading' || update?.status === 'ready') return;
    activeCheck.current = true;
    setChecking(true);
    setUpdate({status:'checking',version:null,percent:null,message:null,manual:false});
    try {
      // The response matters: event delivery can be missed during renderer startup/reload.
      const result = await boundedUpdateCheck(window.timor.updates.check(), 30_000);
      setUpdate(current => current?.status === 'downloading' || current?.status === 'ready' ? current : result);
    } catch (e) {
      setUpdate(current => current?.status === 'downloading' || current?.status === 'ready' ? current : {
        status:'error',version:null,percent:null,message:updateCheckMessage(e),manual:false,
      });
    } finally {
      activeCheck.current = false;
      setChecking(false);
      setCheckedAt(Date.now());
    }
  };
  return {update, check, checking, checkedAt};
}
export function useUpdate(): UpdateState | null { return useUpdateController().update; }

export function UpdateButton({ update }: { update: UpdateState }): JSX.Element | null {
  const L = useLauncher();
  const fail = (e: Error): void => L.toast('error', e.message);
  if (update.status === 'available') {
    return (
      <button
        className="btn primary"
        onClick={() =>
          void (
            update.manual
              ? window.timor.system.openExternal(NEWS_URL)
              : window.timor.updates.download()
          ).catch(fail)
        }
      >
        {update.manual ? 'Скачать' : 'Скачать обновление'}
      </button>
    );
  }
  if (update.status === 'ready') {
    return (
      <button
        className="btn primary"
        onClick={() => void window.timor.updates.install().catch(fail)}
      >
        Обновить и перезапустить
      </button>
    );
  }
  return null;
}

export function UpdateBanner(): JSX.Element | null {
  const {update:u,check,checking} = useUpdateController();
  if(!u)return null;
  const action=u.status==='error'
    ? <button className="btn" type="button" disabled={checking} onClick={()=>void check()}>Проверить снова</button>
    : <UpdateButton update={u}/>;
  return <UpdateBannerStatus update={u} action={action}/>;
}
