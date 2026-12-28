import {test,type TestContext} from 'node:test';
import {readFileSync,type BigIntStats} from 'node:fs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createAssistantTemp,verifyAssistantTemp,openVerifiedAssistantTemp,type AssistantTemp} from '../src/main/assistantTemp';
import type {CleanupHandleOps} from '../src/main/updateCleanup';
const bytes=Buffer.from('GGUFsynthetic-verified-bytes');const digest=createHash('sha256').update(bytes).digest('hex');
async function sandbox(fn:(root:string)=>Promise<void>){const root=await fs.mkdtemp(path.join(os.tmpdir(),'assistant-confined-test-'));try{await fn(root)}finally{await fs.rm(root,{recursive:true,force:true})}}
function mockOps(){let inspected=0,removed=0;const ops:CleanupHandleOps={async inspect(paths){inspected++;return await Promise.all(paths.map(async p=>({path:p,size:(await fs.stat(p)).size,fingerprint:'fixture'})));},async remove(files){removed++;for(const f of files)await fs.unlink(f.path);return files.map(()=>true);}};return {ops,counts:()=>({inspected,removed})};}
test('temporary inference root refuses a junction and leaves unrelated matching-name files untouched',()=>sandbox(async root=>{
 const outside=path.join(root,'unrelated');await fs.mkdir(outside);const sentinel=path.join(outside,'inference-123456');await fs.mkdir(sentinel);await fs.writeFile(path.join(sentinel,'keep'),'important');await fs.symlink(outside,path.join(root,'assistant-temp'),process.platform==='win32'?'junction':'dir');const mock=mockOps();await assert.rejects(createAssistantTemp(root,bytes.length,mock.ops),/Небезопасная/);assert.equal(await fs.readFile(path.join(sentinel,'keep'),'utf8'),'important');assert.deepEqual(mock.counts(),{inspected:0,removed:0});
}));
test('only captured ordinary temp is verified, served through same handle and disposed by native adapter',()=>sandbox(async root=>{
 const mock=mockOps(),temp=await createAssistantTemp(root,bytes.length,mock.ops);await temp.handle.writeFile(bytes);const verified=await verifyAssistantTemp(temp,bytes.length,digest,new AbortController().signal);const stream=await openVerifiedAssistantTemp(temp,verified,new AbortController().signal);const output:Buffer[]=[];for await(const chunk of stream)output.push(Buffer.from(chunk));assert.deepEqual(Buffer.concat(output),bytes);const sentinel=path.join(path.dirname(temp.path),'unrelated.txt');await fs.writeFile(sentinel,'keep');assert.equal(await temp.dispose(),true);assert.equal(await fs.readFile(sentinel,'utf8'),'keep');assert.deepEqual(mock.counts(),{inspected:1,removed:1});
}));
test('replaced temp pathname fails closed before deletion; changed verified content is never served',()=>sandbox(async root=>{
 const mock=mockOps(),temp=await createAssistantTemp(root,bytes.length,mock.ops);await temp.handle.writeFile(bytes);const verified=await verifyAssistantTemp(temp,bytes.length,digest,new AbortController().signal);await temp.handle.write(Buffer.from('X'),0,1,7);const emitted:Buffer[]=[];await assert.rejects(async()=>{const stream=await openVerifiedAssistantTemp(temp,verified,new AbortController().signal);for await(const chunk of stream)emitted.push(Buffer.from(chunk));},/изменился/);assert.equal(Buffer.concat(emitted).length,0);assert.equal(await temp.dispose(),false);assert.deepEqual(mock.counts(),{inspected:0,removed:0});
 const second=await createAssistantTemp(root,bytes.length,mock.ops);await second.handle.writeFile(bytes);const moved=second.path+'.moved';await fs.rename(second.path,moved);await fs.writeFile(second.path,'untouched replacement');assert.equal(await second.dispose(),false);assert.equal(await fs.readFile(second.path,'utf8'),'untouched replacement');assert.deepEqual(mock.counts(),{inspected:0,removed:0});
}));
// Windows may not publish changed timestamps while a writer is open. Keep both
// handle and pathname stamps exactly as captured while the real bytes still change.
function sameStamp(t:TestContext,temp:AssistantTemp,stamp:BigIntStats){
 const lstat=fs.lstat.bind(fs);
 t.mock.method(fs,'lstat',async(p:Parameters<typeof fs.lstat>[0],options?:Parameters<typeof fs.lstat>[1])=>String(p)===temp.path?stamp:lstat(p,options));
 t.mock.method(temp.handle,'stat',async()=>stamp);
}
test('same-stamp mutation is detected lazily and latched even after bytes are restored',t=>sandbox(async root=>{
 const mock=mockOps(),temp=await createAssistantTemp(root,bytes.length,mock.ops);await temp.handle.writeFile(bytes);
 const verified=await verifyAssistantTemp(temp,bytes.length,digest,new AbortController().signal);sameStamp(t,temp,verified.stamp);
 await temp.handle.write(Buffer.from('X'),0,1,7);
 const stream=await openVerifiedAssistantTemp(temp,verified,new AbortController().signal);
 const emitted:Buffer[]=[];await assert.rejects(async()=>{for await(const chunk of stream)emitted.push(Buffer.from(chunk));},/изменился/);
 assert.equal(Buffer.concat(emitted).length,0);await temp.handle.write(bytes,0,bytes.length,0);
 assert.equal(await temp.dispose(),false);assert.deepEqual(mock.counts(),{inspected:0,removed:0});assert.deepEqual(await fs.readFile(temp.path),bytes);
}));
test('same-stamp mutation without a stream is independently detected before disposition',t=>sandbox(async root=>{
 const mock=mockOps(),temp=await createAssistantTemp(root,bytes.length,mock.ops);await temp.handle.writeFile(bytes);
 const verified=await verifyAssistantTemp(temp,bytes.length,digest,new AbortController().signal);sameStamp(t,temp,verified.stamp);
 await temp.handle.write(Buffer.from('X'),0,1,7);
 const changed=Buffer.from(bytes);changed[7]=88;
 assert.equal(await temp.dispose(),false);assert.deepEqual(mock.counts(),{inspected:0,removed:0});assert.deepEqual(await fs.readFile(temp.path),changed);
}));
test('midstream same-stamp mutation never emits an altered chunk and latches failed disposition',t=>sandbox(async root=>{
 const chunkSize=1024*1024,original=Buffer.alloc(chunkSize*2+32,97);original.write('GGUF');
 const mock=mockOps(),temp=await createAssistantTemp(root,original.length,mock.ops);await temp.handle.writeFile(original);
 const verified=await verifyAssistantTemp(temp,original.length,createHash('sha256').update(original).digest('hex'),new AbortController().signal);sameStamp(t,temp,verified.stamp);
 const read=temp.handle.read.bind(temp.handle);let changed=false;
 // Trigger the real mutation at the third chunk's read, not at a timer or
 // consumer scheduling boundary, so any prefetched bytes are also checked.
 t.mock.method(temp.handle,'read',async(buffer:Buffer,offset:number,length:number,position:number)=>{
  if(position>=chunkSize*2&&!changed){changed=true;await temp.handle.write(Buffer.from('X'),0,1,position);}
  return read(buffer,offset,length,position);
 });
 const stream=await openVerifiedAssistantTemp(temp,verified,new AbortController().signal);const delivered:Buffer[]=[];
 await assert.rejects(async()=>{for await(const part of stream)delivered.push(Buffer.from(part));},/изменился/);
 assert.equal(changed,true);const prefix=Buffer.concat(delivered);
 assert.ok(prefix.length>0&&prefix.length<=chunkSize*2);assert.deepEqual(prefix,original.subarray(0,prefix.length));
 await temp.handle.write(original,0,original.length,0);assert.equal(await temp.dispose(),false);assert.deepEqual(mock.counts(),{inspected:0,removed:0});assert.deepEqual(await fs.readFile(temp.path),original);
}));
test('parent junction swapped after creation refuses native removal',()=>sandbox(async root=>{
 let inspected=0,removed=0,locked=false,swappedAfterClose=false;
 const ops:CleanupHandleOps={
  async inspect(paths){
   inspected++;assert.ok(locked,'only the locked-directory branch may reach inspection');
   assert.deepEqual(paths,[temp.path]);const original=await fs.stat(temp.path);
   // dispose has closed its own handle. Simulate replacement at the native
   // inspection boundary; JS must recheck the original directory before remove.
   await fs.rename(base,old);await fs.symlink(outside,base,process.platform==='win32'?'junction':'dir');
   swappedAfterClose=true;return [{path:temp.path,size:original.size,fingerprint:'fixture'}];
  },
  async remove(){removed++;throw Error('must never remove after parent replacement');},
 };
 const temp=await createAssistantTemp(root,bytes.length,ops);await temp.handle.writeFile(bytes);
 const base=path.dirname(temp.path),old=base+'-old',outside=path.join(await fs.realpath(root),'elsewhere');
 await fs.mkdir(outside);const sentinel=path.join(outside,path.basename(temp.path));await fs.writeFile(sentinel,'untouched');
 try{await fs.rename(base,old);}catch(e){
  const code=(e as NodeJS.ErrnoException).code;
  if(process.platform!=='win32'||!['EPERM','EACCES','EBUSY'].includes(code??''))throw e;
  locked=true;const original=await fs.lstat(base);assert.ok(original.isDirectory()&&!original.isSymbolicLink());
  await assert.rejects(fs.lstat(old),(err:NodeJS.ErrnoException)=>err.code==='ENOENT');
  assert.deepEqual(await fs.readFile(temp.path),bytes);assert.equal(await fs.readFile(sentinel,'utf8'),'untouched');
 }
 if(!locked)await fs.symlink(outside,base,process.platform==='win32'?'junction':'dir');
 assert.equal(await temp.dispose(),false);assert.equal(await fs.readFile(sentinel,'utf8'),'untouched');
 assert.deepEqual(await fs.readFile(path.join(old,path.basename(temp.path))),bytes);
 assert.equal(removed,0);assert.equal(inspected,locked?1:0);assert.equal(swappedAfterClose,locked,'actual parent swap was exercised even when Windows blocked initial rename');
}));


test('disabled startup does not enumerate inference temp directories; runner never path-deletes',()=>{
 const host=readFileSync('src/main/localAssistant.ts','utf8'),recover=host.slice(host.indexOf('recover():void'),host.indexOf('draft(id:'));
 assert.doesNotMatch(recover,/readdir|rmSync|unlink|assistant-temp/);const runner=readFileSync('src/main/localAssistantRunner.ts','utf8');assert.doesNotMatch(runner,/fsp\.rm|unlink|createReadStream\(modelFile/);assert.match(runner,/openReadOnlyAssistantModel/);assert.match(runner,/streamClosed\)try\{if\(source\)await source\.close\(\);disposed=true/);assert.match(runner,/streamClosed=stream\.closed/);
});
