import { useEffect, useState } from 'react';
import { useLauncher } from '../store';
import { NEWS_URL } from '../../shared/config';
import type { UpdateState } from '../../shared/types';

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
  if (!u || !['available', 'downloading', 'ready'].includes(u.status)) return null;
  return (
    <div className="update-banner" role="status">
      <span>
        {u.status === 'downloading'
          ? `Скачивается версия ${u.version}${u.percent===null?'':': '+u.percent+'%'}`
          : u.status === 'ready'
            ? `Версия ${u.version} скачана. После обновления нужно будет войти в аккаунт заново`
            : `Доступна новая версия ${u.version}`}
      </span>
      <UpdateButton update={u} />
    </div>
  );
}
