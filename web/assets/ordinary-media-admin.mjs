/** Ordinary release presentation only. The signed per-user policy authority is
 * intentionally not bundled here, and this module cannot change any user's access. */
import {visualFeatureOwner} from './global-visual-features.mjs';
export const MEDIA_ADMIN_LABELS=Object.freeze(['Голосовые звонки','Камера / видеосвязь','Демонстрация экрана']);
export const MEDIA_ADMIN_WAITING='Ограничения звонков и видео для отдельных аккаунтов пока не действуют: серверное применение правил не проверено. Изменения не отправляются.';
const targetUidOk=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid)&&uid!=='timor-worker-v1';
export function ordinaryMediaAdminOwner(user){return visualFeatureOwner(user);}
export function ordinaryMediaTargetEligible(user,target){
 return ordinaryMediaAdminOwner(user)&&!!target&&targetUidOk(target.uid)&&target.uid!==user.uid&&target.protected===false&&target.disabled===false;
}
