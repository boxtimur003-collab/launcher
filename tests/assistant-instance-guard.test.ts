import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {readAssistantInstance,writeAssistantRam,assistantDirectoryIdentity,beginAssistantMutation,isAssistantMutating,assistantMutationBusy,withOrdinaryAssistantGuard,ordinaryAssistantWorkBusy} from '../src/main/assistantInstanceGuard';
import {assistantCleanupOps} from '../src/main/assistantCleanupOps';
import {LOCAL_MODEL_RUNTIME_RELEASE_READY,LOCAL_ASSISTANT_MANUAL_READONLY_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_RAM_MUTATION_RELEASE_READY} from '../src/shared/assistantModelCatalog';

const raw={id:'fixture',createdAt:123,name:'Fixture',mcVersion:'1.20.1',loader:'vanilla',loaderVersion:null,ramMb:null,jvmArgs:'',arbitraryPreservedField:{marker:'inert'}};
async function fixture(fn:(root:string,dir:string,file:string)=>Promise<void>):Promise<void>{
 const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'assistant-ram-confined-'))),dir=path.join(root,'fixture'),file=path.join(dir,'timor-instance.json');
 try{await fs.mkdir(dir);await fs.writeFile(file,JSON.stringify(raw));await fn(root,dir,file);}finally{await fs.rm(root,{force:true,recursive:true});}
}
test('RAM-only metadata CAS preserves other fields and never touches predictable temp',()=>fixture(async(root,dir,file)=>{
 const sentinel=path.join(dir,'timor-instance.json.tmp');await fs.writeFile(sentinel,'keep');
 const before=readAssistantInstance(root,'fixture');assert.equal(before.ramMb,null);
 writeAssistantRam(root,'fixture',before,4096);const next=readAssistantInstance(root,'fixture');assert.equal(next.ramMb,4096);
 assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),{...raw,ramMb:4096});assert.equal(await fs.readFile(sentinel,'utf8'),'keep');
 assert.throws(()=>writeAssistantRam(root,'fixture',before,3072));
 writeAssistantRam(root,'fixture',next,null);assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),raw);
}));
test('reject root/instance junction, metadata link/hardlink, reused directory and wrong target',()=>fixture(async(root,dir,file)=>{
 const linkType=process.platform==='win32'?'junction':'dir',alias=path.join(root,'alias');await fs.symlink(root,alias,linkType);assert.equal(assistantDirectoryIdentity(alias,'fixture'),null);await fs.unlink(alias).catch(async()=>{await fs.rmdir(alias);});
 const other=path.join(root,'other');await fs.mkdir(other);await fs.writeFile(path.join(other,'timor-instance.json'),JSON.stringify(raw));
 for(const invalid of ['../fixture','fixture:stream','fixture.','CON',''])assert.equal(assistantDirectoryIdentity(root,invalid),null);
 const snapshot=readAssistantInstance(root,'fixture');
 const moved=path.join(root,'old');await fs.rename(dir,moved);await fs.symlink(other,dir,linkType);assert.equal(assistantDirectoryIdentity(root,'fixture'),null);assert.throws(()=>writeAssistantRam(root,'fixture',snapshot,4096));await fs.unlink(dir).catch(async()=>{await fs.rmdir(dir);});
 await fs.mkdir(dir);await fs.writeFile(file,JSON.stringify(raw));assert.throws(()=>writeAssistantRam(root,'fixture',snapshot,4096));
 const current=readAssistantInstance(root,'fixture'),foreign=path.join(root,'foreign.json');await fs.rename(file,foreign);await fs.link(foreign,file);
 assert.equal(assistantDirectoryIdentity(root,'fixture'),null);assert.throws(()=>writeAssistantRam(root,'fixture',current,4096));assert.deepEqual(JSON.parse(await fs.readFile(foreign,'utf8')),raw);
 await fs.unlink(file);await fs.symlink(foreign,file,'file');assert.equal(assistantDirectoryIdentity(root,'fixture'),null);assert.throws(()=>writeAssistantRam(root,'fixture',current,4096));
}));
test('CAS rejects changed heap arguments and preserves external metadata changes',()=>fixture(async(root,_dir,file)=>{
 const old=readAssistantInstance(root,'fixture');await fs.writeFile(file,JSON.stringify({...raw,jvmArgs:'-Xmx2G'}));
 assert.throws(()=>writeAssistantRam(root,'fixture',old,4096));
 await fs.writeFile(file,JSON.stringify({...raw,arbitraryPreservedField:{marker:'edited'}}));
 writeAssistantRam(root,'fixture',old,4096);
 assert.deepEqual(JSON.parse(await fs.readFile(file,'utf8')),{...raw,arbitraryPreservedField:{marker:'edited'},ramMb:4096});
}));
test('AI mutation lease mutually excludes ordinary modifying IPC; opaque owner only',async()=>{
 const lease=beginAssistantMutation('fixture');try{
  assert(assistantMutationBusy());assert(isAssistantMutating('fixture'));assert(!isAssistantMutating('fixture',lease.owner));
  assert.throws(()=>beginAssistantMutation('other'));await assert.rejects(withOrdinaryAssistantGuard(()=>null));
 }finally{lease.release();}
 assert(!assistantMutationBusy());
 let done!:()=>void;const pending=withOrdinaryAssistantGuard(()=>new Promise<void>(r=>{done=r;}));
 assert(ordinaryAssistantWorkBusy());assert.throws(()=>beginAssistantMutation('fixture'));done();await pending;assert(!ordinaryAssistantWorkBusy());
});
test('manual read-only flags on; native cleanup/mutation gates hard off and no arbitrary GGUF cleanup',async()=>{
 assert.equal(LOCAL_MODEL_RUNTIME_RELEASE_READY,true);assert.equal(LOCAL_ASSISTANT_MANUAL_READONLY_READY,true);assert.equal(LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,false);assert.equal(LOCAL_RAM_MUTATION_RELEASE_READY,false);
 assert.deepEqual(await assistantCleanupOps.inspect(['/synthetic/no-access']),[null]);assert.deepEqual(await assistantCleanupOps.remove([{path:'/synthetic/no-access',size:1,fingerprint:'fixture'}]),[false]);
 const host=readFileSync('src/main/localAssistant.ts','utf8'),runner=readFileSync('src/main/localAssistantRunner.ts','utf8'),temp=readFileSync('src/main/assistantTemp.ts','utf8'),setup=readFileSync('src/main/assistantModelSetup.ts','utf8');
 assert.match(host,/assertModelReady\(\)/);assert.match(host,/assertMutationReady\(\)/);assert.match(host,/pinned\.sha256/);assert.match(host,/stat\.size!==pinned\.size/);
 assert.match(runner,/!LOCAL_MODEL_RUNTIME_RELEASE_READY\|\|!LOCAL_ASSISTANT_MANUAL_READONLY_READY/);
 assert.doesNotMatch(temp+setup,/windowsCleanupNative/);assert.match(temp,/removeCapturedAssistantFile/);
});

test('account transitions reset volatile helper and ordinary logout remains independent; product renderer has no fixture seed',()=>{
 const gate=readFileSync('src/renderer/social/Gate.tsx','utf8'),social=readFileSync('src/renderer/social/SocialProvider.tsx','utf8'),boundary=readFileSync('src/renderer/social/localAssistantAccountBoundary.ts','utf8'),host=readFileSync('src/main/localAssistant.ts','utf8'),renderer=readFileSync('src/renderer/assistant-inference.ts','utf8');
 assert.match(gate,/resetLocalAssistantAccount\(\).then\(proceed\)/);assert.match(social,/await resetLocalAssistantAccount\(\)/);assert.match(boundary,/await boundary.reset\(\(\)=>api.resetAccount\(\)\)/);assert.match(readFileSync('src/shared/assistantAccountBoundary.ts','utf8'),/catch\{this.blocked=true;\}/);assert.match(host,/register\('resetAccount',\(\)=>assistantFailures.clear\(\)\)/);
 assert.match(host,/this.model=null;this.calibration=null;this.cachedModelId=null/);assert.doesNotMatch(renderer,/seed:number|assistant-qa-|\bseed\}/);
});
