import {useState,useSyncExternalStore} from 'react';
import {Lightbulb,PanelsTopLeft} from 'lucide-react';
import {AdminBadge} from './AdminBadge';
import {SettingSwitch} from './SettingSwitch';
import {VISUAL_FEATURE_ROLLOUT_READY,visualFeatures,subscribeVisualFeatures,visualFeatureOwner,type VisualFeatureKey} from '../../../web/assets/global-visual-features.mjs';
export type VisualOwner={uid?:string;email?:string|null;emailVerified?:boolean}|null|undefined;
export function GlobalVisualControls({user,save}:{user:VisualOwner;save:(key:VisualFeatureKey,value:boolean)=>Promise<void>}):JSX.Element|null {
  const flags=useSyncExternalStore(subscribeVisualFeatures,visualFeatures,visualFeatures);
  const [busy,setBusy]=useState(false),[note,setNote]=useState('');
  if(!visualFeatureOwner(user))return null;
  const change=async(key:VisualFeatureKey,next:boolean):Promise<void>=>{
    if(!VISUAL_FEATURE_ROLLOUT_READY||busy||!flags.loaded||!flags.connected||!visualFeatureOwner(user))return;
    setBusy(true);setNote('Ожидаем подтверждение сервера…');
    try{await save(key,next);setNote('Настройка сохранена для всех.');}
    catch{setNote('Не удалось сохранить. Проверьте подключение и доступ.');}
    finally{setBusy(false);}
  };
  const disabled=!VISUAL_FEATURE_ROLLOUT_READY||busy||!flags.loaded||!flags.connected;
  return <section aria-label="Общее оформление"><h3 className="settings-admin-title">Общее оформление <AdminBadge/></h3>
    <p className="muted small">Общие настройки для Windows, Android и сайта. Не изменяют личные предпочтения движения.</p>
    <SettingSwitch icon={Lightbulb} label="Новогодняя гирлянда" hint="Только 1 декабря — 31 января; настройки движения сохраняются." checked={flags.holidayGarland} disabled={disabled} onChange={next=>void change('holidayGarland',next)}/>
    <SettingSwitch icon={PanelsTopLeft} label="Панель сервисов (макет)" hint="Только значки; внешние сервисы ещё недоступны." checked={flags.servicePreview} disabled={disabled} onChange={next=>void change('servicePreview',next)}/>
    {!VISUAL_FEATURE_ROLLOUT_READY?<p className="muted small" role="status">Управление недоступно до проверки правил сервера. Переключатели показывают значения по умолчанию, а не подтверждённые настройки для всех.</p>:!flags.loaded||!flags.connected?<p className="muted small" role="status">Нет подтверждённого подключения к общим настройкам. Изменения не отправляются.</p>:null}
    {note&&<p className="muted small" role="status">{note}</p>}
  </section>;
}
