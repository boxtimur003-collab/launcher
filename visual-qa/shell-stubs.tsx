import {useSyncExternalStore} from 'react';
const instance={id:'fixture-instance',name:'QA Fabric',loader:'fabric',mcVersion:'1.21.1',ramMb:2048};
const L={page:'home',selectedId:instance.id,instances:[instance],modal:null,detailsId:null,refresh:async()=>{throw Error('Fixture refresh forbidden');}};
export const useLauncher=()=>L;export const useVoice=()=>({room:null});
let social={status:'ready',uid:'synthetic-fixture-account'};const listeners=new Set<()=>void>();const subscribe=(l:()=>void)=>{listeners.add(l);return ()=>{listeners.delete(l)}};
export const useSocial=()=>useSyncExternalStore(subscribe,()=>social);export function setSyntheticSignedIn(signedIn:boolean){social=signedIn?{status:'ready',uid:'synthetic-fixture-account'}:{status:'signed-out',uid:''};listeners.forEach(l=>l());}
export function Titlebar(){return <header className="titlebar"><b>Timor Launcher · QA</b><span>Синтетическое устройство · без модели</span></header>}
export function Sidebar(){return <aside className="sidebar"><nav><button className="nav-item active">Тестовый экран</button></nav></aside>}
export function Home(){return <div className="page"><h1>Проверка локального помощника</h1><section className="card"><h2>QA Fabric 1.21.1</h2><p>Данные стенда. Настоящие аккаунты и файлы не используются.</p></section></div>}
const Stub=()=>null;export const UpdateBanner=Stub,ProgressDock=Stub,CreateInstanceModal=Stub,MinecraftNickPicker=Stub,Modal=Stub,PrismModal=Stub,MrpackModal=Stub,LauncherImportModal=Stub,InstanceModal=Stub,CrashModal=Stub,Library=Stub,Modrinth=Stub,SettingsPage=Stub,SkinEditor=Stub,CallPublisher=Stub,About=Stub,Friends=Stub,IncomingCall=Stub,DeviceDiagnostics=Stub,VoiceDock=Stub;
