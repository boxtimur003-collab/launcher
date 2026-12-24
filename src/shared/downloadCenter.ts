import type {ProgressEvent,UpdateState} from './types';
export const RECENT_DOWNLOAD_LIMIT=25;
export interface DownloadRecord extends ProgressEvent{runId:string;startedAt:number;updatedAt:number}
export function normalizePercent(value:unknown):number|null{return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100?Math.round(value):null}
export function addDownloadEvent(previous:DownloadRecord[],event:ProgressEvent,now:number):DownloadRecord[]{
 const match=previous.findIndex(r=>r.key===event.key&&r.status==='running');
 const repeated=event.status!=='running'&&match===-1?previous.findIndex(r=>r.key===event.key&&r.status===event.status&&now-r.updatedAt<1000):-1;
 const i=match!==-1?match:repeated,old=i===-1?undefined:previous[i];
 const next:DownloadRecord={...event,percent:event.status==='done'?100:normalizePercent(event.percent),runId:old?.runId??`${event.key}@${now}#${previous.length}`,startedAt:old?.startedAt??now,updatedAt:now};
 const rows=previous.filter((_,index)=>index!==i);rows.unshift(next);
 return [...rows.filter(r=>r.status==='running'),...rows.filter(r=>r.status!=='running').slice(0,RECENT_DOWNLOAD_LIMIT)];
}
export function updateTransfer(u:UpdateState):{transferred:number;total:number;speed:number|null;etaSeconds:number|null}|null{
 if(u.status!=='downloading')return null;const {transferred,total,bytesPerSecond}=u;
 if(typeof transferred!=='number'||typeof total!=='number'||!Number.isFinite(transferred)||!Number.isFinite(total)||transferred<0||total<=0||transferred>total)return null;
 const speed=typeof bytesPerSecond==='number'&&Number.isFinite(bytesPerSecond)&&bytesPerSecond>0?bytesPerSecond:null;
 return {transferred,total,speed,etaSeconds:speed?Math.ceil((total-transferred)/speed):null};
}
export function downloadInstanceId(record:Pick<ProgressEvent,'key'|'instanceId'>,existing:readonly string[]):string|null{
 if(record.instanceId&&existing.includes(record.instanceId))return record.instanceId;
 return existing.find(id=>record.key===`create:${id}`||record.key===`launch:${id}`||record.key===`update:${id}`)??null;
}
