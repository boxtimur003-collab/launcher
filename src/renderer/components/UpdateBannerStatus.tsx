import type { ReactNode } from 'react';
import { normalizePercent } from '../../shared/downloadCenter';
import type { UpdateState } from '../../shared/types';

/** Pure status strip: only real updater state, no independent timers or download actions. */
export function UpdateBannerStatus({ update, action }: {update:UpdateState; action?:ReactNode}): JSX.Element|null {
  const {status,version}=update;
  if(!['checking','available','downloading','ready','error'].includes(status))return null;
  const downloading=status==='downloading',ready=status==='ready',error=status==='error';
  const percent=normalizePercent(update.percent);
  const label=status==='checking'?'Проверяю обновления…':downloading
    ? version? `Скачивается версия ${version}` : 'Скачивается обновление'
    : ready ? version? `Версия ${version} скачана` : 'Обновление скачано'
      : error ? 'Не удалось обновить приложение'
        : version? `Доступна новая версия ${version}` : 'Доступно обновление';
  const detail=ready?'Локальный вход и данные не очищаются при обновлении.':error?update.message:null;
  return <section className="update-banner" data-status={status} aria-label="Обновление лаунчера">
    <div className="update-banner-label" role={error?'alert':'status'} title={detail?`${label}. ${detail}`:label}>
      <strong>{label}</strong>{detail&&<small>{detail}</small>}
    </div>
    {downloading&&<div className="update-banner-progress">
      <progress max={100} value={percent??undefined} aria-label="Скачивание обновления лаунчера"/>
      <span aria-hidden="true">{percent===null?'…':percent+'%'}</span>
    </div>}
    {action}
  </section>;
}
