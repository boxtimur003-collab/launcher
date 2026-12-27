import {app,BrowserWindow,ipcMain,type IpcMainInvokeEvent} from 'electron';
import {pathToFileURL} from 'node:url';
import {lockedAccountVpnRequest} from './accountLock';
import {localVpnGuard,type GuardFailure} from './localGuard';
const CHANNEL='vpn:local';
const ACCOUNT_CHANNEL='vpn:account-boundary';

/** Current production IPC deliberately exposes no vault, consent dialog or provider.
 * Renderer Gate completion is not a trusted native Firebase account attestation. */
export function registerLocalVpnIpc(getWin:()=>BrowserWindow|null,rendererFile:string,qaGuardNote?:(reason:GuardFailure)=>void):{trackWindow(win:BrowserWindow):void;revoke():void}{
  const expected=pathToFileURL(rendererFile).href;
  let tracked:BrowserWindow|null=null;
  const valid=(e:Pick<IpcMainInvokeEvent,'sender'|'senderFrame'>,win:BrowserWindow|null):boolean=>{
    try{
      const frame=e.senderFrame,main=win?.webContents.mainFrame;
      const failure=localVpnGuard({
        eligible:process.platform==='win32'&&app.isPackaged&&!!win&&!win.isDestroyed()&&!e.sender.isDestroyed(),
        currentWindow:!!win&&win===getWin()&&win===tracked,senderId:e.sender.id,expectedSenderId:win?.webContents.id??-1,
        frame:frame?{processId:frame.processId,routingId:frame.routingId,hasParent:frame.parent!==null,url:frame.url}:null,
        main:main?{processId:main.processId,routingId:main.routingId}:null,contentsUrl:e.sender.getURL(),
      },expected);
      if(failure)qaGuardNote?.(failure);
      return failure===null;
    }catch{return false;}
  };
  // No usable session or decrypted data exists in production. Keep the synchronous
  // reset contract so existing logout / account-switch transitions can complete.
  // Never acknowledge "ready" solely from the renderer, even a legitimate frame.
  const revoke=()=>{};
  ipcMain.on(ACCOUNT_CHANNEL,(e,...args:unknown[])=>{
    let answer=false;
    try{
      const win=getWin();
      if(args.length===1&&args[0]==='reset'){
        if(process.platform!=='win32'||!app.isPackaged){revoke();answer=true;}
        else if(win&&valid(e,win)){revoke();answer=true;}
      }
    }catch{answer=false;}
    e.returnValue=answer;
  });
  if(process.platform==='win32'&&app.isPackaged)ipcMain.handle(CHANNEL,(e,...args:unknown[])=>{
    const win=getWin();
    if(!win||args.length!==1||!valid(e,win))return {ok:false,error:'Локальный VPN недоступен.'};
    return lockedAccountVpnRequest(args[0]);
  });
  app.on('before-quit',revoke);
  return {revoke,trackWindow(win){
    revoke();tracked=win;
    win.webContents.on('did-start-navigation',details=>{if(tracked===win&&details.isMainFrame)revoke();});
    win.webContents.on('render-process-gone',()=>{if(tracked===win)revoke();});
    win.on('closed',()=>{if(tracked===win){tracked=null;revoke();}});
  }};
}
