import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { writeNbt,type Tag } from '../src/main/nbt';
import { importWorldMrpack as reviewedWorldMrpack } from '../src/main/worldImport';
import { mapVersionFromApi,mapVersionsFromApi,lookupMapRelease } from '../src/main/worldCatalogCore';
import { AUTHOR_MAP_PACKS,localMapSearch,mapMatchesTarget,mapInstallStatus,mapReleaseLabel,mapPackPage,safeMapImage,sortMaps,parseMapReleaseLookup } from '../src/shared/worldCatalog';
const target={mcVersion:'1.20.1',loader:'fabric' as const,loaderVersion:'0.16.0'};
async function importWorldMrpack(game:string,archive:string,targetInput:typeof target){
 const data=fs.readFileSync(archive),proof={size:data.length,sha1:createHash('sha1').update(data).digest('hex'),sha512:createHash('sha512').update(data).digest('hex')};
 const result=await reviewedWorldMrpack(game,archive,targetInput,proof,{assertCurrent(){},confirm:async()=>true});assert.ok(result);return result;
}

const project={id:'nvu0RURV',project_type:'modpack',status:'approved',title:'Castle'};
const v={id:'Vi0go3mr',project_id:project.id,status:'listed',game_versions:[target.mcVersion],loaders:[target.loader],dependencies:[],files:[
 {filename:'map.mrpack',url:'https://cdn.modrinth.com/data/nvu0RURV/versions/Vi0go3mr/map.mrpack',size:1024,primary:true,hashes:{sha1:'a'.repeat(40),sha512:'b'.repeat(128)}}
]};
test('curated map metadata is exact and only author-listed or Better Worlds marked versions are accepted',()=>{
 assert.equal(AUTHOR_MAP_PACKS.length,9);assert.equal(AUTHOR_MAP_PACKS.filter(m=>m.archiveListed).length,8);assert.ok(AUTHOR_MAP_PACKS.every(m=>m.fullPackOnly));assert.ok(localMapSearch('паркур').length>=5);assert.ok(mapMatchesTarget(AUTHOR_MAP_PACKS[0],target));
 assert.ok(mapVersionFromApi(project,v,target));assert.equal(mapVersionFromApi(project,{...v,game_versions:['1.21']},target),null);
 assert.equal(mapVersionFromApi({...project,project_type:'mod'},v,target),null);
 assert.equal(mapVersionFromApi(project,{...v,status:'draft'},target),null);
 assert.equal(mapVersionFromApi(project,{...v,files:[{...v.files[0],url:'https://other.invalid/map.mrpack'}]},target),null);
 assert.equal(mapVersionFromApi(project,{...v,files:[{...v.files[0],hashes:{sha1:'a'.repeat(40)}}]},target),null);
 const other={...project,id:'aaaaaaaa'},version={...v,id:'bbbbbbbb',project_id:other.id,files:[{...v.files[0],url:'https://cdn.modrinth.com/data/aaaaaaaa/versions/bbbbbbbb/map.mrpack'}]};
 assert.equal(mapVersionFromApi(other,version,target),null);
 assert.ok(mapVersionFromApi(other,{...version,dependencies:[{project_id:'RTVJw4FT',dependency_type:'required'}]},target));
 assert.equal(mapPackPage('../path'),'');assert.equal(mapPackPage(project.id,v.id),'https://modrinth.com/modpack/nvu0RURV/version/Vi0go3mr');
});
function level(name='Map',mc='1.20.1'):Buffer{
 return zlib.gzipSync(writeNbt(new Map<string,Tag>([['Data',{type:10,value:new Map<string,Tag>([
  ['LevelName',{type:8,value:name}],['DataVersion',{type:3,value:3465}],['Version',{type:10,value:new Map<string,Tag>([['Name',{type:8,value:mc}]])}]
 ])}]])));
}
function setup(){
 const base=fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),'timor-map-catalog-')),game=path.join(base,'game');fs.mkdirSync(game);let n=0;
 const index={formatVersion:1,game:'minecraft',dependencies:{minecraft:target.mcVersion,'fabric-loader':target.loaderVersion},files:[]};
 const pack=(entries:Record<string,string|Buffer>={},meta:unknown=index)=>{
  const zip=new AdmZip();zip.addFile('modrinth.index.json',Buffer.from(JSON.stringify(meta)));
  for(const [name,bytes] of Object.entries(entries))zip.addFile(name,Buffer.from(bytes));
  const file=path.join(base,`test-${n++}.mrpack`);zip.writeZip(file);return file;
 };
 return {base,game,saves:path.join(game,'saves'),pack,index};
}
test('world-bearing mrpack imports only exact standalone one-world folder, never overwrites',async t=>{
 const x=setup();t.after(()=>fs.rmSync(x.base,{recursive:true,force:true}));
 const archive=x.pack({'overrides/saves/world/level.dat':level(),'overrides/saves/world/region/r.0.0.mca':'region'});
 const a=await importWorldMrpack(x.game,archive,target),b=await importWorldMrpack(x.game,archive,target);
 assert.equal(a.dirName,'Map');assert.equal(b.dirName,'Map (2)');
 assert.equal(fs.readFileSync(path.join(x.saves,'Map','region','r.0.0.mca'),'utf8'),'region');
 assert.equal(fs.existsSync(path.join(x.game,'modrinth.index.json')),false);
});
test('world mrpack rejects missing/multiple worlds, wrong loader/version/NBT and nonworld overrides without writes',async t=>{
 const x=setup();t.after(()=>fs.rmSync(x.base,{recursive:true,force:true}));
 const good={'client-overrides/saves/world/level.dat':level()};
 for(const archive of [
  x.pack(),x.pack({...good,'overrides/saves/other/level.dat':level()}),
  x.pack({...good,'overrides/config/private.toml':'config'}),x.pack({...good,'overrides/mods/evil.jar':'jar'}),
  x.pack({'overrides/saves/world/level.dat':level('Map','26.4')}),
  x.pack(good,{...x.index,dependencies:{minecraft:'1.21','fabric-loader':target.loaderVersion}}),
  x.pack(good,{...x.index,dependencies:{minecraft:target.mcVersion,'forge':target.loaderVersion}}),
  x.pack(good,{...x.index,dependencies:{minecraft:target.mcVersion,'fabric-loader':'0.0.0'}})
 ])await assert.rejects(importWorldMrpack(x.game,archive,target));
 assert.equal(fs.existsSync(x.saves),false);
});
test('world mrpack checks exact preinstalled required dependency hashes and refuses missing or private files',async t=>{
 const x=setup();t.after(()=>fs.rmSync(x.base,{recursive:true,force:true}));
 const file=Buffer.from('fixture jar bytes'),hashes={sha1:createHash('sha1').update(file).digest('hex'),sha512:createHash('sha512').update(file).digest('hex')};
 const dependency={path:'mods/example.jar',fileSize:file.length,hashes,downloads:['https://example.invalid/ignored']};
 const entries={'overrides/saves/world/level.dat':level()};
 const archive=x.pack(entries,{...x.index,files:[dependency]});
 await assert.rejects(importWorldMrpack(x.game,archive,target),/обязательные зависимости/);
 await assert.rejects(importWorldMrpack(x.game,x.pack(entries,{...x.index,files:[{...dependency,path:'options.txt'}]}),target));
 assert.equal(fs.existsSync(x.saves),false);
 fs.mkdirSync(path.join(x.game,'mods'));fs.writeFileSync(path.join(x.game,'mods','example.jar'),file);
 await importWorldMrpack(x.game,archive,target);
 assert.deepEqual(fs.readFileSync(path.join(x.game,'mods','example.jar')),file);
 fs.writeFileSync(path.join(x.game,'mods','example.jar'),Buffer.alloc(file.length,0));
 await assert.rejects(importWorldMrpack(x.game,archive,target),/обязательные зависимости/);
 assert.equal(fs.readdirSync(x.saves).length,1);
});

