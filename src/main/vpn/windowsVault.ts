import {ProtectedVpnVault,type ProtectedCipher} from './vault';
/** Lazily constructed, only after an eventual explicit local opt-in. No startup or Linux fallback. */
export async function makeWindowsVpnVault():Promise<ProtectedVpnVault>{
  if(process.platform!=='win32')throw new Error('VPN-хранилище доступно только в Windows.');
  const {app,safeStorage}=await import('electron');
  if(!app.isReady()||!await safeStorage.isAsyncEncryptionAvailable())throw new Error('Защищённое хранилище VPN недоступно.');
  const cipher:ProtectedCipher={
    available:()=>safeStorage.isAsyncEncryptionAvailable(),
    seal:value=>safeStorage.encryptStringAsync(value),
    unseal:async bytes=>(await safeStorage.decryptStringAsync(bytes)).result,
  };
  return new ProtectedVpnVault(app.getPath('userData'),cipher);
}
