import {useId,useState} from 'react';
import {Check,ChevronDown,Plus,Trash2,User} from 'lucide-react';
import {Dropdown} from './Dropdown';
import {useLauncher} from '../store';
import {isMinecraftNick,MINECRAFT_NICK_MAX,MINECRAFT_NICK_HINT} from '../../shared/minecraftNick';
export function MinecraftNickPicker({onDone}:{onDone?:()=>void}):JSX.Element|null {
 const L=useLauncher(), s=L.settings;
 const [name,setName]=useState(''),[busy,setBusy]=useState(false), inputId=useId();
 if(!s)return null;
 const nick=name.trim(),valid=isMinecraftNick(nick);
 const run=async(patch:{nickname?:string;nicknames?:string[]},done?:()=>void)=>{setBusy(true);try{if(await L.updateSettings(patch))done?.();}finally{setBusy(false);}};
 return <div className="minecraft-nicks">
 <div className="mc-nick-current"><User size={18}/><div><small className="muted">Текущий ник Minecraft</small><strong title={s.nicknameConfigured?s.nickname:undefined}>{s.nicknameConfigured?s.nickname:'Не выбран'}</strong></div><span className="mc-nick-current-badge">{s.nicknameConfigured?'Выбран':'Требуется выбор'}</span></div>
 <ul className="mc-nick-list" aria-label="Сохранённые ники Minecraft">{s.nicknames.map(n=><li key={n} className="mc-nick-row">
 <button type="button" className={'mc-nick-select'+(s.nickname===n?' active':'')} aria-pressed={s.nickname===n} disabled={busy} onClick={()=>{if(n===s.nickname)onDone?.();else void run({nickname:n},onDone);}}><span title={n}>{n}</span>{s.nickname===n&&<Check size={16}/>}</button>
 {n!==s.nickname&&<button type="button" className="icon-btn danger" title={'Удалить '+n} aria-label={'Удалить ник Minecraft '+n} disabled={busy} onClick={()=>void run({nicknames:s.nicknames.filter(x=>x!==n)})}><Trash2 size={15}/></button>}
 </li>)}</ul>
 <label className="mc-nick-label" htmlFor={inputId}>Добавить игровой ник</label><form className="mc-nick-form" onSubmit={e=>{e.preventDefault();if(!valid||busy)return;void run({nickname:nick,nicknames:[...s.nicknames,nick]},()=>{setName('');onDone?.();});}}>
 <input id={inputId} placeholder="Например, Steve" maxLength={MINECRAFT_NICK_MAX} value={name} aria-describedby={inputId+'-hint'} aria-invalid={Boolean(name&&!valid)} autoComplete="off" spellCheck={false} onChange={e=>setName(e.target.value)}/>
 <button className="btn primary" type="submit" disabled={!valid||busy}><Plus size={16}/>Добавить</button></form>
 <small id={inputId+'-hint'} className={'mc-nick-hint'+(name&&!valid?' error-text':' muted')}>{MINECRAFT_NICK_HINT}.</small>
 <p className="muted small">Этот ник используется при запуске Minecraft. Прогресс в мирах и на серверах может зависеть от него. Имя в чатах лаунчера не меняется.</p>
 </div>;
}
export function NickMenu():JSX.Element|null {
 const {settings:s}=useLauncher();if(!s)return null;
 return <Dropdown className="nick-button no-drag" label={s.nicknameConfigured?'Ник Minecraft: '+s.nickname:'Установить игровой ник'} trigger={<><User size={16}/><span className="mc-nick-trigger-text"><small>Minecraft</small><strong title={s.nicknameConfigured?s.nickname:undefined}>{s.nicknameConfigured?s.nickname:'Установить ник'}</strong></span><ChevronDown size={14}/></>}>{close=><MinecraftNickPicker onDone={close}/>}</Dropdown>;
}
