import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {openReadOnlyAssistantModel} from '../src/main/assistantReadOnlyModel';
const digest=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
const controller=()=>new AbortController();
const CHUNK=1024*1024;
const bytes=Buffer.alloc(4*CHUNK,7);bytes.write('GGUF',0,'ascii');
const signal=()=>controller().signal;
/** Windows hosted temp may be a non-system drive: exact production policy
 * refuses that volume. Native manual QA has an explicit synthetic anchor. */
const wrongVolume=process.platform==='win32'&&path.parse(os.tmpdir()).root.toLowerCase()!==path.parse(process.env.SystemRoot??'').root.toLowerCase();
async function fixture(fn:(root:string,file:string)=>Promise<void>){const root=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'assistant-readonly-test-')),file=path.join(root,'model.gguf');try{await fs.writeFile(file,bytes,{flag:'wx'});await fn(root,file);}finally{await fs.rm(root,{recursive:true,force:true});}}
test('manual source exact canonical ordinary read-only descriptor, complete authenticated delivery, repeat and no content/identity mutation',{skip:wrongVolume},()=>fixture(async(root,file)=>{
 const before=await fs.lstat(file,{bigint:true});
 for(let i=0;i<2;i++){
  const owned=await openReadOnlyAssistantModel(file,bytes.length,digest(bytes),signal());try{
   await assert.rejects(owned.assertFullyServed());const stream=await owned.openStream(signal());await assert.rejects(owned.openStream(signal()));const chunks:Buffer[]=[];for await(const chunk of stream)chunks.push(Buffer.from(chunk));assert.deepEqual(Buffer.concat(chunks),bytes);await owned.assertFullyServed();
  }finally{await owned.close();await owned.close();}await assert.rejects(owned.assertCurrent());
 }
 const after=await fs.lstat(file,{bigint:true});assert.deepEqual([after.dev,after.ino,after.size,after.mtimeNs,after.ctimeNs,after.nlink],[before.dev,before.ino,before.size,before.mtimeNs,before.ctimeNs,before.nlink]);assert.equal(digest(await fs.readFile(file)),digest(bytes));assert.deepEqual(await fs.readdir(root),['model.gguf']);
}));
test('wrong digest, hard link and reparse parent refused without model writes',{skip:wrongVolume},()=>fixture(async(root,file)=>{
 await assert.rejects(openReadOnlyAssistantModel(file,bytes.length,'0'.repeat(64),signal()),/Контрольная сумма/);
 const alias=path.join(root,'alias.gguf');await fs.link(file,alias);await assert.rejects(openReadOnlyAssistantModel(file,bytes.length,digest(bytes),signal()));await fs.unlink(alias);
 const dir=path.join(root,'alias-dir');await fs.symlink(root,dir,process.platform==='win32'?'junction':'dir');await assert.rejects(openReadOnlyAssistantModel(path.join(dir,'model.gguf'),bytes.length,digest(bytes),signal()));assert.deepEqual(await fs.readFile(file),bytes);
}));
test('post-verification source replacement or in-place mutation cannot serve a changed chunk',{skip:wrongVolume},()=>fixture(async(root,file)=>{
 const first=await openReadOnlyAssistantModel(file,bytes.length,digest(bytes),signal());try{
  const moved=path.join(root,'old.gguf');
  await fs.rename(file,moved);await fs.writeFile(file,bytes,{flag:'wx'});await assert.rejects(first.openStream(signal()));
 }finally{await first.close();}
 const second=await openReadOnlyAssistantModel(file,bytes.length,digest(bytes),signal());try{
  const stream=await second.openStream(signal()),it=stream[Symbol.asyncIterator]();const head=await it.next();assert(!head.done);assert.deepEqual(Buffer.from(head.value),bytes.subarray(0,CHUNK));
  const writer=await fs.open(file,'r+');try{await writer.write(Buffer.from([33]),0,1,3*CHUNK);}finally{await writer.close();}
  const received:Buffer[]=[Buffer.from(head.value)];await assert.rejects(async()=>{for(;;){const next=await it.next();if(next.done)break;received.push(Buffer.from(next.value));}});
  const actual=Buffer.concat(received);assert.deepEqual(actual,bytes.subarray(0,actual.length));assert(actual.length<bytes.length);await assert.rejects(second.assertFullyServed());
 }finally{await second.close();}
}));
test('stop before and during read-only delivery closes descriptor, preserves exact model and permits new owned run',{skip:wrongVolume},()=>fixture(async(_,file)=>{
 const pre=controller();pre.abort();await assert.rejects(openReadOnlyAssistantModel(file,bytes.length,digest(bytes),pre.signal),/остановлен/);
 const ctrl=controller(),owned=await openReadOnlyAssistantModel(file,bytes.length,digest(bytes),ctrl.signal);try{
  const stream=await owned.openStream(ctrl.signal),it=stream[Symbol.asyncIterator]();assert(!(await it.next()).done);ctrl.abort();await assert.rejects(async()=>{for(;;){const next=await it.next();if(next.done)break;}});
 }finally{await owned.close();}
 assert.equal(digest(await fs.readFile(file)),digest(bytes));const next=await openReadOnlyAssistantModel(file,bytes.length,digest(bytes),signal());await next.close();
}));
test('Windows production refuses a source on an unproven non-system volume',{skip:!wrongVolume},()=>fixture(async(_,file)=>{
 await assert.rejects(openReadOnlyAssistantModel(file,bytes.length,digest(bytes),signal()),/системном диске/);assert.deepEqual(await fs.readFile(file),bytes);
}));
