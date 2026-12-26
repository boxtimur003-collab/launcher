import { ShieldAlert } from 'lucide-react';
import { MEDIA_ADMIN_LABELS,MEDIA_ADMIN_WAITING,ordinaryMediaAdminOwner,ordinaryMediaTargetEligible,type OrdinaryMediaOwner,type OrdinaryMediaTarget } from '../../../web/assets/ordinary-media-admin.mjs';
type Target=NonNullable<OrdinaryMediaTarget>&{name?:string;email?:string};
/** Read-only status, not a local policy editor. No capability backend or VPN imported. */
export function MediaAdminStatus({owner,target,onClose}:{owner:OrdinaryMediaOwner;target?:Target;onClose?:()=>void}):JSX.Element|null{
 if(!ordinaryMediaAdminOwner(owner)||target&&!ordinaryMediaTargetEligible(owner,target))return null;
 return <section className="account-panel" aria-label="Ограничения функций">
   <div className="account-head"><b><ShieldAlert size={18} aria-hidden="true"/> {target?`Функции: ${target.name||target.email||target.uid}`:'Ограничения функций'}</b>
    {target&&onClose?<button type="button" onClick={onClose}>Закрыть</button>:<small>Ожидает проверки</small>}</div>
   {target&&<small>UID: {target.uid}</small>}
   <p role="status">{MEDIA_ADMIN_WAITING}</p>
   <div className="account-list">{MEDIA_ADMIN_LABELS.map(label=><div key={label} className="account-row"><div><b>{label}</b></div><small>Не подтверждено</small></div>)}</div>
 </section>;
}
