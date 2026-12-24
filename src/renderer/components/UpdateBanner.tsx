import { useEffect, useState } from 'react';
import { useLauncher } from '../store';
import { NEWS_URL } from '../../shared/config';
import type { UpdateState } from '../../shared/types';
import { UpdateBannerStatus } from './UpdateBannerStatus';

export function useUpdate(): UpdateState | null {
  const [update, setUpdate] = useState<UpdateState | null>(null);
  useEffect(() => {
    let live=true,received=false;
    const off=window.timor.on.update(value=>{received=true;if(live)setUpdate(value);});
    void window.timor.updates.state().then(value=>{if(live&&!received)setUpdate(value);}).catch(()=>undefined);
    return()=>{live=false;off();};
  }, []);
  return update;
}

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
  const u = useUpdate();
  const L=useLauncher();
  if(!u)return null;
  const action=u.status==='error'
    ? <button className="btn" type="button" onClick={()=>void window.timor.updates.check().catch((e:Error)=>L.toast('error',e.message))}>Проверить снова</button>
    : <UpdateButton update={u}/>;
  return <UpdateBannerStatus update={u} action={action}/>;
}
