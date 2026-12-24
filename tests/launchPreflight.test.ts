import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { inspectLaunchFiles, activeModArchives, explainPreparation, LaunchBlocked } from '../src/main/launchPreflight';
import { analyzeCrash, safeCrashReport } from '../src/shared/crashDiagnosis';
const fixture=async(fn:(dir:string)=>Promise<void>)=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),'timor-preflight-'));try{await fn(dir);}finally{await fs.rm(dir,{recursive:true,force:true});}};
const kind=(expected:string)=>(e:unknown)=>e instanceof LaunchBlocked&&e.diagnosis.kind===expected;
test('missing known libraries and wrong size identified, no file mutation',()=>fixture(async dir=>{
 const file=path.join(dir,'library.jar');
 await assert.rejects(inspectLaunchFiles([{file,size:10}]),kind('missing-dependency'));
 await fs.writeFile(file,'partial');
 await assert.rejects(inspectLaunchFiles([{file,size:10}]),kind('damaged-file'));
 assert.equal(await fs.readFile(file,'utf8'),'partial');
}));
test('same-sized corruption caught by exact expected SHA1; valid cached copy remains valid',()=>fixture(async dir=>{
 const file=path.join(dir,'library.dat'),data='verified',hash=createHash('sha1').update(data).digest('hex');
 await fs.writeFile(file,data);
 const entries=[{file,size:data.length,sha1:hash}];
 await inspectLaunchFiles(entries);await inspectLaunchFiles(entries);
 await fs.writeFile(file,'corrupt!');
 await fs.utimes(file,new Date(),new Date(Date.now()+3000));
 await assert.rejects(inspectLaunchFiles(entries),kind('damaged-file'));
 assert.equal(await fs.readFile(file,'utf8'),'corrupt!');
}));
test('ZIP terminator validation; disabled mods and resource packs are not launch blockers',()=>fixture(async dir=>{
 const mods=path.join(dir,'mods');await fs.mkdir(mods);
 const valid=Buffer.alloc(22);valid.set([0x50,0x4b,0x05,0x06]);await fs.writeFile(path.join(mods,'valid.jar'),valid);
 await fs.writeFile(path.join(mods,'old.jar.disabled'),'not valid');await fs.writeFile(path.join(mods,'not-mod.txt'),'ignored');
 await inspectLaunchFiles(await activeModArchives(dir));
 assert.equal((await activeModArchives(dir)).length,1);
 await fs.writeFile(path.join(mods,'broken.jar'),'incomplete');
 await assert.rejects(inspectLaunchFiles(await activeModArchives(dir)),kind('damaged-file'));
 assert.equal(await fs.readFile(path.join(mods,'broken.jar'),'utf8'),'incomplete');
}));
test('preflight bounded hash budget does not falsely mark an unchecked artifact as corrupt',()=>fixture(async dir=>{
 const file=path.join(dir,'library.dat');await fs.writeFile(file,'abcdef');
 await inspectLaunchFiles([{file,size:6,sha1:'a'.repeat(40)}],{maxFiles:1,hashBytes:2,ms:1000});
 await inspectLaunchFiles([{file:path.join(dir,'missing')}],{maxFiles:0,hashBytes:100,ms:1000});
}));
test('preparation phase distinguishes errno, Java setting and honest unknown cause',()=>{
 assert.equal(explainPreparation(Object.assign(new Error('private data'),{code:'ENOSPC'}),'install').kind,'disk-space');
 assert.equal(explainPreparation(Object.assign(new Error('private data'),{code:'EACCES'}),'files').kind,'file-access');
 assert.equal(explainPreparation(new Error('Выбранная Java 8 слишком старая: для этой версии нужна Java 21+.'),'java').kind,'java-version');
 assert.equal(explainPreparation(new Error('Java не найдена по пути: C:\\Users\\A\\private.exe'),'java').kind,'java-start');
 assert.equal(explainPreparation(new Error('HTTP 503'), 'install').confidence,'unknown');
});
test('copy report never contains dynamic crash log, mod name, token, personal path or server',()=>{
 const d=analyzeCrash({lines:[{source:'console',text:"Mod 'alice@email.example' requires any version of secret-token, which is missing! C:\\Users\\Alice\\foo https://host.example/?token=xyz"}]});
 const report=safeCrashReport({...d,title:'secret-token',explanation:'personal path',steps:['alice@email.example'],evidence:[{source:'console',text:'chat secret'}]},'runtime',1);
 assert.match(report,/обязательный файл или зависимость/);assert.match(report,/Код выхода: 1/);
 for(const secret of ['Alice','alice','token','host.example','chat secret','personal path'])assert.ok(!report.includes(secret));
});

test('real entrypoint and loader error signatures stay evidence-based',()=>{
 for(const [text,kind] of [["Error: Could not find or load main class net.fabricmc.loader.impl.launch.knot.KnotClient","missing-dependency"],["Error opening zip file or JAR manifest missing : broken.jar","damaged-file"],["Mod 'Example' requires any version of fabric-api, which is missing!","missing-dependency"],["Stopping Minecraft due to an unclassified error","unknown"]]){
  assert.equal(analyzeCrash({code:1,lines:[{source:'console',text}]}).kind,kind);
 }
});
