import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {addDownloadEvent, type DownloadRecord} from '../src/shared/downloadCenter';
import type {ProgressEvent} from '../src/shared/types';

const source=(p:string)=>readFileSync(p,'utf8');

test('Prism finishes by each folder key instead of matching duplicated display names',()=>{
 const prism=source('src/main/prism.ts');
 const core=prism.slice(prism.indexOf('export async function importPrism('),prism.indexOf('export async function importExternal('));
 assert.ok(core.length>0);
 assert.match(core,/const key = `import:\$\{cand\.dirName\}`/);
 assert.match(core,/result\.updated\.push\(cand\.name\);\s*report\(cand\.name, key, 'Импортирован', 100, 'done'\)/);
 assert.match(core,/result\.imported\.push\(cand\.name\);\s*report\(cand\.name, key, 'Импортирован', 100, 'done'\)/);
 assert.match(core,/result\.failed\.push\(\{ name: cand\.name, error: msg \}\);\s*report\(cand\.name, key, msg, null, 'error'\)/);
 assert.match(core,/report\(cand\.name, key, w, null, 'warning'\);\s*continue/);
 const ipc=source('src/main/ipc.ts');
 const handler=ipc.slice(ipc.indexOf("handle('prism:importAll'"),ipc.indexOf("'modrinth:search'"));
 assert.ok(handler.length>0);
 assert.match(handler,/if \(status === 'done' \|\| status === 'error'\) \{\s*finish\('import', key, title, message, status\);\s*return;/);
 assert.doesNotMatch(handler,/result\.(?:failed\.find|imported\.includes|updated\.includes)/);
});

test('download centre preserves independent outcomes for identical visible Prism names',()=>{
 const event=(key:string,status:ProgressEvent['status']):ProgressEvent=>({key,scope:'import',title:'Импорт: Одинаковая сборка',message:status,status,percent:status==='done'?100:null});
 let records:DownloadRecord[]=[];
 for(const [i,e] of [event('import:valid','running'),event('import:valid','done'),event('import:invalid','warning'),event('import:failed','running'),event('import:failed','error')].entries())
  records=addDownloadEvent(records,e,i+1);
 assert.equal(records.length,3);
 assert.equal(records.find(x=>x.key==='import:valid')?.status,'done');
 assert.equal(records.find(x=>x.key==='import:invalid')?.status,'warning');
 assert.equal(records.find(x=>x.key==='import:failed')?.status,'error');
 assert.equal(records.filter(x=>x.status==='running').length,0);
});
