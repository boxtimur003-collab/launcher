import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { previewCleanup,commitCleanup,canceledCleanup,type CleanupHandleOps,type NativeCleanupFile } from '../src/main/updateCleanup';
import { windowsCleanupOps } from '../src/main/windowsCleanupNative';

const fixture=async(fn:(dir:string)=>Promise<void>)=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'timor-owned-cleanup-'));
 try{await fn(await fs.realpath(dir));}finally{await fs.rm(dir,{recursive:true,force:true});}
};
const inspect=async(p:string):Promise<NativeCleanupFile|null>=>{
 try{const s=await fs.lstat(p);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1)return null;
  const exact=await fs.realpath(p);
  if(path.normalize(exact)!==path.normalize(p))return null;
  return {path:exact,size:s.size,fingerprint:[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs,s.birthtimeMs].join(':')};
 }catch{return null;}
};
// Synthetic temp-file-only model. Production has no fs.unlink fallback; it
// uses the Windows handle implementation. The model checks replacement IDs.
const model:CleanupHandleOps={
 inspect:paths=>Promise.all(paths.map(inspect)),
 remove:files=>Promise.all(files.map(async f=>{const current=await inspect(f.path);if(!current||current.fingerprint!==f.fingerprint)return false;await fs.unlink(f.path);return true;}))
};
const setup=async(dir:string)=>{
 const home=path.join(dir,'home'),localAppData=path.join(home,'AppData','Local'),cache=path.join(localAppData,'timurcalls-updater');
 await fs.mkdir(path.join(cache,'pending'),{recursive:true});
 return {home,localAppData,cache,version:'1.17.86'};
};
const present=async(p:string)=>fs.lstat(p).then(()=>true,()=>false);
test('preview lists only exact updater files at shallow owned locations; cancel leaves all intact',()=>fixture(async dir=>{
 const o=await setup(dir);
 const file=path.join(o.cache,'TimorLauncher-Setup-1.17.85.exe'),pending=path.join(o.cache,'pending','TimorLauncher-Setup-1.17.84.exe.blockmap');
 const privateFile=path.join(o.cache,'world-save.dat'),deep=path.join(o.cache,'unexpected','TimorLauncher-Setup-1.17.83.exe');
 await fs.mkdir(path.dirname(deep));for(const p of [file,pending,privateFile,deep])await fs.writeFile(p,'fixture');
 const preview=await previewCleanup(o,model);
 assert.deepEqual(preview.entries.map(e=>e.path).sort(),[file,pending].sort());
 assert.equal(canceledCleanup(preview).cancelled,true);
 for(const p of [file,pending,privateFile,deep])assert.ok(await present(p));
 const result=await commitCleanup(preview,model);
 assert.equal(result.removed,2);assert.equal(result.freed,14);
 assert.ok(await present(privateFile));assert.ok(await present(deep));
}));
test('root and pending directory links/junctions never reveal or delete outside updates',()=>fixture(async dir=>{
 const o=await setup(dir),outside=path.join(dir,'outside');
 await fs.mkdir(outside);const target=path.join(outside,'TimorLauncher-Setup-1.17.85.exe');await fs.writeFile(target,'private');
 const pending=path.join(o.cache,'pending');await fs.rmdir(pending);
 await fs.symlink(outside,pending,process.platform==='win32'?'junction':'dir');
 const oldCache=path.join(o.localAppData,'timorlauncher-updater');
 await fs.symlink(outside,oldCache,process.platform==='win32'?'junction':'dir');
 const preview=await previewCleanup(o,model);
 assert.equal(preview.entries.length,0);assert.ok(preview.skipped>=2);
 assert.equal((await commitCleanup(preview,model)).removed,0);assert.equal(await fs.readFile(target,'utf8'),'private');
}));
test('symlinked ancestor and unexpected LOCALAPPDATA path are rejected',()=>fixture(async dir=>{
 const home=path.join(dir,'home'),appdata=path.join(home,'AppData'),outside=path.join(dir,'outside');
 await fs.mkdir(appdata,{recursive:true});await fs.mkdir(path.join(outside,'timurcalls-updater'),{recursive:true});
 const target=path.join(outside,'timurcalls-updater','TimorLauncher-Setup-1.17.85.exe');await fs.writeFile(target,'private');
 await fs.symlink(outside,path.join(appdata,'Local'),process.platform==='win32'?'junction':'dir');
 for(const localAppData of [path.join(appdata,'Local'),outside]){
  const preview=await previewCleanup({home,localAppData,version:'1.17.86'},model);assert.equal(preview.entries.length,0);
 }
 assert.equal(await fs.readFile(target,'utf8'),'private');
}));
test('hard links and symlink-class entries are not cleanup candidates',()=>fixture(async dir=>{
 const o=await setup(dir),outside=path.join(dir,'private.txt');await fs.writeFile(outside,'private');
 const link=path.join(o.cache,'TimorLauncher-Setup-1.17.85.exe');await fs.link(outside,link);
 const dirLink=path.join(o.cache,'TimorLauncher-Setup-1.17.84.exe');await fs.mkdir(path.join(dir,'privateFolder'));
 await fs.symlink(path.join(dir,'privateFolder'),dirLink,process.platform==='win32'?'junction':'dir');
 const preview=await previewCleanup(o,model);assert.equal(preview.entries.length,0);
 assert.equal(await fs.readFile(outside,'utf8'),'private');assert.ok(await present(link));assert.ok(await present(dirLink));
}));
test('portable requires exact current packaged executable and only older exact portable names',()=>fixture(async dir=>{
 const portableDir=path.join(dir,'portable');await fs.mkdir(portableDir);
 const portableFile=path.join(portableDir,'TimorLauncher-1.17.86-portable.exe'),old=path.join(portableDir,'TimorLauncher-1.17.85-portable.exe'),other=path.join(portableDir,'TimorLauncher-Setup-1.17.85.exe'),future=path.join(portableDir,'TimorLauncher-1.17.87-portable.exe'),misc=path.join(portableDir,'TimorLauncher notes 1.17.80.exe');
 for(const p of [portableFile,old,other,future,misc])await fs.writeFile(p,'fixture');
 const o={home:dir,portableDir,portableFile,version:'1.17.86'};
 assert.equal((await previewCleanup({...o,portableFile:other},model)).entries.length,0);
 const preview=await previewCleanup(o,model);assert.deepEqual(preview.entries.map(e=>e.path),[old]);await commitCleanup(preview,model);
 for(const p of [portableFile,other,future,misc])assert.ok(await present(p));assert.ok(!await present(old));
}));
test('replace file after confirmation preview: never delete the replacement',()=>fixture(async dir=>{
 const o=await setup(dir),file=path.join(o.cache,'TimorLauncher-Setup-1.17.85.exe');
 await fs.writeFile(file,'approved');
 const preview=await previewCleanup(o,model);assert.equal(preview.entries.length,1);
 await fs.rename(file,file+'.original');await fs.writeFile(file,'replaced');
 const result=await commitCleanup(preview,model);assert.equal(result.removed,0);
 assert.equal(await fs.readFile(file,'utf8'),'replaced');assert.equal(await fs.readFile(file+'.original','utf8'),'approved');
}));
test('replace directory after preview with a junction/symlink: no traversal or deletion',()=>fixture(async dir=>{
 const o=await setup(dir),file=path.join(o.cache,'TimorLauncher-Setup-1.17.85.exe'),outside=path.join(dir,'other');
 await fs.writeFile(file,'approved');await fs.mkdir(outside);const wrong=path.join(outside,path.basename(file));await fs.writeFile(wrong,'private');
 const preview=await previewCleanup(o,model);assert.equal(preview.entries.length,1);
 await fs.rename(o.cache,o.cache+'.original');await fs.symlink(outside,o.cache,process.platform==='win32'?'junction':'dir');
 assert.equal((await commitCleanup(preview,model)).removed,0);assert.equal(await fs.readFile(wrong,'utf8'),'private');
}));
test('native boundary model detects swap after JS check and denies deletion',()=>fixture(async dir=>{
 const o=await setup(dir),file=path.join(o.cache,'TimorLauncher-Setup-1.17.85.exe');
 await fs.writeFile(file,'approved');const preview=await previewCleanup(o,model);
 const swapped:CleanupHandleOps={...model,remove:async files=>{await fs.rename(file,file+'.original');await fs.writeFile(file,'replaced');return model.remove(files);}};
 const r=await commitCleanup(preview,swapped);assert.equal(r.removed,0);assert.equal(await fs.readFile(file,'utf8'),'replaced');
}));
test('Windows native actual handle identity/deletion on synthetic temp files only',{skip:process.platform!=='win32'},()=>fixture(async dir=>{
 const o=await setup(dir),file=path.join(o.cache,'TimorLauncher-Setup-1.17.85.exe');
 await fs.writeFile(file,'fixture');let preview=await previewCleanup(o,windowsCleanupOps);assert.equal(preview.entries.length,1);
 const native=preview.entries[0]!.native;
 await fs.rename(file,file+'.original');await fs.writeFile(file,'replace');
 assert.deepEqual(await windowsCleanupOps.remove([native]),[false]);assert.equal(await fs.readFile(file,'utf8'),'replace');
 preview=await previewCleanup(o,windowsCleanupOps);assert.equal(preview.entries.length,1);
 const result=await commitCleanup(preview,windowsCleanupOps);
 assert.equal(result.removed,1);assert.ok(!await present(file));assert.ok(await present(file+'.original'));
}));
test('Windows actual native handle final path rejects parent junction swapped after preview',{skip:process.platform!=='win32'},()=>fixture(async dir=>{
 const o=await setup(dir),file=path.join(o.cache,'TimorLauncher-Setup-1.17.85.exe'),outside=path.join(dir,'other');
 await fs.writeFile(file,'approved');await fs.mkdir(outside);const wrong=path.join(outside,path.basename(file));await fs.writeFile(wrong,'private');
 const preview=await previewCleanup(o,windowsCleanupOps);assert.equal(preview.entries.length,1);
 await fs.rename(o.cache,o.cache+'.original');await fs.symlink(outside,o.cache,'junction');
 assert.deepEqual(await windowsCleanupOps.remove([preview.entries[0]!.native]),[false]);assert.equal(await fs.readFile(wrong,'utf8'),'private');
}));
test('native helper uses final path, reparse flag, 128-bit file ID and handle disposition, not path removal',async()=>{
 const source=await fs.readFile('native/windows-cleanup/TimorOwnedUpdateFile.cs','utf8');
 const {WINDOWS_CLEANUP_SCRIPT}=await import('../src/main/windowsCleanupScript');
 assert.match(source,/OPEN_REPARSE_POINT/);assert.match(source,/ATTR_REPARSE/);
 assert.match(source,/GetFinalPathNameByHandleW/);assert.match(source,/GetFileInformationByHandleEx\(h,18/);
 assert.match(source,/SetFileInformationByHandle\(h,4/);assert.doesNotMatch(source,/Remove-Item|DeleteFileW|Directory\.Delete|File\.Delete/);
 assert.match(WINDOWS_CLEANUP_SCRIPT,/\[Reflection\.Assembly\]::Load\(\$assemblyBytes\)/);
 assert.match(WINDOWS_CLEANUP_SCRIPT,/GetMethod\('Inspect'/);assert.match(WINDOWS_CLEANUP_SCRIPT,/GetMethod\('Remove'/);
 assert.match(WINDOWS_CLEANUP_SCRIPT,/__TIMOR_EMBEDDED_CLEANUP_SHA256__/);
 assert.doesNotMatch(WINDOWS_CLEANUP_SCRIPT,/Add-Type|LoadFrom|LoadFile|Invoke-Expression|Remove-Item|WriteAllBytes/);
 const main=await fs.readFile('src/main/windowsCleanupNative.ts','utf8'),compiler=await fs.readFile('scripts/windows-cleanup-assembly.mjs','utf8');
 assert.match(main,/createHash\('sha256'\)/);assert.match(main,/embeddedCleanup\(\)/);assert.match(main,/timeout:30_000/);
 assert.match(compiler,/Framework64/);assert.match(compiler,/target:library/);assert.match(compiler,/process\.platform!=='win32'\)return encode\('',''\)/);
 assert.match(compiler,/createHash\('sha256'\)/);assert.match(compiler,/reviewedSourceSha/);assert.match(compiler,/0x8664/);assert.match(compiler,/fs\.realpath\(compiler\)/);
 assert.doesNotMatch(compiler,/shell:\s*true|recursive:\s*true/);
});
test('Windows native hardlinks and junctions are rejected; cancel leaves exact candidate intact',{skip:process.platform!=='win32'},()=>fixture(async dir=>{
 const o=await setup(dir),file=path.join(o.cache,'TimorLauncher-Setup-1.17.85.exe');
 const other=path.join(dir,'private.txt'),linked=path.join(o.cache,'TimorLauncher-Setup-1.17.84.exe');
 const outside=path.join(dir,'other'),junction=path.join(o.cache,'TimorLauncher-Setup-1.17.83.exe');
 await fs.writeFile(file,'allowed');await fs.writeFile(other,'private');await fs.link(other,linked);
 await fs.mkdir(outside);await fs.symlink(outside,junction,'junction');
 const [candidate,hardlink,reparse]=await windowsCleanupOps.inspect([file,linked,junction]);
 assert.ok(candidate);assert.equal(hardlink,null);assert.equal(reparse,null);
 const preview=await previewCleanup(o,windowsCleanupOps);assert.deepEqual(preview.entries.map(e=>e.path),[file]);
 assert.equal(canceledCleanup(preview).cancelled,true);
 assert.equal(await fs.readFile(file,'utf8'),'allowed');assert.equal(await fs.readFile(other,'utf8'),'private');assert.ok(await present(linked));assert.ok(await present(junction));
}));
