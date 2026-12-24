import test from 'node:test';
import assert from 'node:assert/strict';
import {addDownloadEvent,downloadInstanceId,normalizePercent,updateTransfer,RECENT_DOWNLOAD_LIMIT,type DownloadRecord} from '../src/shared/downloadCenter';
import type {ProgressEvent,UpdateState} from '../src/shared/types';
const event=(key:string,status:ProgressEvent['status'],percent:number|null):ProgressEvent=>({key,scope:'create',title:'Game',message:'Downloading',status,percent});
test('recent progress bounded, unknown not stale',()=>{
 let r=addDownloadEvent([],event('a','running',10),100);r=addDownloadEvent(r,event('a','running',null),200);assert.equal(r[0]!.percent,null);r=addDownloadEvent(r,event('a','done',100),300);r=addDownloadEvent(r,event('a','running',15),400);assert.equal(r.length,2);
 for(let i=0;i<50;i++)r=addDownloadEvent(r,event('recent'+i,'done',100),i+500);
 assert.equal(r.filter(x=>x.status==='done').length,RECENT_DOWNLOAD_LIMIT);assert.equal(r.filter(x=>x.status==='running').length,1);
});
test('only measured updater data and known instance ids',()=>{
 const s:UpdateState={status:'downloading',version:'1.2',percent:25,manual:false,message:null};
 assert.equal(updateTransfer(s),null);assert.deepEqual(updateTransfer({...s,transferred:25,total:100,bytesPerSecond:10}),{transferred:25,total:100,speed:10,etaSeconds:8});
 assert.equal(normalizePercent(NaN),null);assert.equal(downloadInstanceId({key:'create:a'},['a']),'a');assert.equal(downloadInstanceId({key:'import:a'},['a']),null);
});
