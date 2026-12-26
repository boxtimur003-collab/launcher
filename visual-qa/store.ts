import {useSyncExternalStore} from 'react';
const instances=[{id:'fabric1201',name:'QA Fabric',mcVersion:'1.20.1',loader:'fabric',loaderVersion:'0.16.0'}, {id:'forge1201',name:'QA Forge',mcVersion:'1.20.1',loader:'forge',loaderVersion:'47.4.0'}, {id:'neo1211',name:'QA NeoForge',mcVersion:'1.21.1',loader:'neoforge',loaderVersion:'21.1.0'}];
let id=instances[0].id;const listeners=new Set<()=>void>();const running=new Set<string>();
const subscribe=(l:()=>void)=>{listeners.add(l);return ()=>{listeners.delete(l);}};
export function useLauncher(){const selectedId=useSyncExternalStore(subscribe,()=>id);return {selectedId,selected:instances.find(i=>i.id===selectedId),instances,running,select:(next:string)=>{id=next;listeners.forEach(l=>l());},toast:()=>{},refresh:async()=>{}};}
