/** Source-only, explicit Windows x64 NTFS synthetic QA. Never imported by product,
 * no model/network, no product runtime compiler, no elevation or OS security changes.
 * Run only on a clean disposable Windows runner. Retain the tiny QA stage; disposal of the runner owns cleanup. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

assert.equal(process.platform,'win32','Native Windows QA cannot be simulated');
assert.equal(process.arch,'x64','Windows x64 only');
const source=fileURLToPath(new URL('../native/windows-assistant-install-qa/TimorOwnedInstallLeaseQa.cs',import.meta.url));
const sourceSha='b3f90477726df94ab8c9a70d5490587ac39974aec36ffb4bfbf35a3bf9de0f64';
const hash=b=>createHash('sha256').update(b).digest('hex');
const same=(a,b)=>a.toLowerCase()===b.toLowerCase();
const sameId=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
const sameStamp=(a,b)=>sameId(a,b)&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs&&a.nlink===b.nlink;
const exec=promisify(execFile);
const system=process.env.SystemRoot;
assert.ok(system&&/^[A-Za-z]:\\/.test(system)&&same(path.resolve(system),system),'Canonical Windows system root required');
const systemStat=await fs.lstat(system);
assert.ok(systemStat.isDirectory()&&!systemStat.isSymbolicLink()&&same(await fs.realpath(system),system),'Redirected Windows root');
const compiler=path.join(system,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
const compilerStat=await fs.lstat(compiler);
assert.ok(compilerStat.isFile()&&!compilerStat.isSymbolicLink()&&same(await fs.realpath(compiler),compiler),'Trusted x64 framework compiler required');
const sourceStat=await fs.lstat(source);
assert.ok(sourceStat.isFile()&&!sourceStat.isSymbolicLink()&&same(await fs.realpath(source),source)&&hash(await fs.readFile(source))===sourceSha,'Fixed source SHA required');
const temp=await fs.realpath(os.tmpdir());
assert.ok(/^[A-Za-z]:\\/.test(temp)&&same(path.resolve(temp),temp),'Canonical local temp required');
const tempStat=await fs.lstat(temp,{bigint:true});assert.ok(tempStat.isDirectory()&&!tempStat.isSymbolicLink(),'Temp must be ordinary');
const stage=await fs.mkdtemp(path.join(temp,'timor-owned-install-native-qa-'));
const stageId=await fs.lstat(stage,{bigint:true});
assert.match(path.basename(stage),/^timor-owned-install-native-qa-[a-zA-Z0-9]{6}$/);
const checkStage=async()=>{
 const t=await fs.lstat(temp,{bigint:true}),s=await fs.lstat(stage,{bigint:true});
 assert.ok(s.isDirectory()&&!s.isSymbolicLink()&&sameId(stageId,s)&&same(await fs.realpath(stage),stage)&&same(path.dirname(stage),temp)&&t.isDirectory()&&!t.isSymbolicLink()&&sameId(tempStat,t)&&same(await fs.realpath(temp),temp),'QA root changed; retain all files');
};
const exe=path.join(stage,'TimorOwnedInstallLeaseQa.exe'),fixture=path.join(stage,'fixture'),foreign=path.join(stage,'foreign'),sentinel=path.join(foreign,'sentinel.bin'),preexisting=path.join(fixture,'preexisting.gguf'),hardlink=path.join(fixture,'hardlink.gguf'),junction=path.join(fixture,'junction'),owned=path.join(fixture,'slot-1.gguf'),receipt=path.join(fixture,'slot-1.receipt.json');
const fixtureBytes=Buffer.from('QA preexisting unowned bytes'),outsideBytes=Buffer.from('QA outside sentinel remains unchanged'),payload=Buffer.from('GGUF synthetic Windows QA only; not a model');
const captured=new Map();let passed=false,proof=null;
const checkedDir=async p=>{await checkStage();const s=await fs.lstat(p,{bigint:true});assert.ok(s.isDirectory()&&!s.isSymbolicLink()&&same(await fs.realpath(p),p),'QA directory changed');return s;};
const checkDirs=async()=>{for(const p of [fixture,foreign])assert.ok(sameId(captured.get(p),await checkedDir(p)),'QA fixture directory changed');};
const checkedFile=async(p,expected)=>{await checkStage();const s=await fs.lstat(p,{bigint:true});assert.ok(s.isFile()&&!s.isSymbolicLink()&&same(await fs.realpath(p),p),'QA file changed');if(expected)assert.ok(sameStamp(s,expected),'QA file identity changed');return s;};
try{
 await checkStage();await fs.mkdir(fixture);await fs.mkdir(foreign);captured.set(fixture,await checkedDir(fixture));captured.set(foreign,await checkedDir(foreign));
 await fs.writeFile(sentinel,outsideBytes,{flag:'wx'});await fs.writeFile(preexisting,fixtureBytes,{flag:'wx'});
 await fs.link(preexisting,hardlink);await fs.symlink(foreign,junction,'junction');
 for(const p of [sentinel,preexisting,hardlink])captured.set(p,await checkedFile(p));
 const j=await fs.lstat(junction,{bigint:true});assert.ok(j.isSymbolicLink()&&same(await fs.realpath(junction),foreign),'Fixture junction required');captured.set(junction,j);
 await checkDirs();assert.ok(captured.get(preexisting).nlink===2n&&sameId(captured.get(preexisting),captured.get(hardlink)),'Fixture hardlink required');
 // Build on isolated runner only, never on a user device. Do not retry if AV or policy blocks.
 try{await exec(compiler,['/nologo','/noconfig','/target:exe','/platform:x64','/optimize+','/debug-','/out:'+exe,source],{cwd:stage,windowsHide:true,timeout:120_000,maxBuffer:128*1024});}catch(e){const codes=(String(e?.stdout??'')+'\n'+String(e?.stderr??'')).split(/\r?\n/).map(x=>x.match(/\berror CS\d{4}\b/)?.[0]).filter(Boolean).slice(0,8);if(codes.length)console.error('Compiler diagnostics:',codes.join(' | '));throw Error('Windows QA compilation failed');}
 await checkStage();assert.equal(hash(await fs.readFile(source)),sourceSha,'Source changed');
 const exeId=await checkedFile(exe);assert.ok(exeId.nlink===1n&&exeId.size>=1024n&&exeId.size<=65536n,'Unexpected native QA executable');
 const fh=await fs.open(exe,'r');let binary;
 try{assert.ok(sameStamp(exeId,await fh.stat({bigint:true})),'QA executable changed');binary=await fh.readFile();assert.ok(sameStamp(exeId,await fh.stat({bigint:true})),'QA executable changed');}finally{await fh.close();}
 assert.equal(binary.toString('ascii',0,2),'MZ');const pe=binary.readUInt32LE(0x3c);assert.ok(pe>=64&&pe+26<=binary.length&&binary.readUInt32LE(pe)===0x4550&&binary.readUInt16LE(pe+4)===0x8664&&binary.readUInt16LE(pe+24)===0x20b,'Expected x64 PE');captured.set(exe,exeId);
 await checkedFile(exe,exeId);await checkDirs();
 try{proof=await exec(exe,[stage,String(stageId.dev),String(stageId.ino)],{cwd:stage,windowsHide:true,timeout:60_000,maxBuffer:64*1024});}catch(e){const lines=String(e?.stdout??'').split(/\r?\n/).filter(x=>/^PASS [A-Z_]+$/.test(x));for(const line of lines)console.log(line);const refusal=String(e?.stderr??'').split(/\r?\n/).find(x=>/^QA_REFUSED:[a-z0-9-]+$/.test(x));if(refusal)console.error(refusal);throw Error('Windows native lease QA refused or failed');}
 const lines=proof.stdout.trim().split(/\r?\n/);const markers=['ROOTED_NTFS_NODE_IDENTITY','SINGLE_COMPONENT_VALIDATION','FINAL_JUNCTION_REJECTED','HARDLINK_REJECTED','PREEXISTING_NO_CLOBBER','DATA_NO_SHARE','HELD_DIRECTORY_RENAME_REFUSED','EXCLUSIVE_WRITE_AND_RECEIPT','REOPEN_IDENTITY_AND_NO_CLOBBER'];for(const m of markers)assert.ok(lines.includes('PASS '+m),'Missing native proof: '+m);
 assert.equal(lines.filter(x=>x.startsWith('PASS ')).length,markers.length);assert.ok(lines.includes('ASSISTANT_INSTALL_WINDOWS_LEASE_QA_PASS'));assert.equal(proof.stderr.trim(),'');
 const parseId=prefix=>{const line=lines.find(x=>x.startsWith(prefix));assert.ok(line&&new RegExp('^'+prefix+'[0-9]+:[0-9]+:[0-9]+$').test(line),'Missing native identity');return line.slice(prefix.length).split(':').map(BigInt);};
 const nativeFixture=parseId('QA_FIXTURE_ID='),nativeFile=parseId('QA_OWNED_FILE_ID=');
 await checkDirs();assert.equal(nativeFixture[0]&0xffffffffn,captured.get(fixture).dev);assert.equal(nativeFixture[1],captured.get(fixture).ino);assert.equal(nativeFixture[2],0n);
 captured.set(owned,await checkedFile(owned));captured.set(receipt,await checkedFile(receipt));assert.equal(nativeFile[0]&0xffffffffn,captured.get(owned).dev);assert.equal(nativeFile[1],captured.get(owned).ino);assert.equal(nativeFile[2],0n);assert.equal(captured.get(owned).nlink,1n);assert.equal(captured.get(receipt).nlink,1n);
 assert.deepEqual(await fs.readFile(owned),payload);assert.equal(await fs.readFile(receipt,'ascii'),'QA_RECEIPT_V1:'+nativeFixture.join(':')+':'+nativeFile.join(':'));
 for(const p of [sentinel,preexisting,hardlink])await checkedFile(p,captured.get(p));assert.deepEqual(await fs.readFile(preexisting),fixtureBytes);assert.deepEqual(await fs.readFile(hardlink),fixtureBytes);assert.deepEqual(await fs.readFile(sentinel),outsideBytes);
 assert.ok(sameStamp(captured.get(junction),await fs.lstat(junction,{bigint:true}))&&same(await fs.realpath(junction),foreign),'QA junction changed');
 assert.deepEqual((await fs.readdir(stage)).sort(),['TimorOwnedInstallLeaseQa.exe','fixture','foreign']);assert.deepEqual((await fs.readdir(fixture)).sort(),['hardlink.gguf','junction','preexisting.gguf','slot-1.gguf','slot-1.receipt.json']);assert.deepEqual(await fs.readdir(foreign),['sentinel.bin']);
 for(const m of markers)console.log('PASS '+m);console.log('QA_EXECUTABLE_SHA256='+hash(binary));console.log('PASS NODE_CROSSCHECK_AND_PRESERVATION');passed=true;
 }finally{
 // Deliberately never delete by path, even after success. The requested runner
 // is disposable; VM disposal owns cleanup. Any refusal retains QA evidence.
 if(!passed)console.warn('Disposable QA files retained after refusal; no cleanup.');
 else{await checkDirs();console.log('PASS DISPOSABLE_RUNNER_RETAINS_ONLY_QA_FILES');console.log('ASSISTANT_INSTALL_WINDOWS_LEASE_QA_PASS');}
}
