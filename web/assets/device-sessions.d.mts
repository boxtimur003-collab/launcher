export type PermissionState = 'granted'|'denied'|'prompt'|'notGranted'|'unknown';
export type CoarseDevice = {platform:string;browser:string;surface:'app'|'web'};
export const SESSION_HEARTBEAT_MS:number, SESSION_RECENT_MS:number, SESSION_DISPLAY_MS:number, ACTIVITY_TTL_MS:number;
export function coarseDevice(ua:unknown,surface?:'app'|'web',nativePlatform?:string):CoarseDevice;
export function normalizePermission(value:unknown):PermissionState;
export function permissionLabel(value:unknown):string;
export function inspectPermissions(navigatorObject?:Navigator):Promise<{mic:PermissionState;cam:PermissionState}>;
export function activityLabel(at:unknown,now?:number,connected?:boolean):string;
export function activityOnline(at:unknown,now?:number):boolean;
export type DeviceRow=CoarseDevice&{name:string;foreground:boolean;at:number;mic:PermissionState;cam:PermissionState};
export function cleanSession(value:unknown,now?:number):DeviceRow|null;
export function sessionActivityLabel(row:DeviceRow|null|undefined,now?:number):string;
export function canPromptSession(row:DeviceRow|null|undefined,now?:number):boolean;
export interface DiagnosticTransport {
 timestamp():unknown;
 write(sid:string,row:Omit<DeviceRow,'at'>&{at:unknown}):Promise<unknown>;
 touchActivity():Promise<unknown>;
 watchPrompt(sid:string,fn:(v:unknown)=>void):()=>void;
 watchConnection(fn:(connected:boolean)=>void):()=>void;
 registerDisconnect(sid:string):Promise<unknown>;
 dismiss(sid:string):Promise<unknown>;
 remove(sid:string):Promise<unknown>;
}
export function startDeviceSession(options:{name:string;device:CoarseDevice;transport:DiagnosticTransport;readPermissions?:()=>Promise<{mic:PermissionState;cam:PermissionState}>;onPrompt?:(sid:string|null)=>void;now?:()=>number;publishActivity?:boolean}):{sid:string;refresh():void;dismiss():Promise<unknown>;stop():void};
export function diagnosticLeaseUntil(value:unknown,now?:number):number;
export function watchDiagnosticLease(subscribe:(next:(value:unknown)=>void,failed:()=>void)=>()=>void,notify:(enabled:boolean)=>void,now?:()=>number):()=>void;
