import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';
import { writeNbt,type Tag } from '../src/main/nbt';
import { importWorldMrpack } from '../src/main/worldImport';
import { mapVersionFromApi } from '../src/main/worldCatalogCore';
import { AUTHOR_MAP_PACKS,localMapSearch,mapMatchesTarget,mapPackPage,safeMapImage } from '../src/shared/worldCatalog';
const target={mcVersion:'1.20.1',loader:'fabric' as const,loaderVersion:'0.16.0'};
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
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'timor-map-catalog-')),game=path.join(base,'game');fs.mkdirSync(game);let n=0;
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
