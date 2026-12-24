import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import { snapshotCrashArtifacts,freshCrashLines } from '../src/main/crashArtifacts';
test('only fresh current artifacts; old and unrelated never analyzed',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'timor-crash-test-'));try{
 fs.mkdirSync(path.join(dir,'logs'));fs.mkdirSync(path.join(dir,'crash-reports'));
 const log=path.join(dir,'logs','latest.log');fs.writeFileSync(log,'OLD ERROR\n');fs.writeFileSync(path.join(dir,'crash-reports','crash-old.txt'),'OLD CRASH');fs.writeFileSync(path.join(dir,'hs_err_pid123.log'),'OLD JVM');
 const old=snapshotCrashArtifacts(dir),start=Date.now();fs.appendFileSync(log,'new log\n');
 fs.writeFileSync(path.join(dir,'crash-reports','crash-new.txt'),'Actual exception');fs.writeFileSync(path.join(dir,'hs_err_pid456.log'),'Current JVM');
 fs.writeFileSync(path.join(dir,'unrelated.txt'),'unrelated');
 const lines=freshCrashLines(dir,old,start);
 assert.ok(lines.some(x=>x.source==='crash-report'&&x.text==='Actual exception'));
 assert.ok(lines.some(x=>x.source==='jvm-report'&&x.text==='Current JVM'));
 assert.ok(lines.some(x=>x.source==='minecraft-log'&&x.text==='new log'));
 assert.ok(lines.every(x=>!x.text.includes('OLD')&&!x.text.includes('unrelated')));
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
test('large current JVM report preserves head and tail with bounded text',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'timor-crash-large-'));try{
 const before=snapshotCrashArtifacts(dir),start=Date.now();fs.writeFileSync(path.join(dir,'hs_err_pid789.log'),'HEAD EXCEPTION_ACCESS_VIOLATION\n'+('middle data '.repeat(60)+'\n').repeat(4000)+'TAIL diagnostics\n');
 const lines=freshCrashLines(dir,before,start);assert.ok(lines.some(x=>x.text.includes('HEAD')));assert.ok(lines.some(x=>x.text.includes('TAIL')));assert.ok(lines.length<=700);assert.ok(lines.every(x=>x.text.length<=2500));
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