test('all nine curated cards carry official project artwork; untrusted image URLs are rejected',()=>{
 const cards=localMapSearch('');assert.equal(cards.length,9);
 for(const card of cards){assert.ok(safeMapImage(card.iconUrl,card.projectId));assert.ok(card.gallery?.length);for(const url of card.gallery??[])assert.equal(safeMapImage(url,card.projectId),url);}
 assert.equal(safeMapImage('https://cdn.modrinth.com/data/otherxxx/x.png',project.id),null);
 assert.equal(safeMapImage('https://evil.invalid/data/nvu0RURV/x.png',project.id),null);
 assert.equal(safeMapImage('https://cdn.modrinth.com/data/nvu0RURV/x.svg',project.id),null);
 assert.equal(safeMapImage('https://cdn.modrinth.com/data/nvu0RURV/x.png?token=abc',project.id),null);
 const image='https://cdn.modrinth.com/data/nvu0RURV/icon.webp',map=mapVersionFromApi({...project,icon_url:image,gallery:[{url:image},{url:'https://evil.invalid/foo.png'},{url:image}]},v,target);
 assert.equal(map?.iconUrl,image);assert.deepEqual(map?.gallery,[image]);assert.equal(map?.fullPackOnly,true);
});

test('exact release metadata refuses ambiguous primaries, mismatched filenames and encoded or nested paths',()=>{
 const file=v.files[0],prefix='https://cdn.modrinth.com/data/nvu0RURV/versions/Vi0go3mr/';
 for(const url of [
  prefix+'nested/map.mrpack',prefix+'nested%2fmap.mrpack',prefix+'nested%5cmap.mrpack',
  prefix+'map%00.mrpack',prefix+'map%252f.mrpack',prefix+'%2e%2e/map.mrpack',
  prefix+'map.mrpack?download=1',prefix+'map.mrpack#preview',prefix+'other.mrpack',
  'https://cdn.modrinth.com:443/data/nvu0RURV/versions/Vi0go3mr/map.mrpack',
  'https://cdn.modrinth.com/data/nvu0RURV/versions/Other001/map.mrpack',
 ])assert.equal(mapVersionFromApi(project,{...v,files:[{...file,url}]},target),null,url);
 const second={...file,filename:'second.mrpack',url:prefix+'second.mrpack'};
 assert.equal(mapVersionFromApi(project,{...v,files:[file,second]},target),null);
 assert.equal(mapVersionFromApi(project,{...v,files:[{...file,primary:false},{...second,primary:false}]},target),null);
 assert.equal(mapVersionFromApi(project,{...v,files:[{...file,primary:false},{...second,filename:'archive.zip',primary:true}]},target),null);
 assert.equal(mapVersionFromApi(project,{...v,files:[file,{...second,primary:false}]},target)?.url,file.url);
 const spaceFile={...file,filename:'Map test.mrpack',url:prefix+'Map%20test.mrpack'};
 assert.equal(mapVersionFromApi(project,{...v,files:[spaceFile]},target)?.url,spaceFile.url);
});
test('a known full-pack-only release cannot lose its guard through expanded loader/version API arrays',()=>{
 const bothLoaders={...v,loaders:['fabric','forge'],game_versions:['1.20.1','1.21.1'],dependencies:[{project_id:'RTVJw4FT',dependency_type:'required'}]};
 assert.equal(mapVersionFromApi(project,bothLoaders,{mcVersion:'1.21.1',loader:'forge'}),null);
 assert.equal(mapVersionFromApi(project,bothLoaders,target)?.fullPackOnly,true);
});
test('world-bearing mrpack refuses missing exact level.dat version and malformed optional dependencies before writes',async t=>{
 const x=setup();t.after(()=>fs.rmSync(x.base,{recursive:true,force:true}));
 const noVersion=zlib.gzipSync(writeNbt(new Map<string,Tag>([['Data',{type:10,value:new Map<string,Tag>([
  ['LevelName',{type:8,value:'Unknown version'}],['DataVersion',{type:3,value:3465}]
 ])}]])));
 await assert.rejects(importWorldMrpack(x.game,x.pack({'overrides/saves/world/level.dat':noVersion}),target),/Версия level.dat/);
 const dependency={path:'mods/example.jar',fileSize:5,hashes:{sha1:'a'.repeat(40),sha512:'b'.repeat(128)},env:{client:'optional'}};
 const entries={'overrides/saves/world/level.dat':level()};
 for(const dep of [
  {...dependency,path:'options.txt'},
  {...dependency,env:{client:'typo'}},
  {...dependency,env:{client:'optional',server:'typo'}},
  {...dependency,hashes:undefined},
  {...dependency,fileSize:0}
 ])await assert.rejects(importWorldMrpack(x.game,x.pack(entries,{...x.index,files:[dep]}),target));
 assert.equal(fs.existsSync(x.saves),false);
 const ok=await importWorldMrpack(x.game,x.pack(entries,{...x.index,files:[dependency]}),target);
 assert.equal(ok.dirName,'Map');
 assert.equal(fs.existsSync(path.join(x.game,'mods')),false);
});

