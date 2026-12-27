import {useEffect,useSyncExternalStore} from 'react';
// All values and calls are synthetic. No real account, storage, IPC, or media API.
const fake={theme:'dark',style:'glass',accent:'green',javaPath:'',ramMb:4096,autoMods:true,instancesDir:'C:\\QA\\Instances',baseInstanceId:null,autoTransfer:false,transferParts:{controls:true,game:false,packs:false,servers:false},closeToTray:true,autostart:false,shareActivity:true,nickname:'QA_Player',nicknames:['QA_Player'],nicknameConfigured:true};
let settings={...fake},role={isAdmin:false,needsVerify:false};
const listeners=new Set<()=>void>();const emit=()=>listeners.forEach(f=>f()); const subscribe=(f:()=>void)=>{listeners.add(f);return()=>listeners.delete(f);};
export const qa={patches:[] as Record<string,unknown>[],counts:{javaDetect:0,pickJava:0,pickFolder:0,turnMount:0,accountMount:0},audioCalls:[] as [boolean,boolean][],role:(r:'ordinary'|'admin'|'verify')=>{role={isAdmin:r==='admin',needsVerify:r==='verify'};emit();}};
function theme(){document.documentElement.dataset.style=settings.style;document.documentElement.dataset.theme=settings.theme;document.documentElement.dataset.accent=settings.accent;}
// Match LauncherProvider: instance-array identity changes only when its state changes.
const fixtureInstances=Object.freeze([{id:'qa-build',name:'QA Fabric',loader:'fabric',mcVersion:'1.21.1'}]);
export function useLauncher(){const s=useSyncExternalStore(subscribe,()=>settings);return {settings:s,selectedId:'qa-build',refresh:async()=>{},instances:fixtureInstances,updateSettings:async(p:Record<string,unknown>)=>{qa.patches.push(p);settings={...settings,...p};theme();emit();return true;},toast:()=>{}};}
export function useTurn(){return useSyncExternalStore(subscribe,()=>role);}
export const useSocial=()=>({status:'ready',uid:'qa-fixture',name:'QA Player',logout:async()=>{}});
export const useProfile=()=>({about:'Синтетический профиль — не настоящий аккаунт'});
export const useOwner=()=>({styleOf:()=>null,setMyStyle:async()=> 'saved'});
export function Avatar(){return <div aria-hidden="true" style={{width:64,height:64,borderRadius:'50%',display:'grid',placeItems:'center',background:'var(--accent-soft)',color:'var(--accent)'}}>QA</div>}
export function ProfileModal({onClose}:{onClose:()=>void}){return <button onClick={onClose}>Закрыть QA</button>}
export function AccountManager(){useEffect(()=>{qa.counts.accountMount++},[]);return <p>QA: управление аккаунтами (без доступа к аккаунтам)</p>}
export function TurnSection(){useEffect(()=>{qa.counts.turnMount++},[]);const r=useTurn();return <p>{r.needsVerify?'QA: подтверждение почты':'QA: TURN, без сетевых запросов'}</p>}
export function GatePin(){return <p>QA: PIN (без доступа)</p>}
export function GlobalVisualSettings(){return <p>QA: видимость (без доступа)</p>}
export function OwnerSection(){return <p>QA: действия владельца (без доступа)</p>}
export function ConnectionSection(){return <p>QA: подключение (без сети)</p>}
export function SoundCheck(){return <button className="btn" type="button">QA: проверка звука (без микрофона)</button>}
export const autoMedia=()=>false,clearChatCache=async()=>{};
export const msgSoundOn=()=>false,playPing=()=>{},setMsgSound=()=>{};
let audioPrefs={mic:'',speaker:'',camera:''};
export const loadAudioPrefs=()=>audioPrefs,saveAudioPrefs=(p:typeof audioPrefs)=>{audioPrefs=p};
export const listAudioDevices=async(mic=false,cam=false)=>{qa.audioCalls.push([mic,cam]);return {mics:[{id:'qa-mic',label:'QA микрофон'}],speakers:[{id:'qa-speaker',label:'QA динамики'}],cameras:[{id:'qa-camera',label:'QA камера'}]}};
export const resolveDevice=(id:string)=>id,flipOn=()=>false,setFlipOn=()=>{};
export function initializeFixture(){theme();document.documentElement.dataset.motion='on';document.documentElement.dataset.scene='on';Object.assign(window,{__qa:qa,timor:{system:{totalMemMb:async()=>16384,pickJava:async()=>{qa.counts.pickJava++;return 'C:\\QA\\Java\\java.exe'},pickFolder:async()=>{qa.counts.pickFolder++;return 'C:\\QA\\NewInstances'}},java:{detect:async()=>{qa.counts.javaDetect++;return [{major:21,version:'21.0.11',path:'C:\\QA\\Java\\java.exe'}]}}}});}

// Additional native boundaries for the real mobile SettingsTab and Qwen Dock.
export const auth={currentUser:{emailVerified:false,email:'fixture@example.invalid'}};
export const cleanupUpdates=async()=>({freed:0}),installUpdate=async()=>{throw Error('QA install blocked')},openAccountsWebsite=async()=>{throw Error('QA external blocked')},latestApk=async()=>null;
let icon='default';export const getLauncherIcon=async()=>({id:icon}),setLauncherIcon=async(id:string)=>{icon=id;return{id}};
export const permissionOverview=async()=>({mic:false,camera:false,notifications:false,fullscreen:false,fullscreenRequired:false}),requestFeaturePermission=async()=>permissionOverview(),showIncomingCallPermissionSettings=async()=>{};
export function ProfileEdit({onClose}:{onClose:()=>void}){return <button onClick={onClose}>QA профиль</button>}
