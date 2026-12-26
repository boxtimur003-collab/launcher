import {CheckCircle2,LockKeyhole,Power,ShieldCheck,WifiOff} from 'lucide-react';
import './vpnPreview.css';

/** Production read-only account-bound readiness status. The former local
 * Windows-user-wide profile manager is not reachable here. */
export function VpnReadiness():JSX.Element{
  return <div className="page vpn-preview vpn-readiness" aria-label="Готовность VPN">
    <div className="vpn-title"><ShieldCheck size={25}/><h1>VPN</h1><span className="vpn-readiness-badge"><LockKeyhole size={15}/> Закрыт</span></div>
    <div className="vpn-connect">
      <button type="button" disabled aria-label="Подключение VPN недоступно"><Power size={44} strokeWidth={1.5}/></button>
      <h2>Подключение ещё недоступно</h2>
      <p className="muted small">VPN будет доступен только аккаунту с подтверждённым разрешением.</p>
    </div>
    <section className="vpn-section vpn-readiness-checks" aria-label="Статус доступа">
      <h2>Доступ и защита</h2>
      <div className="vpn-readiness-row"><CheckCircle2 size={20}/><span><b>Вход в лаунчер</b><small>Раздел виден после входа и исчезает при выходе.</small></span></div>
      <div className="vpn-readiness-row"><LockKeyhole size={20}/><span><b>Разрешение VPN</b><small>Привязка аккаунта и серверная проверка не завершены.</small></span></div>
      <div className="vpn-readiness-row"><LockKeyhole size={20}/><span><b>Профили и правила</b><small>Старое локальное хранилище не открывается и не переносится между аккаунтами. Существующие файлы не удалены.</small></span></div>
      <div className="vpn-readiness-row"><WifiOff size={20}/><span><b>Туннель и маршрутизация</b><small>Системный VPN и локальный прокси пока выключены.</small></span></div>
    </section>
    <section className="vpn-section vpn-readiness-checks" aria-label="Совместимость форматов">
      <h2>Форматы профилей</h2>
      <div className="vpn-readiness-row"><CheckCircle2 size={20}/><span><b>VLESS TCP / gRPC</b><small>REALITY / TLS · sing-box 1.14.11 · локальная проверка формата.</small></span></div>
      <div className="vpn-readiness-row"><CheckCircle2 size={20}/><span><b>Hysteria / Hysteria2</b><small>TLS · sing-box 1.14.11 · локальная проверка формата.</small></span></div>
      <div className="vpn-readiness-row"><CheckCircle2 size={20}/><span><b>VLESS XHTTP / TLS и REALITY</b><small>Xray 26.12.22 · отдельная проверка формата. Подключение выключено.</small></span></div>
      <div className="vpn-readiness-row"><LockKeyhole size={20}/><span><b>Подписки</b><small>Загрузка пока недоступна. Ядра не подменяют друг друга.</small></span></div>
      <p className="muted small">Проверка формата не подтверждает соединение с сервером. Ввод профилей и подключение закрыты до проверки доступа аккаунта и нативного провайдера.</p>
    </section>
    <p className="muted small vpn-disclaimer">Нет изменений сети · ссылки не запрашиваются и не отправляются</p>
  </div>;
}
