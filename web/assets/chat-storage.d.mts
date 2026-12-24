export type ChatScope = {type:'dm';chatId:string}|{type:'group';groupId:string;channelId:string};
export type StorageKind='voice'|'circle'|'media'|'file';
export const VPS_CLIENT_PILOT:boolean;
export const VPS_ORIGIN:string;
export function isVpsId(id:string):boolean;
export function enabledConfig(snap:{metadata?:{fromCache:boolean;hasPendingWrites?:boolean};exists():boolean;data():unknown}):boolean;
export function createChatStorage(getUser:()=>{uid:string;getIdToken():Promise<string>}|null,fetcher?:typeof fetch,pilot?:boolean):{
 upload(blob:Blob,kind:StorageKind,name:string,scope:ChatScope):Promise<string>;
 download(id:string,kind:StorageKind,signal?:AbortSignal):Promise<{blob:Blob;mime:string;size:number}>;
};
