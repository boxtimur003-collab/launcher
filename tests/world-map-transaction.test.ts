import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import zlib from 'node:zlib';
import AdmZip from 'adm-zip';
import {writeNbt,type Tag} from '../src/main/nbt';
import {mapVersionFromApi,type ExactMap} from '../src/main/worldCatalogCore';
import {installSelectedWorldMap,type WorldMapInstallHooks} from '../src/main/worldMapInstall';
import {importWorldZip} from '../src/main/worldImport';
import {captureWorldGame,WorldSaveWriter,listWorldSaves} from '../src/main/worldSaveWriter';

const target={mcVersion:'1.20.1',loader:'fabric' as const,loaderVersion:'0.16.0'};
const projectId='QAmap001',versionId='QAVER001';
const url=`https://cdn.modrinth.com/data/${projectId}/versions/${versionId}/Map%20QA.mrpack`;
const hashes=(bytes:Buffer)=>({sha1:createHash('sha1').update(bytes).digest('hex'),sha512:createHash('sha512').update(bytes).digest('hex')});
function level(name='Map',version=target.mcVersion):Buffer{
 return zlib.gzipSync(writeNbt(new Map<string,Tag>([['Data',{type:10,value:new Map<string,Tag>([
  ['LevelName',{type:8,value:name}],['DataVersion',{type:3,value:3465}],['Version',{type:10,value:new Map<string,Tag>([['Name',{type:8,value:version}]])}]
 ])}]])));
}
const baseIndex={formatVersion:1,game:'minecraft',dependencies:{minecraft:target.mcVersion,'fabric-loader':target.loaderVersion},files:[]};
function pack(entries:Record<string,string|Buffer>={},index:unknown=baseIndex):Buffer{
 const zip=new AdmZip();
 zip.addFile('modrinth.index.json',Buffer.from(JSON.stringify(index)));
 for(const [name,value] of Object.entries({'overrides/saves/world/level.dat':level(),'overrides/saves/world/region/r.0.0.mca':'new world region',...entries}))zip.addFile(name,Buffer.from(value));
 return zip.toBuffer();
}
function map(bytes:Buffer):ExactMap{
 const result=mapVersionFromApi({id:projectId,project_type:'modpack',status:'approved',title:'Map QA'},{id:versionId,project_id:projectId,status:'listed',
  game_versions:[target.mcVersion],loaders:[target.loader],dependencies:[{project_id:'RTVJw4FT',dependency_type:'required'}],
  files:[{filename:'Map QA.mrpack',url,size:bytes.length,primary:true,hashes:hashes(bytes)}]},target);
 assert.ok(result);return result;
}
function response(bytes:Buffer,options:{url?:string;redirected?:boolean;headers?:Record<string,string>;status?:number}={}):Response{
 const r=new Response(new Uint8Array(bytes),{headers:{'content-length':String(bytes.length),...options.headers},status:options.status??200});
 Object.defineProperty(r,'url',{value:options.url??url});
 Object.defineProperty(r,'redirected',{value:options.redirected??false});
 return r;
}
function fixture(){
 const root=fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),'timor-world-transaction-')),game=path.join(root,'selected'),other=path.join(root,'other'),tempRoot=path.join(root,'downloads'),saves=path.join(game,'saves');
 fs.mkdirSync(game);fs.mkdirSync(other);fs.mkdirSync(tempRoot);fs.mkdirSync(path.join(saves,'Map'),{recursive:true});
 fs.writeFileSync(path.join(saves,'Map','level.dat'),Buffer.from('original world'));
 const state={current:'selected',fetches:0,downloadChecks:0,worldChecks:0,events:[] as string[]};
 const untouched=()=>{
  assert.deepEqual(fs.readdirSync(saves),['Map']);
  assert.equal(fs.readFileSync(path.join(saves,'Map','level.dat'),'utf8'),'original world');
  assert.deepEqual(fs.readdirSync(other),[]);
 };
 const hooks=(bytes:Buffer,overrides:Partial<WorldMapInstallHooks>={}):WorldMapInstallHooks=>({
  tempRoot,
  fetchArchive:async(address,options)=>{
   state.fetches++;state.events.push('fetch');assert.equal(address,url);assert.equal(options.method,'GET');assert.equal(options.redirect,'error');
   untouched();return response(bytes);
  },
  confirmDownload:async summary=>{state.downloadChecks++;state.events.push('download-review');assert.equal(summary.projectId,projectId);assert.equal(summary.versionId,versionId);assert.equal(summary.archiveBytes,bytes.length);untouched();return true;},
  confirmWorld:async summary=>{state.worldChecks++;state.events.push('world-review');assert.equal(summary.name,'Map');assert.equal(summary.worldVersion,target.mcVersion);assert.equal(summary.source,'mrpack');assert.deepEqual(summary.regions,{overworldFiles:1,netherFiles:0,endFiles:0,customFolders:0,customFiles:0});untouched();return true;},
  assertCurrent(){if(state.current!=='selected')throw Error('Сборка изменилась.');},
  report(_message,percent){if(percent===100)state.events.push('complete');},
  ...overrides
 });
 return {root,game,other,tempRoot,saves,state,untouched,hooks,close:()=>fs.rmSync(root,{recursive:true,force:true})};
}
test('offline full transaction: consent before exact GET, verified world review before writes, selected instance only, no overwrite or nested downloads',async t=>{
 const f=fixture();t.after(f.close);
 const optional={path:'mods/optional.jar',fileSize:5,hashes:{sha1:'a'.repeat(40),sha512:'b'.repeat(128)},env:{client:'optional'},downloads:['https://example.invalid/never-fetch']};
 const bytes=pack({}, {...baseIndex,files:[optional]});
 const result=await installSelectedWorldMap(map(bytes),f.game,target,f.hooks(bytes));
 assert.deepEqual(f.state.events,['download-review','fetch','world-review','complete']);
 assert.ok(result);assert.equal(result.dirName,'Map (2)');
 assert.equal(result.files,2);assert.equal(f.state.fetches,1);
 assert.equal(fs.readFileSync(path.join(f.saves,'Map (2)','region','r.0.0.mca'),'utf8'),'new world region');
 assert.equal(fs.readFileSync(path.join(f.saves,'Map','level.dat'),'utf8'),'original world');
 assert.equal(fs.existsSync(path.join(f.game,'mods')),false);assert.deepEqual(fs.readdirSync(f.other),[]);
 assert.deepEqual(fs.readdirSync(f.tempRoot),[]);
});
test('both native approval cancellations leave existing world, other instance and temporary area unchanged',async t=>{
 const f=fixture();t.after(f.close);const bytes=pack();
 let result=await installSelectedWorldMap(map(bytes),f.game,target,f.hooks(bytes,{confirmDownload:async()=>false}));
 assert.equal(result,null);assert.equal(f.state.fetches,0);assert.equal(f.state.worldChecks,0);f.untouched();
 result=await installSelectedWorldMap(map(bytes),f.game,target,f.hooks(bytes,{confirmWorld:async()=>false}));
 assert.equal(result,null);assert.equal(f.state.fetches,1);f.untouched();assert.deepEqual(fs.readdirSync(f.tempRoot),[]);
});
test('changed selected instance after either review fails closed before fetch/publication',async t=>{
 const f=fixture();t.after(f.close);const bytes=pack();
 await assert.rejects(installSelectedWorldMap(map(bytes),f.game,target,f.hooks(bytes,{confirmDownload:async()=>{f.state.current='other';return true;}})),/Сборка изменилась/);
 assert.equal(f.state.fetches,0);f.untouched();
 f.state.current='selected';
 await assert.rejects(installSelectedWorldMap(map(bytes),f.game,target,f.hooks(bytes,{confirmWorld:async()=>{f.state.current='other';return true;}})),/Сборка изменилась/);
 assert.equal(f.state.fetches,1);f.untouched();assert.deepEqual(fs.readdirSync(f.tempRoot),[]);
});
test('same pathname but replaced instance directory never receives an approved map',async t=>{
 const f=fixture();t.after(f.close);const bytes=pack(),old=path.join(f.root,'original-selected');
 await assert.rejects(installSelectedWorldMap(map(bytes),f.game,target,f.hooks(bytes,{confirmWorld:async()=>{
  fs.renameSync(f.game,old);fs.mkdirSync(f.game);return true;
 }})),/Папка выбранной сборки изменилась/);
 assert.deepEqual(fs.readdirSync(f.game),[]);
 assert.equal(fs.readFileSync(path.join(old,'saves','Map','level.dat'),'utf8'),'original world');
 assert.deepEqual(fs.readdirSync(f.tempRoot),[]);
});
test('full pack, wrong loader/version, absent exact loader version never request approval or payload',async t=>{
 const f=fixture();t.after(f.close);const bytes=pack(),exact=map(bytes);
 const cases:[ExactMap,Parameters<typeof installSelectedWorldMap>[2]][]=[
  [{...exact,fullPackOnly:true},target],
  [exact,{...target,mcVersion:'1.21.1'}],
  [exact,{...target,loader:'forge'}],
  [exact,{...target,loaderVersion:null}],
  [{...exact,url:'https://example.invalid/Map.mrpack'},target]
 ];
 for(const [candidate,selected] of cases)await assert.rejects(installSelectedWorldMap(candidate,f.game,selected,f.hooks(bytes)));
 assert.equal(f.state.downloadChecks,0);assert.equal(f.state.fetches,0);assert.equal(f.state.worldChecks,0);f.untouched();
});
test('wrong exact URL, redirects, encoding, content length, short, overlong and changed hashes fail before review or mutation',async t=>{
 const f=fixture();t.after(f.close);const bytes=pack(),exact=map(bytes);
 const cases=[
  response(bytes,{url:'https://example.invalid/redirect'}),
  response(bytes,{redirected:true}),
  response(bytes,{headers:{'content-encoding':'gzip'}}),
  response(bytes,{headers:{'content-length':String(bytes.length+1)}}),
  response(bytes.subarray(0,bytes.length-1),{headers:{'content-length':String(bytes.length)}}),
  response(Buffer.concat([bytes,Buffer.from('x')]),{headers:{'content-length':String(bytes.length)}}),
  response(Buffer.from(bytes.map((b,i)=>i===0?b^1:b)))
 ];
 for(const r of cases){
  await assert.rejects(installSelectedWorldMap(exact,f.game,target,f.hooks(bytes,{fetchArchive:async()=>r})));
  assert.equal(f.state.worldChecks,0);f.untouched();assert.deepEqual(fs.readdirSync(f.tempRoot),[]);
 }
});
test('downloaded file must still match both approved hashes when the immutable archive is opened',async t=>{
 const f=fixture();t.after(f.close);const bytes=pack();
 await assert.rejects(installSelectedWorldMap(map(bytes),f.game,target,f.hooks(bytes,{report(_message,percent){
  if(percent===75){const dir=fs.readdirSync(f.tempRoot)[0];assert.ok(dir);const changed=Buffer.from(bytes);changed[0]^=1;fs.writeFileSync(path.join(f.tempRoot,dir,'world.mrpack'),changed);}
 }})),/Контрольные суммы/);
 assert.equal(f.state.worldChecks,0);f.untouched();assert.deepEqual(fs.readdirSync(f.tempRoot),[]);
});
test('invalid content with matching transport hashes is refused before second approval',async t=>{
 const f=fixture();t.after(f.close);
 const cases=[
  pack({'overrides/config/config.toml':'full pack'}),
  pack({'overrides/saves/other/level.dat':level('Other')}),
  pack({'overrides/saves/world/evil.exe':'executable'}),
  pack({'overrides/saves/world/level.dat':level('Map','1.21.1')}),
  pack({}, {...baseIndex,dependencies:{minecraft:target.mcVersion,'fabric-loader':'other'}})
 ];
 for(const bytes of cases){
  await assert.rejects(installSelectedWorldMap(map(bytes),f.game,target,f.hooks(bytes)));
  assert.equal(f.state.worldChecks,0);f.untouched();assert.deepEqual(fs.readdirSync(f.tempRoot),[]);
 }
});
test('required preinstalled dependencies are checked again after approval; optional URLs are never contacted',async t=>{
 const f=fixture();t.after(f.close);const depBytes=Buffer.from('fixture jar'),dep={path:'mods/example.jar',fileSize:depBytes.length,hashes:hashes(depBytes),downloads:['https://example.invalid/never-fetch']};
 fs.mkdirSync(path.join(f.game,'mods'));const file=path.join(f.game,'mods','example.jar');fs.writeFileSync(file,depBytes);
 const bytes=pack({}, {...baseIndex,files:[dep]});
 await assert.rejects(installSelectedWorldMap(map(bytes),f.game,target,f.hooks(bytes,{confirmWorld:async summary=>{
  assert.equal(summary.requiredDependencies,1);fs.writeFileSync(file,Buffer.alloc(depBytes.length));return true;
 }})),/обязательные зависимости/);
 assert.equal(f.state.fetches,1);f.untouched();assert.deepEqual(fs.readdirSync(f.tempRoot),[]);
 fs.writeFileSync(file,depBytes);
 const ok=await installSelectedWorldMap(map(bytes),f.game,target,f.hooks(bytes));assert.ok(ok);
 assert.deepEqual(fs.readFileSync(file),depBytes);assert.equal(f.state.fetches,2);
});
test('local wrapped ZIP review is mandatory; selection snapshot does not change while dialog is open',async t=>{
 const f=fixture();t.after(f.close);const archive=path.join(f.root,'local.zip');
 const make=(region:string)=>{const zip=new AdmZip();zip.addFile('wrapped/level.dat',level());zip.addFile('wrapped/region/r.0.0.mca',Buffer.from(region));zip.writeZip(archive);};
 make('reviewed');
 const cancelled=await importWorldZip(f.game,archive,{assertCurrent(){},confirm:async summary=>{
  assert.equal(summary.source,'zip');assert.equal(summary.name,'Map');f.untouched();return false;
 }});assert.equal(cancelled,null);f.untouched();
 const result=await importWorldZip(f.game,archive,{assertCurrent(){},confirm:async summary=>{
  assert.equal(summary.worldVersion,target.mcVersion);assert.equal(summary.files,2);f.untouched();make('changed after review');return true;
 }});
 assert.ok(result);assert.equal(fs.readFileSync(path.join(f.saves,result.dirName,'region','r.0.0.mca'),'utf8'),'reviewed');
});
test('world publisher never overwrites or cleans not-owned content, and refuses traversing parts',t=>{
 const f=fixture();t.after(f.close);
 const writer=new WorldSaveWriter(captureWorldGame(f.game),'Map');
 assert.equal(writer.dirName,'Map (2)');
 writer.write(['region','owned.dat'],Buffer.from('own'));
 assert.throws(()=>writer.write(['region','owned.dat'],Buffer.from('overwrite')));
 assert.throws(()=>writer.write(['..','outside.dat'],Buffer.from('escape')));
 const destination=path.join(f.saves,writer.dirName),foreign=path.join(destination,'foreign.txt');fs.writeFileSync(foreign,Buffer.from('foreign'));
 assert.throws(()=>writer.verifyContents(),/сторонние файлы/);
 writer.abandon();
 assert.equal(fs.existsSync(path.join(destination,'region','owned.dat')),false);
 assert.equal(fs.readFileSync(foreign,'utf8'),'foreign');
 assert.equal(fs.existsSync(path.join(f.game,'outside.dat')),false);
});
test('world list ignores symlinked world directories and level.dat files',t=>{
 const f=fixture();t.after(f.close);
 fs.writeFileSync(path.join(f.other,'level.dat'),'other');fs.mkdirSync(path.join(f.saves,'LinkedLevel'));
 try{fs.symlinkSync(f.other,path.join(f.saves,'LinkedWorld'),'junction');
     fs.symlinkSync(path.join(f.other,'level.dat'),path.join(f.saves,'LinkedLevel','level.dat'),'file');}
 catch {t.skip('symlink creation unavailable in fixture');return;}
 assert.deepEqual(listWorldSaves(f.game).map(v=>v.dirName),['Map']);
});

test('aborted exact download cleans its temporary file and never opens world review',async t=>{
 const f=fixture();t.after(f.close);const bytes=pack(),controller=new AbortController();
 const pending=new Promise<Response>(()=>undefined);
 const operation=installSelectedWorldMap(map(bytes),f.game,target,f.hooks(bytes,{
  signal:controller.signal,fetchArchive:async()=>pending
 }));
 const cancel=setTimeout(()=>controller.abort(Error('Отменено в тесте')),25);
 try{await assert.rejects(operation,/Отменено/);}finally{clearTimeout(cancel);}
 assert.equal(f.state.worldChecks,0);f.untouched();assert.deepEqual(fs.readdirSync(f.tempRoot),[]);
});
