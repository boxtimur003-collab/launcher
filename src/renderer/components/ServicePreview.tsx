import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { SettingSwitch } from './SettingSwitch';
import {
  SERVICE_PREVIEW_ICONS, SERVICE_PREVIEW_LABEL, SERVICE_PREVIEW_HINT, bindServicePreviewWheel,
  setServicePreviewEnabled, subscribeServicePreview, servicePreviewEnabled, unavailableServiceLabel,
} from '../../../web/assets/service-preview.mjs';
import '../../../web/assets/service-preview.css';

const useServicePreview = (): boolean => useSyncExternalStore(subscribeServicePreview,servicePreviewEnabled,()=>false);
export function ServicePreviewSetting(): JSX.Element {
  const enabled=useServicePreview();
  return <SettingSwitch label={SERVICE_PREVIEW_LABEL} hint={SERVICE_PREVIEW_HINT} checked={enabled} onChange={setServicePreviewEnabled}/>;
}
export function ServicePreview({nativeIcon}:{nativeIcon:ReactNode}):JSX.Element|null {
  const enabled=useServicePreview();
  const track=useRef<HTMLDivElement>(null);
  useEffect(()=>enabled?bindServicePreviewWheel(track.current):undefined,[enabled]);
  if(!enabled)return null;
  return <div className="service-preview-rail" role="group" aria-label="Макет панели сервисов">
    <div className="service-preview-track" ref={track}>
      <span className="service-preview-circle service-preview-native" aria-current="true" aria-label="Timor — текущие чаты" title="Timor — текущие чаты">{nativeIcon}</span>
      {SERVICE_PREVIEW_ICONS.map(service=><button type="button" className="service-preview-circle service-preview-placeholder"
        key={service.id} aria-disabled="true" aria-label={unavailableServiceLabel(service.name)}
        title={unavailableServiceLabel(service.name)}>
        {service.path?<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={service.path}/></svg>:<span aria-hidden="true">{service.mark}</span>}
      </button>)}
    </div>
  </div>;
}
