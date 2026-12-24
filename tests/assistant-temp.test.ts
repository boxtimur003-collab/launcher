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
 const mock=mockOps(),temp=await createAssistantTemp(root,bytes.length,mock.ops);await temp.handle.writeFile(bytes);const base=path.dirname(temp.path),old=base+'-old',outside=path.join(root,'elsewhere');await fs.mkdir(outside);await fs.rename(base,old);await fs.writeFile(path.join(outside,path.basename(temp.path)),'untouched');await fs.symlink(outside,base,process.platform==='win32'?'junction':'dir');assert.equal(await temp.dispose(),false);assert.equal(await fs.readFile(path.join(outside,path.basename(temp.path)),'utf8'),'untouched');assert.deepEqual(mock.counts(),{inspected:0,removed:0});
}));


test('disabled startup does not enumerate inference temp directories; runner never path-deletes',()=>{
 const host=readFileSync('src/main/localAssistant.ts','utf8'),recover=host.slice(host.indexOf('recover():void'),host.indexOf('draft(id:'));
 assert.doesNotMatch(recover,/readdir|rmSync|unlink|assistant-temp/);const runner=readFileSync('src/main/localAssistantRunner.ts','utf8');assert.doesNotMatch(runner,/fsp\.rm|unlink|createReadStream\(modelFile/);assert.match(runner,/openVerifiedAssistantTemp/);assert.match(runner,/await temp.dispose\(\)/);
});
