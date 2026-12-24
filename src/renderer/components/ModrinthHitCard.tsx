import { Check, Download, Loader2, RefreshCw } from 'lucide-react';
import type { ModrinthHit } from '../../shared/types';

export function ModrinthHitCard({hit:h,installed,installing,disabled,onInstall}:{
  hit:ModrinthHit;installed:boolean;installing:boolean;disabled:boolean;onInstall:()=>void;
}):JSX.Element{
  return <li className={`card${installed?' is-installed':''}`}>
    {h.icon_url?<img src={h.icon_url} alt="" width={52} height={52}/>:<div className="noicon"/>}
    <div className="hit-text"><b>{h.title}</b><span>{h.description}</span><small>{h.author} · {h.downloads.toLocaleString('ru-RU')} загрузок</small></div>
    <div className="hit-actions">
      <span className={`badge-installed${installed?'':' is-placeholder'}`} aria-hidden={!installed} title={installed?'Уже скачано в этот инстанс':undefined}><Check size={12} aria-hidden="true"/> Установлено</span>
      <button className={`btn hit-action${installed?'':' primary'}`} type="button" disabled={disabled} onClick={onInstall}>
        {installing?<Loader2 size={16} className="spin"/>:installed?<RefreshCw size={16}/>:<Download size={16}/>}
        {installed?'Переустановить':'Установить'}
      </button>
    </div>
  </li>;
}
