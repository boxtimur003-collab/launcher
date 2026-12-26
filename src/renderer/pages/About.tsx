import { useState } from 'react';
import {ShieldCheck} from 'lucide-react';
import {useLauncher} from '../store';
import {useSocial} from '../social/SocialProvider';
import {useVpnGatePreviewOpen} from '../social/localVpnAccountBoundary';
import {canShowVpnReadiness} from '../../shared/vpnReadiness';
import { assets } from '../assets';
import { APP_VERSION, NEWS_URL, REPO_URL } from '../../shared/config';
import { UpdateButton, useUpdateController } from '../components/UpdateBanner';
import { ReleaseArchive,ReleaseArchiveContent,useReleaseNews } from '../components/ReleaseNews';

export function About(): JSX.Element {
  const launcher=useLauncher(),social=useSocial(),vpnGateOpen=useVpnGatePreviewOpen();
  const vpnVisible=canShowVpnReadiness(navigator.platform,vpnGateOpen,social.status==='ready'&&!!social.uid);
  const {update:u,check,checking,checkedAt} = useUpdateController();
  const feed=useReleaseNews();
  const [archive,setArchive]=useState(false);
  const [cleaning,setCleaning]=useState(false);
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
        <button className="btn" type="button" disabled={cleaning||checking||['checking','downloading','ready'].includes(u?.status??'')}
          onClick={()=>{
            setCleaning(true);
            void window.timor.updates.cleanup().then(r=>{
              if(r.cancelled)return;
              const skipped=r.skipped?' Пропущено: '+r.skipped+'.':'';
              const limited=r.limited?' Есть ещё файлы; при необходимости повторите проверку.':'';
              window.alert(r.removed?'Удалено файлов: '+r.removed+'. Освобождено около '+(r.freed/1048576).toFixed(1)+' МБ.'+skipped+limited:'Подходящих файлов не удалено.'+skipped+limited);
            },(e:Error)=>window.alert(e.message)).finally(()=>setCleaning(false));
          }}>{cleaning?'Проверяю файлы…':'Удалить лишнее'}</button>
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

      {vpnVisible&&<section className="card" aria-label="VPN"><h2><ShieldCheck size={19}/> VPN</h2><p className="muted small">Подключение закрыто: привязка аккаунта ещё не проверена. Откройте раздел VPN, чтобы посмотреть статус.</p><button className="btn" onClick={()=>launcher.setPage('vpn')}>Статус VPN</button></section>}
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
