import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronRight, Plus, Power, Settings2, ShieldCheck, Trash2 } from 'lucide-react';
import {DEFAULT_ROUTING, validateRouting, type RouteAction, type RouteRule, type VpnRouting, type VpnProfileMeta} from '../../shared/vpnPlan';
import type {VpnSnapshot} from '../../shared/vpnLocalApi';
import './vpnPreview.css';

export function VpnPreview(): JSX.Element {
  const api=window.timor.vpn;
  const [busy,setBusy]=useState(false);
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
  const [profiles, setProfiles] = useState<VpnProfileMeta[]>([]);
  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(()=>{
    let live=true;
    if(api)void api.snapshot().then(s=>{if(live){setProfiles(s.profiles);setRouting(s.routing);}}).catch(()=>{if(live)setNotice('Хранилище VPN недоступно. Проверьте локальный доступ или удалите повреждённые данные в настройках.');});
    return()=>{live=false;};
  },[api]);
  const apply=(s:VpnSnapshot,index?:number):void=>{
    setProfiles(s.profiles);setRouting(s.routing);
    setSelected(previous=>Math.min(index??previous,Math.max(0,s.profiles.length-1)));
  };
  const action=async(task:()=>Promise<VpnSnapshot>,message:string,index?:number):Promise<boolean>=>{
    if(busy)return false;
    setBusy(true);setNotice('');
    try{apply(await task(),index);setNotice(message);return true;}
    catch{setNotice('Операция отменена или данные не прошли проверку.');return false;}
    finally{setBusy(false);}
  };
  const inspect=async():Promise<void>=>{
    const field=input.current;if(!field||!api||busy)return;
    const link=field.value;field.value='';
    if(!link){setNotice('Вставьте ссылку.');return;}
    // The string exists only during this one local masked-input IPC call, never in React state.
    if(await action(()=>api.add(link),'Профиль сохранён локально. Подключение не проверялось.',profiles.length)){setAdding(false);setExpanded(true);}
  };
  return <div className="page vpn-preview">
    <div className="vpn-title"><button className="btn vpn-icon" aria-label={settings?'Назад':'Настройки VPN'} disabled={busy} onClick={()=>{setSettings(!settings);setAdding(false);}}>{settings?<ArrowLeft size={21}/>:<Settings2 size={21}/>}</button><h1>VPN</h1><button className="btn vpn-icon" aria-label="Добавить профиль" disabled={!api||busy||settings||profiles.length>=12} aria-expanded={adding} onClick={()=>{setAdding(!adding);setNotice('');}}><Plus size={21}/></button></div>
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
      <button className="btn primary" disabled={!api||busy} onClick={()=>{if(api)void action(()=>api.routing(routing),'Правила сохранены локально. Сеть не изменена.');}}>Сохранить правила</button>
      <button className="btn danger" disabled={!api||busy} onClick={()=>{if(api)void action(()=>api.erase(),'Локальные профили и правила удалены.',0);}}>Удалить все профили и правила</button>
      <p className="muted small">Правила сохраняются защищённо. Пока не применяются к сети.</p>
      {notice&&<p role="status">{notice}</p>}
    </section> : <>
      {adding && <form className="vpn-form" onSubmit={e=>{e.preventDefault();void inspect();}}>
        <label htmlFor="vpn-link-preview">Ссылка на профиль или подписку</label>
        <input ref={input} id="vpn-link-preview" type="password" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={8192} placeholder="Вставьте ссылку" />
        <p className="muted small">Ссылка маскируется, сразу удаляется из поля и сохраняется только после локального подтверждения. Подписки пока не загружаются.</p>
        <button type="submit" className="btn primary" disabled={!api||busy||profiles.length>=12}>Сохранить профиль</button>
      </form>}
      <div className="vpn-connect"><button disabled aria-label="Подключение пока недоступно"><Power size={44} strokeWidth={1.5}/></button><h2>Не подключено</h2><p className="muted small">Подключение пока недоступно · проверка Windows TUN</p></div>
      <button className="vpn-profile" onClick={()=>{if(profiles.length)setExpanded(!expanded);else{setAdding(!adding);setNotice('');}}} aria-expanded={profiles.length?expanded:adding}>
        <ShieldCheck size={24}/><span><b>{profiles.length?'Профиль '+(selected+1):'Добавить профиль'}</b><small>{profiles.length?(profiles[selected]?.protocol??'')+' · '+profiles.length+' проф.':'Подписка или ссылка'}</small></span>{profiles.length?<ChevronDown size={18}/>:<Plus size={18}/>}
      </button>
      {profiles.length>0&&expanded&&<section className="vpn-section vpn-server-list" aria-label="Профили">
        {profiles.map((profile,i)=>
          <div className="vpn-server" key={profile.id}><button aria-pressed={selected===i} onClick={()=>setSelected(i)}><span><b>Профиль {i+1}</b><small>{profile.protocol} · {profile.protocol==='Подписка'?'не загружена':'не проверен'}</small></span><ChevronRight size={17}/></button><button className="btn vpn-icon" aria-label={'Удалить профиль '+(i+1)} disabled={busy||!api} onClick={()=>{if(api)void action(()=>api.remove(profile.id),'Профиль удалён.',0);}}><Trash2 size={17}/></button></div>)}
      </section>}
      {notice && <p className="vpn-notice" role="status">{notice}</p>}
      <p className="muted small vpn-disclaimer">Локальное зашифрованное хранилище · сеть не изменяется</p>
    </>}
  </div>;
}
