import {app,BrowserWindow,dialog,ipcMain,type IpcMainInvokeEvent} from 'electron';
import {pathToFileURL} from 'node:url';
import {LocalVpnSession} from './localSession';
import {makeWindowsVpnVault} from './windowsVault';
type ConsentAction='enable'|'add'|'remove'|'erase';
type ConsentFactory=(win:BrowserWindow,op:ConsentAction)=>Promise<boolean>;
const CHANNEL='vpn:local';
const TEXT:Record<ConsentAction,string>={
  enable:'Открыть локальные профили VPN на этом компьютере до закрытия приложения? Сетевые подключения ещё недоступны.',
  add:'Сохранить этот профиль в защищённом хранилище Windows? Ссылка не будет отправлена в сеть.',
  remove:'Удалить выбранный профиль VPN с этого компьютера?',
  erase:'Удалить все сохранённые профили и локальные правила VPN с этого компьютера?',
};
async function localConsent(win:BrowserWindow,op:ConsentAction):Promise<boolean>{
  const response=await dialog.showMessageBox(win,{type:'question',title:'VPN · локальное хранилище',message:TEXT[op],buttons:['Отмена','Подтвердить'],defaultId:0,cancelId:0,noLink:true});
  return response.response===1;
}
/** Separate narrow guard, never shared logging IPC handler. QA may inject a consent fixture only from its isolated main entry. */
export function registerLocalVpnIpc(getWin:()=>BrowserWindow|null,rendererFile:string,confirm:ConsentFactory=localConsent):{trackWindow(win:BrowserWindow):void;revoke():void}{
  const session=new LocalVpnSession(makeWindowsVpnVault),expected=pathToFileURL(rendererFile).href;
  const valid=(e:IpcMainInvokeEvent,win:BrowserWindow|null):boolean=>{
    try{
      const frame=e.senderFrame;
      return process.platform==='win32'&&app.isPackaged&&!!win&&!win.isDestroyed()&&
        win===getWin()&&e.sender===win.webContents&&!e.sender.isDestroyed()&&
        !!frame&&frame===win.webContents.mainFrame&&frame.url===expected&&e.sender.getURL()===expected;
    }catch{return false;}
  };
  if(process.platform==='win32'&&app.isPackaged)ipcMain.handle(CHANNEL,(e,...args:unknown[])=>{
    const win=getWin();
    if(!win||args.length!==1||!valid(e,win))return {ok:false,error:'Локальный VPN недоступен.'};
    return session.handle(args[0],{id:e.sender.id,trusted:()=>valid(e,win),confirm:op=>confirm(win,op)});
  });
  const revoke=()=>session.revoke();
  app.on('before-quit',revoke);
  return {revoke,trackWindow(win){
    win.webContents.on('did-start-navigation',details=>{if(details.isMainFrame)revoke();});
    win.webContents.on('render-process-gone',revoke);
    win.on('closed',revoke);
  }};
}