test('catalog status never labels unverified maps as ready and prioritizes full-pack-only',()=>{
 const curated=AUTHOR_MAP_PACKS[0];
 assert.equal(mapInstallStatus(curated,target),'full-pack');
 assert.equal(mapInstallStatus(curated,{...target,mcVersion:'1.21.1'}),'full-pack');
 const candidate={...curated,fullPackOnly:undefined,evidence:'better-worlds-marker' as const};
 assert.equal(mapInstallStatus(candidate,target),'check-required');
 assert.equal(mapInstallStatus(candidate,{...target,loaderVersion:null}),'loader-version-required');
 assert.equal(mapInstallStatus(candidate,{...target,mcVersion:'1.21.1'}),'different-target');
});

test('catalog retains distinct exact valid releases with safe labels for user selection',()=>{
 const other={...project,id:'aaaaaaaa'},mk=(id:string,label:string)=>({...v,id,version_number:label,project_id:other.id,
  dependencies:[{project_id:'RTVJw4FT',dependency_type:'required'}],files:[{...v.files[0],url:`https://cdn.modrinth.com/data/${other.id}/versions/${id}/map.mrpack`}]});
 const first=mk('bbbbbbbb','1.2.3'),second=mk('cccccccc','1.2.2'),third=mk('dddddddd','1.2.1'),fourth=mk('eeeeeeee','1.2.0');
 const maps=mapVersionsFromApi(other,[{...first,status:'draft'},first,first,second,third,fourth],other.id,target);
 assert.deepEqual(maps.map(m=>m.versionId),['bbbbbbbb','cccccccc','dddddddd']);
 assert.equal(mapReleaseLabel(maps[0]),'1.2.3 · bbbbbbbb');
 assert.deepEqual(mapVersionsFromApi(other,[first],project.id,target),[]);
 assert.deepEqual(mapVersionsFromApi(other,[first],other.id,{...target,mcVersion:'1.21.1'}),[]);
});

