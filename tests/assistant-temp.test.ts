import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createAssistantTemp,verifyAssistantTemp,openVerifiedAssistantTemp} from '../src/main/assistantTemp';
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
 const mock=mockOps(),temp=await createAssistantTemp(root,bytes.length,mock.ops);await temp.handle.writeFile(bytes);const verified=await verifyAssistantTemp(temp,bytes.length,digest,new AbortController().signal);await temp.handle.write(Buffer.from('X'),0,1,7);await assert.rejects(openVerifiedAssistantTemp(temp,verified,new AbortController().signal),/изменился/);assert.equal(await temp.dispose(),false);assert.deepEqual(mock.counts(),{inspected:0,removed:0});
 const second=await createAssistantTemp(root,bytes.length,mock.ops);await second.handle.writeFile(bytes);const moved=second.path+'.moved';await fs.rename(second.path,moved);await fs.writeFile(second.path,'untouched replacement');assert.equal(await second.dispose(),false);assert.equal(await fs.readFile(second.path,'utf8'),'untouched replacement');assert.deepEqual(mock.counts(),{inspected:0,removed:0});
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
 assert.doesNotMatch(recover,/readdir|rmSync|unlink|assistant-temp/);const runner=readFileSync('src/main/localAssistantRunner.ts','utf8');assert.doesNotMatch(runner,/fsp\.rm|unlink|createReadStream\(modelFile/);assert.match(runner,/openVerifiedAssistantTemp/);assert.match(runner,/streamClosed\)try\{disposed=await awaitAssistantCleanupStep\(\(\)=>temp\.dispose\(\),ASSISTANT_NATIVE_DISPOSAL_DEADLINE_MS\)/);assert.match(runner,/streamClosed=stream\.closed/);
});
