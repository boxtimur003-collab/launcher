import path from 'node:path';
import {fileURLToPath} from 'node:url';
/** Stable identities rather than JavaScript wrapper object identity. Only exact packaged local file. */
export type GuardInfo={
  eligible:boolean;currentWindow:boolean;senderId:number;expectedSenderId:number;
  frame:{processId:number;routingId:number;hasParent:boolean;url:string}|null;
  main:{processId:number;routingId:number}|null;
  contentsUrl:string;
};
export type GuardFailure='ineligible'|'window'|'sender'|'frame'|'url';
function canonicalLocalWindowsFile(raw:string):string|null{
  try{
    if(!/^file:\/\/\//i.test(raw)||raw.includes('?')||raw.includes('#'))return null;
    const url=new URL(raw);
    if(url.protocol!=='file:'||url.host||url.username||url.password||url.search||url.hash)return null;
    const file=path.win32.normalize(fileURLToPath(url,{windows:true}));
    if(!/^[a-zA-Z]:\\/.test(file))return null;
    // Windows drive letter only is normalized. Do not equate different local files or asar entry casing.
    return file[0].toUpperCase()+file.slice(1);
  }catch{return null;}
}
export function localVpnGuard(input:GuardInfo,expectedUrl:string):GuardFailure|null{
  if(!input.eligible)return 'ineligible';
  if(!input.currentWindow)return 'window';
  if(input.senderId<0||input.senderId!==input.expectedSenderId)return 'sender';
  const frame=input.frame,main=input.main;
  if(!frame||!main||frame.hasParent||frame.processId!==main.processId||frame.routingId!==main.routingId)return 'frame';
  const expected=canonicalLocalWindowsFile(expectedUrl);
  return expected&&canonicalLocalWindowsFile(frame.url)===expected&&canonicalLocalWindowsFile(input.contentsUrl)===expected?null:'url';
}
