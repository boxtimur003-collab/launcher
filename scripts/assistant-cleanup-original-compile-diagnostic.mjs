/** Synthetic-only diagnostic of the exact previously failing source. Never load
 * or execute the original assembly; only invoke the same pinned system csc flags. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');
const same=(a,b)=>a.toLowerCase()===b.toLowerCase();const hash=data=>createHash('sha256').update(data).digest('hex');
const system=process.env.SystemRoot;assert.ok(system&&/^[A-Za-z]:\\/.test(system)&&same(path.resolve(system),system));
const systemStat=await fs.lstat(system);assert.ok(systemStat.isDirectory()&&!systemStat.isSymbolicLink()&&same(await fs.realpath(system),system));
const compiler=path.join(system,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');const c=await fs.lstat(compiler);assert.ok(c.isFile()&&!c.isSymbolicLink()&&same(await fs.realpath(compiler),compiler));
const source=fileURLToPath(new URL('../qa-original/TimorOwnedAssistantFile.cs',import.meta.url));const st=await fs.lstat(source);assert.ok(st.isFile()&&!st.isSymbolicLink()&&same(await fs.realpath(source),source));assert.equal(hash(await fs.readFile(source)),'c79c2d7ef314e72a6cb08aba12a7d85c95d07444bd923af267a40e05f547f925');
const stage=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'assistant-previous-compile-'));const id=await fs.lstat(stage,{bigint:true});const dll=path.join(stage,'TimorOwnedAssistantFile.dll');
try{
 const result=spawnSync(compiler,['/nologo','/noconfig','/target:library','/platform:x64','/optimize+','/debug-','/out:'+dll,source],{cwd:stage,windowsHide:true,timeout:120_000,maxBuffer:128*1024,encoding:'utf8'});
 assert.equal(result.error,undefined,'System compiler did not complete');
 const diagnostics=(String(result.stdout??'')+'\n'+String(result.stderr??'')).split(/\r?\n/).map(line=>line.match(/\berror CS\d{4}:[^\r\n]{0,300}/)?.[0]).filter(Boolean).slice(0,8).map(line=>line.replaceAll(source,'qa-original/TimorOwnedAssistantFile.cs').replaceAll(dll,'synthetic-output.dll').replace(/[A-Za-z]:\\[^'"\r\n]*/g,'[synthetic-path]'));
 if(result.status===0)console.log('ORIGINAL_COMPILATION_UNEXPECTEDLY_SUCCEEDED (not executed)');
 else {assert.ok(diagnostics.length>0,'Compiler failed without a bounded CS diagnostic');console.log('ORIGINAL_COMPILER_DIAGNOSTICS:',diagnostics.join(' | '));}
 assert.equal(hash(await fs.readFile(source)),'c79c2d7ef314e72a6cb08aba12a7d85c95d07444bd923af267a40e05f547f925');
}finally{
 const now=await fs.lstat(stage,{bigint:true});assert.ok(now.isDirectory()&&!now.isSymbolicLink()&&now.dev===id.dev&&now.ino===id.ino&&same(await fs.realpath(stage),stage));
 const candidate=await fs.lstat(dll,{bigint:true}).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
 if(candidate){assert.ok(candidate.isFile()&&!candidate.isSymbolicLink()&&candidate.nlink===1n&&same(await fs.realpath(dll),dll));await fs.unlink(dll);}
 await fs.rmdir(stage);
}
