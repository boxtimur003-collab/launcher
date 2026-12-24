import {contextBridge,ipcRenderer} from 'electron';
contextBridge.exposeInMainWorld('vpnQa',{request:(raw:unknown)=>ipcRenderer.invoke('vpn:local',raw)});
