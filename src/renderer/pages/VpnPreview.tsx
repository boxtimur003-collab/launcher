import { useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronRight, Plus, Power, Settings2, ShieldCheck, Trash2 } from 'lucide-react';
import { inspectVpnLink, type PreviewProtocol } from '../../shared/vpnPreview';
import {DEFAULT_ROUTING, validateRouting, type RouteAction, type RouteRule, type VpnRouting} from '../../shared/vpnPlan';
import './vpnPreview.css';

export function VpnPreview(): JSX.Element {
  const [settings, setSettings] = useState(false);
  const [routing, setRouting] = useState<VpnRouting>(DEFAULT_ROUTING);
  const [ruleKind, setRuleKind] = useState<RouteRule['kind']>('domain');
  const [ruleValue, setRuleValue] = useState('');
  const [ruleAction, setRuleAction] = useState<RouteAction>('vpn');
  const [routeNotice, setRouteNotice] = useState('');
  const [expanded, setExpanded] = useState(true);
  const updateRouting = (draft: VpnRouting): boolean => {
    const checked=validateRouting(draft);
    if(!checked){setRouteNotice('Проверьте правило. Приложения доступны только в TUN, без путей и повторов.');return false;}
    setRouting(checked);setRouteNotice('');return true;
  };
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');
  const [profiles, setProfiles] = useState<PreviewProtocol[]>([]);
  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const inspect = (): void => {
    const field = input.current;
    if (!field) return;
    const result = inspectVpnLink(field.value);
    field.value = '';
    if (!result.ok) {
      setNotice('Формат не распознан или адрес неподдерживаемый.');
      return;
    }
    setSelected(profiles.length);
    setProfiles(previous => [...previous, result.protocol]);
    setAdding(false);
    setExpanded(true);
    setNotice('Формат распознан. Ключ не сохранён, соединение не проверялось.');
  };
  return <div className="page vpn-preview">
    <div className="vpn-title"><button className="btn vpn-icon" aria-label={settings?'Назад':'Настройки VPN'} onClick={()=>{setSettings(!settings);setAdding(false);}}>{settings?<ArrowLeft size={21}/>:<Settings2 size={21}/>}</button><h1>VPN</h1><button className="btn vpn-icon" aria-label="Добавить профиль" disabled={settings||profiles.length>=12} aria-expanded={adding} onClick={()=>{setAdding(!adding);setNotice('');}}><Plus size={21}/></button></div>
    {settings ? <section className="vpn-section">
      <h2>Настройки</h2>
      <p className="muted small">Черновик правил. Не влияет на сеть Windows.</p>
      <fieldset><legend>Режим подключения</legend>
        <label><input type="radio" name="vpn-mode" checked={routing.mode==='tun'} onChange={()=>{updateRouting({...routing, mode:'tun'});}}/> TUN</label>
        <label><input type="radio" name="vpn-mode" checked={routing.mode==='proxy'} onChange={()=>{if(updateRouting({...routing, mode:'proxy'}))setRuleKind('domain');}}/> Системный прокси</label>
      </fieldset>
      <label className="vpn-setting">Остальной трафик
        <select aria-label="Остальной трафик" value={routing.defaultAction} onChange={e=>updateRouting({...routing,defaultAction:e.target.value==='vpn'?'vpn':'direct'})}><option value="direct">Напрямую</option><option value="vpn">Через VPN</option></select>
      </label>
      <h2>Правила</h2>
      <p className="muted small">Первое подходящее правило имеет приоритет.</p>
      {routing.rules.map((rule,i)=><div className="vpn-server" key={rule.kind+rule.value}><span><b>{rule.value}</b><small>{rule.kind==='app'?'Приложение':'Домен и поддомены'} · {rule.action==='vpn'?'VPN':rule.action==='block'?'Блокировать':'Напрямую'}</small></span><button className="btn vpn-icon" aria-label={'Удалить правило '+(i+1)} onClick={()=>updateRouting({...routing,rules:routing.rules.filter((_,k)=>i!==k)})}><Trash2 size={16}/></button></div>)}
      <form className="vpn-route-form" onSubmit={e=>{e.preventDefault();if(updateRouting({...routing,rules:[...routing.rules,{kind:ruleKind,value:ruleValue,action:ruleAction}]}))setRuleValue('');}}>
        <label>Тип<select aria-label="Тип" value={ruleKind} onChange={e=>{setRuleKind(e.target.value==='app'?'app':'domain');setRuleValue('');}}><option value="domain">Домен</option><option value="app" disabled={routing.mode!=='tun'}>Приложение (TUN)</option></select></label>
        <label>{ruleKind==='app'?'Имя EXE':'Домен'}<input aria-label={ruleKind==='app'?'Имя EXE':'Домен'} value={ruleValue} onChange={e=>setRuleValue(e.target.value)} maxLength={253} placeholder={ruleKind==='app'?'game.exe':'example.com'}/></label>
        <label>Направление<select aria-label="Направление" value={ruleAction} onChange={e=>setRuleAction(e.target.value==='direct'?'direct':e.target.value==='block'?'block':'vpn')}><option value="vpn">Через VPN</option><option value="direct">Напрямую</option><option value="block">Блокировать</option></select></label>
        <button className="btn" type="submit" disabled={!ruleValue||routing.rules.length>=64}>Добавить правило</button>
      </form>
      {routeNotice&&<p role="status">{routeNotice}</p>}
      <p className="muted small">Правила не сохраняются и не применяются до проверки сетевого ядра.</p>
    </section> : <>
      {adding && <form className="vpn-form" onSubmit={e=>{e.preventDefault();inspect();}}>
        <label htmlFor="vpn-link-preview">Ссылка для проверки формата</label>
        <input ref={input} id="vpn-link-preview" type="password" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={8192} placeholder="Вставьте ссылку" />
        <p className="muted small">Ссылка проверяется только локально и сразу удаляется из поля.</p>
        <button type="submit" className="btn primary" disabled={profiles.length>=12}>Проверить формат</button>
      </form>}
      <div className="vpn-connect"><button disabled aria-label="Подключение пока недоступно"><Power size={44} strokeWidth={1.5}/></button><h2>Не подключено</h2><p className="muted small">Сетевое ядро ещё не подключено</p></div>
      <button className="vpn-profile" onClick={()=>{if(profiles.length)setExpanded(!expanded);else{setAdding(!adding);setNotice('');}}} aria-expanded={profiles.length?expanded:adding}>
        <ShieldCheck size={24}/><span><b>{profiles.length?'Профиль '+(selected+1):'Добавить профиль'}</b><small>{profiles.length?profiles[selected]+' · '+profiles.length+' проф.':'Подписка или ссылка'}</small></span>{profiles.length?<ChevronDown size={18}/>:<Plus size={18}/>}
      </button>
      {profiles.length>0&&expanded&&<section className="vpn-section vpn-server-list" aria-label="Профили">
        {profiles.map((protocol,i)=>
          <div className="vpn-server" key={i}><button aria-pressed={selected===i} onClick={()=>setSelected(i)}><span><b>Профиль {i+1}</b><small>{protocol} · не проверен</small></span><ChevronRight size={17}/></button><button className="btn vpn-icon" aria-label={'Удалить профиль '+(i+1)} onClick={()=>{setProfiles(old=>old.filter((_,k)=>k!==i));setSelected(0);setNotice('');}}><Trash2 size={17}/></button></div>)}
      </section>}
      {notice && <p className="vpn-notice" role="status">{notice}</p>}
      <p className="muted small vpn-disclaimer">Предпросмотр · без изменения сети и хранения ключей</p>
    </>}
  </div>;
}
