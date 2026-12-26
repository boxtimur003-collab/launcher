import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import type {BigIntStats} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {assistantCleanupOps,nativeAssistantCleanupFixture} from '../src/main/assistantCleanupOps';
import {capturedAssistantRequest,nativeRemoveCapturedAssistant} from '../src/main/assistantCleanupNative';
import {createAssistantTemp,verifyAssistantTemp,openVerifiedAssistantTemp,removeCapturedAssistantFile} from '../src/main/assistantTemp';
import {LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_MODEL_RUNTIME_RELEASE_READY,LOCAL_ASSISTANT_MANUAL_READONLY_READY,LOCAL_RAM_MUTATION_RELEASE_READY} from '../src/shared/assistantModelCatalog';
const bytes=Buffer.from('GGUF synthetic staged bytes');const sha=createHash('sha256').update(bytes).digest('hex');
async function sandbox(fn:(root:string)=>Promise<void>){const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'assistant-native-fixture-')));try{await fn(root);}finally{await fs.rm(root,{recursive:true,force:true});}}
const native={skip:process.platform!=='win32'||process.arch!=='x64'?'requires actual Windows x64 NTFS native helper':false};
const stamp=async(p:string)=>fs.lstat(p,{bigint:true});
const absent=async(p:string)=>assert.rejects(fs.lstat(p),{code:'ENOENT'});
const fixtureFile=async(root:string,dir='assistant-temp',name='inference-'+randomUUID()+'.gguf')=>{const folder=path.join(root,dir),file=path.join(folder,name);await fs.mkdir(folder,{recursive:true});await fs.writeFile(file,bytes);return{folder,file,rootId:await stamp(folder),fileId:await stamp(file)};};

test('AI cleanup and model gates remain closed; production adapter retains files',()=>sandbox(async root=>{
 assert.equal(LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,false);assert.equal(LOCAL_MODEL_RUNTIME_RELEASE_READY,true);assert.equal(LOCAL_ASSISTANT_MANUAL_READONLY_READY,true);assert.equal(LOCAL_RAM_MUTATION_RELEASE_READY,false);
 assert.equal(assistantCleanupOps.removeCaptured,undefined);const f=await fixtureFile(root);
 assert.equal(await removeCapturedAssistantFile(f.folder,f.rootId,f.file,f.fileId),false);assert.deepEqual(await fs.readFile(f.file),bytes);
 // A claimed native success is insufficient unless the exact staged path is absent.
 let checked=false;const falseAck={async inspect(){throw Error('must not inspect');},async remove(){throw Error('must not remove by path');},async removeCaptured(rootPath:string,rootId:BigIntStats,filePath:string,fileId:BigIntStats){checked=true;assert.equal(rootPath,f.folder);assert.equal(filePath,f.file);assert.equal(rootId,f.rootId);assert.equal(fileId,f.fileId);return true;}};
 assert.equal(await removeCapturedAssistantFile(f.folder,f.rootId,f.file,f.fileId,falseAck),false);assert.equal(checked,true);assert.deepEqual(await fs.readFile(f.file),bytes);
}));
test('pure request binds captured bigint IDs/times and accepts only exact staging names, not model/other paths',()=>sandbox(async root=>{
 const f=await fixtureFile(root),fake=(base:BigIntStats,fields:Partial<BigIntStats>)=>Object.assign(Object.create(base),fields) as BigIntStats;
 const r=fake(f.rootId,{dev:7n,ino:123n}),s=fake(f.fileId,{dev:7n,ino:456n,nlink:1n,size:BigInt(bytes.length)}),dir='C:\\Users\\Synthetic\\TimorLauncher\\assistant-temp',name='inference-12345678-1234-1234-1234-123456789abc.gguf',file=dir+'\\'+name;
 const req=capturedAssistantRequest(dir,r,file,s);assert.ok(req);assert.equal(req.rootDev,'7');assert.equal(req.rootIno,'123');assert.equal(req.fileIno,'456');assert.equal(req.mtime,String(s.mtimeNs));assert.equal(req.ctime,String(s.ctimeNs));assert.equal(req.birth,String(s.birthtimeNs));
 for(const invalid of [dir+'\\other.gguf',dir+'\\nested\\'+name,dir+'\\..\\'+name,file+':stream','\\\\server\\share\\'+name,file+' '])assert.equal(capturedAssistantRequest(dir,r,invalid,s),null);
 const cache='C:\\Users\\Synthetic\\TimorLauncher\\assistant-models';assert.equal(capturedAssistantRequest(cache,r,cache+'\\qwen2.5-0.5b-instruct-q3_k_m.gguf.part',s),null);
 assert.equal(capturedAssistantRequest(cache,r,cache+'\\qwen2.5-0.5b-instruct-q3_k_m.gguf',s),null);assert.equal(capturedAssistantRequest(cache,r,cache+'\\qwen2.5-0.5b-instruct-q4_k_m.gguf.part',s),null);
 assert.equal(capturedAssistantRequest(dir,r,file,fake(s,{nlink:2n})),null);assert.equal(capturedAssistantRequest(dir,r,file,fake(s,{dev:8n})),null);assert.equal(capturedAssistantRequest(dir,r,file,fake(s,{ino:0n})),null);
 const canceled=new AbortController();canceled.abort();assert.equal(await nativeRemoveCapturedAssistant(f.folder,f.rootId,f.file,f.fileId,canceled.signal),false);assert.deepEqual(await fs.readFile(f.file),bytes);
}));