test('map sort uses actual bounded results without changing identity, input order or safety flags',()=>{
 const a={...AUTHOR_MAP_PACKS[0],title:'Z 10',size:10},b={...AUTHOR_MAP_PACKS[1],title:'Z 2',size:2},c={...AUTHOR_MAP_PACKS[5],title:'A',size:7},d={...a,versionId:'newMap01',fullPackOnly:undefined,title:'B',size:7};
 const maps=[a,b,c,d];
 assert.deepEqual(sortMaps(maps,target,'listed'),maps);
 assert.deepEqual(sortMaps(maps,target,'title'),[c,d,b,a]);
 assert.deepEqual(sortMaps(maps,target,'size-asc'),[b,c,d,a]);
 assert.deepEqual(sortMaps(maps,target,'size-desc'),[a,c,d,b]);
 assert.deepEqual(sortMaps(maps,target,'compatible'),[d,a,b,c]);
 assert.deepEqual(sortMaps(maps,{...target,loaderVersion:null},'compatible'),[a,b,d,c]);
 assert.deepEqual(maps,[a,b,c,d]);assert.equal(mapInstallStatus(a,target),'full-pack');
});

test('exact release links are bounded and never treated as generic remote URLs',()=>{
 assert.deepEqual(parseMapReleaseLookup(' паркур '),{kind:'query'});
 assert.deepEqual(parseMapReleaseLookup('https://modrinth.com/modpack/qa-map/version/QAVER001'),{kind:'release',projectRef:'qa-map',versionId:'QAVER001'});
 assert.deepEqual(parseMapReleaseLookup(mapPackPage('QAmap001','QAVER001')),{kind:'release',projectRef:'QAmap001',versionId:'QAVER001'});
 for(const invalid of ['http://modrinth.com/modpack/qa-map/version/QAVER001','https://modrinth.com.evil.example/modpack/qa-map/version/QAVER001','https://modrinth.com@evil.example/modpack/qa-map/version/QAVER001','https://modrinth.com:443/modpack/qa-map/version/QAVER001','https://modrinth.com/modpack/qa-map/version/QAVER001?secret=x','https://modrinth.com/modpack/qa-map/version/QAVER001#x','https://modrinth.com/modpack/../version/QAVER001','https://modrinth.com/modpack/qa-map/version/%51AVER001','https://modrinth.com/modpack/qa-map/version/1.2.3','https://cdn.modrinth.com/data/file.mrpack','modrinth.com/modpack/qa-map','//modrinth.com/modpack/qa-map/version/QAVER001'])assert.deepEqual(parseMapReleaseLookup(invalid),{kind:'invalid'},invalid);
});
test('exact link metadata lookup binds project slug/ID and version, preserves all map eligibility requirements',async()=>{
 const p={...project,id:'QAmap001',slug:'qa-map'},r={...v,id:'QAVER001',project_id:p.id,dependencies:[{project_id:'RTVJw4FT',dependency_type:'required'}],files:[{...v.files[0],url:'https://cdn.modrinth.com/data/QAmap001/versions/QAVER001/map.mrpack'}]};
 const link={kind:'release' as const,projectRef:p.slug,versionId:r.id};const calls:string[]=[];
 const fake=(proj:unknown=p,version:unknown=r)=>async(url:string)=>{calls.push(url);assert.ok(['/project/qa-map','/project/QAmap001','/version/QAVER001'].includes(url));return url.startsWith('/project/')?proj:version;};
 const exact=await lookupMapRelease(link,target,fake());assert.ok(exact);assert.equal(exact.projectId,p.id);assert.equal(exact.versionId,r.id);assert.deepEqual(calls,['/project/qa-map','/version/QAVER001']);
 assert.ok(await lookupMapRelease({...link,projectRef:p.id},target,fake()));
 for(const [proj,version] of [[{...p,slug:'wrong'},r],[p,{...r,id:'QAVER002'}],[p,{...r,project_id:'WRONG001'}],[p,{...r,dependencies:[]}],[p,{...r,game_versions:['1.21.1']}],[p,{...r,loaders:['forge']}],[{...p,status:'draft'},r],[p,{...r,status:'draft'}],[p,{...r,files:[{...r.files[0],url:'https://example.invalid/map.mrpack'}]}]])assert.equal(await lookupMapRelease(link,target,fake(proj,version)),null);
 const count=calls.length;assert.equal(await lookupMapRelease({...link,projectRef:'../evil'},target,fake()),null);assert.equal(calls.length,count);
 const author=await lookupMapRelease({kind:'release',projectRef:project.id,versionId:v.id},target,async u=>u.startsWith('/project/')?project:v);assert.equal(author?.fullPackOnly,true);
});
