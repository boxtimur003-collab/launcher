import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {installCallModFiles} from '../src/main/callmodInstall';
const mc='1.21.1',name='timor-call-'+mc+'.jar',api='timor-fabric-api-'+mc+'.jar';
const sandbox=async(fn:(from:string,game:string,mods:string)=>Promise<void>)=>{
 // The runner may expose TEMP as a short-name/aliased path. The installer
 // intentionally canonicalizes gameDir, so make the fault injector target
 // the exact ordinary directory that the real installer will use.
 const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'callmod-install-fixture-')));
 try{const from=path.join(root,'bundle'),game=path.join(root,'game'),mods=path.join(game,'mods');await fs.mkdir(from);await fs.mkdir(game);await fs.mkdir(mods);await fn(from,game,mods);}
 finally{await fs.rm(root,{recursive:true,force:true});}
};
test('missing bundle or missing Fabric API cannot delete an existing call mod',()=>sandbox(async(from,game,mods)=>{
 const old=path.join(mods,'timor-call-older.jar');await fs.writeFile(old,'keep');
 assert.equal(await installCallModFiles(from,game,'fabric',mc),false);assert.equal(await fs.readFile(old,'utf8'),'keep');
 await fs.writeFile(path.join(from,name),'new');
 assert.equal(await installCallModFiles(from,game,'fabric',mc),false);assert.deepEqual(await fs.readdir(mods),['timor-call-older.jar']);
}));
test('complete staged bundle replaces only named managed files; external mods untouched',()=>sandbox(async(from,game,mods)=>{
 await fs.writeFile(path.join(mods,'timor-call-old.jar'),'old');await fs.writeFile(path.join(mods,'timor-fabric-api-old.jar'),'old-api');await fs.writeFile(path.join(mods,'third-party.jar'),'retain');
 await fs.writeFile(path.join(from,name),'new');await fs.writeFile(path.join(from,api),'new-api');
 assert.equal(await installCallModFiles(from,game,'fabric',mc),true);
 assert.deepEqual((await fs.readdir(mods)).sort(),[api,name,'third-party.jar'].sort());
 assert.equal(await fs.readFile(path.join(mods,name),'utf8'),'new');assert.equal(await fs.readFile(path.join(mods,api),'utf8'),'new-api');assert.equal(await fs.readFile(path.join(mods,'third-party.jar'),'utf8'),'retain');
}));
test('injected failure publishing the second file restores exact original working copies',t=>sandbox(async(from,game,mods)=>{
 await fs.writeFile(path.join(mods,name),'old');await fs.writeFile(path.join(mods,api),'old-api');await fs.writeFile(path.join(mods,'third-party.jar'),'retain');
 await fs.writeFile(path.join(from,name),'new');await fs.writeFile(path.join(from,api),'new-api');
 const link=fs.link;t.mock.method(fs,'link',async(a:Parameters<typeof fs.link>[0],b:Parameters<typeof fs.link>[1])=>{
  if(String(a).includes('.timor-call-stage-')&&String(b)===path.join(mods,api))throw Error('injected publication failure');
  return link(a,b);
 });
 await assert.rejects(installCallModFiles(from,game,'fabric',mc),/injected publication failure/);
 assert.equal(await fs.readFile(path.join(mods,name),'utf8'),'old');assert.equal(await fs.readFile(path.join(mods,api),'utf8'),'old-api');assert.equal(await fs.readFile(path.join(mods,'third-party.jar'),'utf8'),'retain');
 assert.deepEqual((await fs.readdir(mods)).sort(),[api,name,'third-party.jar'].sort());
}));
test('ordinary target mods only; redirect is refused without visiting or deleting its contents',()=>sandbox(async(from,game,mods)=>{
 await fs.writeFile(path.join(from,name),'new');await fs.writeFile(path.join(from,api),'new-api');
 const real=path.join(game,'actual');await fs.rename(mods,real);await fs.writeFile(path.join(real,'timor-call-old.jar'),'keep');
 await fs.symlink(real,mods,process.platform==='win32'?'junction':'dir');
 await assert.rejects(installCallModFiles(from,game,'fabric',mc),/Папка модов изменилась/);
 assert.equal(await fs.readFile(path.join(real,'timor-call-old.jar'),'utf8'),'keep');
 assert.deepEqual(await fs.readdir(real),['timor-call-old.jar']);
}));
