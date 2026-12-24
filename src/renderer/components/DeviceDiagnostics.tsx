import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { onDisconnect, onValue, ref, remove, serverTimestamp, set } from 'firebase/database';
import { Camera, Mic, ShieldCheck } from 'lucide-react';
import { coarseDevice, inspectPermissions, permissionLabel, startDeviceSession, type PermissionState } from '../../../web/assets/device-sessions.mjs';
import { rtdb } from '../social/firebase';
import { useSocial } from '../social/SocialProvider';
import { useVoice } from '../social/VoiceProvider';
import { presenceNow } from '../social/presenceClock';
import { useLauncher } from '../store';
import './device-diagnostics.css';

type AndroidPermissions = { mic: boolean; camera: boolean };
const native = registerPlugin<{
  permissionOverview(): Promise<AndroidPermissions>;
  requestFeaturePermission(o: { feature: 'mic' | 'camera' }): Promise<AndroidPermissions>;
}>('Timor');
const android = (): boolean => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

async function permissionStatus(): Promise<{mic: PermissionState; cam: PermissionState}> {
  if (!android()) return inspectPermissions();
  try {
    const p = await native.permissionOverview();
    return {mic: p.mic ? 'granted' : 'notGranted', cam: p.camera ? 'granted' : 'notGranted'};
  } catch { return {mic: 'unknown', cam: 'unknown'}; }
}
async function requestPermission(kind: 'mic' | 'camera'): Promise<void> {
  if (android()) {
    await native.requestFeaturePermission({feature:kind});
    return;
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio:kind==='mic', video:kind==='camera' });
  stream.getTracks().forEach(track=>track.stop());
}

/** Publishes a single ephemeral session status. Never records audio/video by itself. */
export function DeviceDiagnostics({ blocked = false }: { blocked?: boolean }): JSX.Element | null {
  const S=useSocial(), V=useVoice(), L=useLauncher();
  const me=S.status==='ready'&&S.diagnosticsEnabled?S.uid:null;
  const hideActivity=L.settings?.ownerHidden===true;
  const session=useRef<ReturnType<typeof startDeviceSession>|null>(null);
  const [ask,setAsk]=useState<string|null>(null);
  const [state,setState]=useState<{mic:PermissionState;cam:PermissionState}>({mic:'unknown',cam:'unknown'});
  const [busy,setBusy]=useState(false),[note,setNote]=useState('');
  useEffect(()=>{
    setAsk(null);if(!me)return;
    const diagnostic=(sid:string)=>ref(rtdb,`diagSessions/${me}/${sid}`);
    const prompt=(sid:string)=>ref(rtdb,`diagAskSessions/${me}/${sid}`);
    if(hideActivity)void remove(ref(rtdb,`lastActive/${me}`)).catch(()=>undefined);
    const controller=startDeviceSession({
      name:S.name,
      device:coarseDevice(navigator.userAgent,'app',Capacitor.getPlatform()),
      readPermissions:permissionStatus,
      now:presenceNow,
      publishActivity:!hideActivity,
      onPrompt:setAsk,
      transport:{
        timestamp:serverTimestamp,
        write:(sid,row)=>set(diagnostic(sid),row),
        touchActivity:()=>set(ref(rtdb,`lastActive/${me}`),serverTimestamp()),
        watchPrompt:(sid,cb)=>onValue(prompt(sid),snap=>cb(snap.val()),()=>cb(null)),
        watchConnection:cb=>onValue(ref(rtdb,'.info/connected'),snap=>cb(snap.val()===true),()=>cb(false)),
        registerDisconnect:sid=>Promise.all([onDisconnect(diagnostic(sid)).remove(),onDisconnect(prompt(sid)).remove()]),
        dismiss:sid=>remove(prompt(sid)),
        remove:sid=>Promise.allSettled([remove(diagnostic(sid)),remove(prompt(sid))]),
      },
    });
    session.current=controller;
    return()=>{session.current=null;controller.stop()};
  },[me,S.name,hideActivity]);
  useEffect(()=>{
    if(!ask)return;let active=true;
    setNote('');void permissionStatus().then(value=>{if(active)setState(value)});
    return()=>{active=false;};
  },[ask]);
  const dismiss=():void=>{void session.current?.dismiss();setAsk(null);};
  const visible=!!ask&&!blocked&&!V.room&&!V.incoming.length;
  useEffect(()=>{
    if(!visible)return;
    const back=(e:Event):void=>{e.preventDefault();void session.current?.dismiss();setAsk(null);};
    window.addEventListener('timor-back',back);
    return()=>window.removeEventListener('timor-back',back);
  },[visible]);
  if(!visible)return null;
  const grant=async(kind:'mic'|'camera'):Promise<void>=>{
    setBusy(true);setNote('');
    try{
      await requestPermission(kind);const next=await permissionStatus();setState(next);
      if(next[kind==='mic'?'mic':'cam']!=='granted')setNote('Проверьте разрешение в настройках устройства.');
      session.current?.refresh();
    }catch{setNote('Доступ не предоставлен. Можно пропустить проверку.');}
    finally{setBusy(false);}
  };
  return createPortal(<div className="device-check-overlay">
    <section className="device-check-card" role="dialog" aria-modal="true" aria-labelledby="device-check-title">
      <header><ShieldCheck size={24} aria-hidden="true"/><h2 id="device-check-title">Проверка устройств</h2></header>
      <p>Администратор предложил проверить этот сеанс. Вы сами выбираете доступ, запись автоматически не начинается.</p>
      <div className="device-check-row"><Mic size={20} aria-hidden="true"/><span>Микрофон<small>{permissionLabel(state.mic)}</small></span><button type="button" disabled={busy||state.mic==='granted'} onClick={()=>void grant('mic')}>Разрешить</button></div>
      <div className="device-check-row"><Camera size={20} aria-hidden="true"/><span>Камера<small>{permissionLabel(state.cam)}</small></span><button type="button" disabled={busy||state.cam==='granted'} onClick={()=>void grant('camera')}>Разрешить</button></div>
      {note&&<small role="status">{note}</small>}
      <footer><button type="button" onClick={dismiss}>Не сейчас</button><button type="button" className="primary" onClick={dismiss}>Готово</button></footer>
    </section>
  </div>,document.body);
}