test('Windows native exact captured inference dispose consumes verified descriptor, leaves unrelated and old candidate files',native,()=>sandbox(async root=>{
 const t=await createAssistantTemp(root,bytes.length,nativeAssistantCleanupFixture);
 try{
  await t.handle.writeFile(bytes);await t.handle.sync();const sig=new AbortController();const verified=await verifyAssistantTemp(t,bytes.length,sha,sig.signal);
  const chunks:Buffer[]=[];for await(const chunk of await openVerifiedAssistantTemp(t,verified,sig.signal))chunks.push(Buffer.from(chunk));assert.deepEqual(Buffer.concat(chunks),bytes);
  const sentinel=path.join(path.dirname(t.path),'unrelated.txt'),other=path.join(path.dirname(t.path),'inference-'+randomUUID()+'.gguf');await fs.writeFile(sentinel,'keep');await fs.writeFile(other,'other');
  assert.equal(await t.dispose(),true,'actual build-pinned native disposal must succeed');await absent(t.path);assert.equal(await fs.readFile(sentinel,'utf8'),'keep');assert.equal(await fs.readFile(other,'utf8'),'other');assert.equal(await t.dispose(),false);
 }finally{await t.handle.close().catch(()=>undefined);}
}));

test('Windows native rejects prior Q3 .part and selected model (no durable ownership receipt)',native,()=>sandbox(async root=>{
 const final='qwen2.5-0.5b-instruct-q3_k_m.gguf',f=await fixtureFile(root,'assistant-models',final+'.part');const selected=path.join(f.folder,final);await fs.writeFile(selected,'real model stays');
 assert.equal(await nativeRemoveCapturedAssistant(f.folder,f.rootId,selected,await stamp(selected)),false);assert.equal(await fs.readFile(selected,'utf8'),'real model stays');
 assert.equal(await removeCapturedAssistantFile(f.folder,f.rootId,f.file,f.fileId,nativeAssistantCleanupFixture),false);assert.deepEqual(await fs.readFile(f.file),bytes);
}));

test('Windows native rejects replacement, changed content/time, hardlink, aborted request and locked writer',native,()=>sandbox(async root=>{
 let f=await fixtureFile(root);const moved=f.file+'.old';await fs.rename(f.file,moved);await fs.writeFile(f.file,bytes);assert.equal(await nativeRemoveCapturedAssistant(f.folder,f.rootId,f.file,f.fileId),false);assert.deepEqual(await fs.readFile(f.file),bytes);assert.deepEqual(await fs.readFile(moved),bytes);
 f=await fixtureFile(root);await fs.writeFile(f.file,Buffer.alloc(bytes.length,65));await fs.utimes(f.file,new Date(),new Date(1000));assert.equal(await nativeRemoveCapturedAssistant(f.folder,f.rootId,f.file,f.fileId),false);assert.equal((await fs.readFile(f.file))[0],65);
 f=await fixtureFile(root);const linked=f.file+'.link';await fs.link(f.file,linked);assert.equal(await nativeRemoveCapturedAssistant(f.folder,f.rootId,f.file,f.fileId),false);assert.deepEqual(await fs.readFile(linked),bytes);
 f=await fixtureFile(root);const fh=await fs.open(f.file,'r+');try{assert.equal(await nativeRemoveCapturedAssistant(f.folder,f.rootId,f.file,f.fileId),false);assert.deepEqual(await fs.readFile(f.file),bytes);}finally{await fh.close();}
 f=await fixtureFile(root);const cancel=new AbortController();cancel.abort();assert.equal(await nativeRemoveCapturedAssistant(f.folder,f.rootId,f.file,f.fileId,cancel.signal),false);assert.deepEqual(await fs.readFile(f.file),bytes);
}));

test('Windows native rejects substituted ordinary root, junction root and junction ancestor',native,()=>sandbox(async root=>{
 const f=await fixtureFile(root),original=f.folder+'.old';await fs.rename(f.folder,original);await fs.mkdir(f.folder);await fs.writeFile(f.file,'foreign');
 assert.equal(await nativeRemoveCapturedAssistant(f.folder,f.rootId,f.file,f.fileId),false);assert.equal(await fs.readFile(f.file,'utf8'),'foreign');
 await fs.unlink(f.file);await fs.rmdir(f.folder);await fs.symlink(original,f.folder,'junction');
 assert.equal(await nativeRemoveCapturedAssistant(f.folder,f.rootId,f.file,f.fileId),false);assert.deepEqual(await fs.readFile(path.join(original,path.basename(f.file))),bytes);
 const parent=path.join(root,'normal-parent');await fs.mkdir(parent);const inner=await fixtureFile(parent),alias=path.join(root,'parent-alias');await fs.symlink(parent,alias,'junction');const aliasRoot=path.join(alias,'assistant-temp'),aliasFile=path.join(aliasRoot,path.basename(inner.file));
 assert.equal(await nativeRemoveCapturedAssistant(aliasRoot,inner.rootId,aliasFile,inner.fileId),false);assert.deepEqual(await fs.readFile(inner.file),bytes);
}));
