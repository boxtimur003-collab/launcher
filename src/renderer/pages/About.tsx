import { SettingSwitch } from '../components/SettingSwitch';
import { useLauncher } from '../store';
import { useEffect, useState } from 'react';
import { assets } from '../assets';
import { APP_VERSION, NEWS_URL, REPO_URL } from '../../shared/config';
import { UpdateButton, useUpdateController } from '../components/UpdateBanner';
import { ReleaseArchive,ReleaseArchiveContent,useReleaseNews } from '../components/ReleaseNews';

export function About(): JSX.Element {
  const launcher = useLauncher();
  const {update:u,check,checking,checkedAt} = useUpdateController();
  const feed=useReleaseNews();
  const [archive,setArchive]=useState(false);
  const [vpnAvailable,setVpnAvailable]=useState(false);
  const [vpnBusy,setVpnBusy]=useState(false);
  const [vpnNotice,setVpnNotice]=useState('');
  const setVpnPreview=launcher.setVpnPreview;
  useEffect(()=>{
    let live=true;
    if(navigator.platform.startsWith('Win'))void window.timor.vpn?.status().then(status=>{
      if(live){setVpnAvailable(status.available);setVpnPreview(status.enabled);}
    }).catch(()=>undefined);
    return ()=>{live=false;};
  },[setVpnPreview]);
  const toggleVpn=async(on:boolean):Promise<void>=>{
    const api=window.timor.vpn;if(!api||vpnBusy)return;
    setVpnBusy(true);setVpnNotice('');
    try{const state=await (on?api.enable():api.disable());setVpnPreview(state.enabled);}
    catch{setVpnNotice('VPN не включён: требуется локальное подтверждение и доступное хранилище Windows.');}
    finally{setVpnBusy(false);}
  };
  const updateText = {
    idle: '',
    checking: 'Проверяю обновления…',
    latest: 'У вас последняя версия.',
    available: `Доступна новая версия ${u?.version}.`,
    downloading: `Скачивается версия ${u?.version}: ${u?.percent ?? 0}%`,
    ready: `Версия ${u?.version} готова к установке.`,
    error: u?.message ?? '',
    unsupported: u?.message ?? '',
  }[u?.status ?? 'idle'];

  const open = (url: string): void => void window.timor.system.openExternal(url);

  return (
    <div className="page about">
      <img src={assets.splash} alt="Тимор лаунчер" className="splash" />
      <h1>Тимор лаунчер {APP_VERSION}</h1>
      <div className="row">
        <button
          className="btn"
          type="button"
          disabled={checking || u?.status === 'checking' || u?.status === 'downloading' || u?.status === 'ready'}
          onClick={() => void check()}
        >
          {checking || u?.status === 'checking' ? 'Проверяю…' : 'Проверить обновления'}
        </button>
        <button
          className="btn"
          onClick={() =>
            void window.timor.updates.cleanup().then(
              (n) => window.alert(`Освобождено ${(n / 1048576).toFixed(1)} МБ`),
              (e: Error) => window.alert(e.message),
            )
          }
        >
          Удалить лишнее
        </button>
        {u && <UpdateButton update={u} />}
        {REPO_URL && (
          <>
            <button className="btn" onClick={() => open(NEWS_URL)}>
              Скачать вручную
            </button>
            <button className="btn" onClick={() => open(REPO_URL)}>
              Репозиторий
            </button>
          </>
        )}
      </div>
      {updateText && <p className="muted" role={u?.status==='error'?'alert':'status'}>{updateText}{checkedAt>0 && !checking && u?.status==='latest' ? ` Проверено в ${new Date(checkedAt).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}.` : ''}</p>}

      {vpnAvailable && <section className="card"><SettingSwitch label="VPN · профили" hint="Локальное защищённое хранилище. Подключение к сети пока недоступно." checked={launcher.vpnPreview} disabled={vpnBusy} onChange={(on)=>void toggleVpn(on)}/>{vpnNotice&&<p role="status">{vpnNotice}</p>}</section>}
      <section className="card about-release-list" aria-label="История обновлений">
        <div className="card-head"><h2>Обновления</h2><button className="link" onClick={()=>setArchive(true)}>Все обновления</button></div>
        {feed?.entries.length?<ReleaseArchiveContent entries={feed.entries.slice(0,5)} newestFirst compact/>:
          <p className="muted small">{feed?'История обновлений пока недоступна.':'Загрузка истории…'}</p>}
      </section>
      {archive&&<ReleaseArchive feed={feed} close={()=>setArchive(false)}/>}
      <section className="card about-release-list about-diagnostics">
        <h2>Поддержка и диагностика</h2>
        <p className="muted small">Локальный журнал помогает найти причину ошибок. Ничего не отправляется автоматически.</p>
        <button className="btn" onClick={()=>void window.timor.system.openLogs()}>Открыть журнал ошибок</button>
      </section>

      <p className="muted small">
        Тимор лаунчер не связан с Mojang AB и Microsoft. Minecraft — торговая марка Mojang AB.
        Лаунчер работает в офлайн-режиме; для игры на лицензионных серверах нужен официальный
        клиент.
      </p>
    </div>
  );
}
