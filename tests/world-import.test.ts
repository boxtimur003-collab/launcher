import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import AdmZip from 'adm-zip';
import { writeNbt, type Tag } from '../src/main/nbt';
import { importWorldZip as reviewedWorldZip,formatWorldRegionSummary } from '../src/main/worldImport';
async function importWorldZip(game:string,archive:string){
  const result=await reviewedWorldZip(game,archive,{assertCurrent(){},confirm:async()=>true});assert.ok(result);return result;
}
function level(name='Мой мир'):Buffer{
  return zlib.gzipSync(writeNbt(new Map<string,Tag>([['Data',{type:10,value:new Map<string,Tag>([['LevelName',{type:8,value:name}],['DataVersion',{type:3,value:3955}]])}]])));
}
function fixture(){
  const base=fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),'timor-world-import-'));
  const game=path.join(base,'instance'),saves=path.join(game,'saves');fs.mkdirSync(game);let n=0;
  const make=(files:Record<string,Buffer|string>)=>{
    const zip=new AdmZip();for(const [k,v] of Object.entries(files))zip.addFile(k,Buffer.from(v));
    const out=path.join(base,`fixture-${n++}.zip`);zip.writeZip(out);return out;
  };
  return {base,game,saves,make};
}
test('world ZIP: installs wrapped and root Java worlds, skips lock, never overwrites',async t=>{
  const f=fixture();t.after(()=>fs.rmSync(f.base,{recursive:true,force:true}));
  const wrapped=f.make({'wrapper/level.dat':level(),'wrapper/region/r.0.0.mca':'region','wrapper/session.lock':'lock','readme.txt':'readme'});
  const a=await importWorldZip(f.game,wrapped);
  assert.deepEqual(a,{dirName:'Мой мир',name:'Мой мир',dataVersion:3955,files:2});
  assert.equal(fs.readFileSync(path.join(f.saves,a.dirName,'region/r.0.0.mca'),'utf8'),'region');
  assert.equal(fs.existsSync(path.join(f.saves,a.dirName,'session.lock')),false);
  assert.equal(fs.existsSync(path.join(f.saves,a.dirName,'readme.txt')),false);
  const b=await importWorldZip(f.game,f.make({'level.dat':level(),'data/world.dat':'data'}));
  assert.equal(b.dirName,'Мой мир (2)');assert.equal(fs.readFileSync(path.join(f.saves,a.dirName,'region/r.0.0.mca'),'utf8'),'region');assert.ok(fs.existsSync(wrapped));
});
test('world ZIP: rejects corrupt/Bedrock metadata, multiple worlds, executables, case collisions',async t=>{
  const f=fixture();t.after(()=>fs.rmSync(f.base,{recursive:true,force:true}));
  for(const archive of [
    f.make({'level.dat':'bad nbt'}),
    f.make({'a/level.dat':level(),'b/level.dat':level()}),
    f.make({'level.dat':level(),'evil.exe':'executable'}),
    f.make({'level.dat':level(),'data/One.dat':'x','DATA/one.dat':'y'}),
    f.make({'level.dat':level(),'con.txt':'Windows reserved'}),
    f.make({'level.dat':level(),'bad. /x.dat':'trailing space'}),
  ])await assert.rejects(importWorldZip(f.game,archive));
  assert.equal(fs.existsSync(f.saves),false);
});
test('world ZIP: rejects literal zip-slip path; no outside file created',async t=>{
  const f=fixture();t.after(()=>fs.rmSync(f.base,{recursive:true,force:true}));
  const p=f.make({'level.dat':level(),'xx/evil.dat':'escape'});const data=fs.readFileSync(p);
  const needle=Buffer.from('xx/evil.dat'),attack=Buffer.from('../evil.dat');
  for(let i=data.indexOf(needle);i>=0;i=data.indexOf(needle,i+needle.length))attack.copy(data,i);
  fs.writeFileSync(p,data);await assert.rejects(importWorldZip(f.game,p),/Небезопасный путь/);
  assert.equal(fs.existsSync(path.join(f.game,'evil.dat')),false);
});
test('world ZIP: validates nested Java packs and cleans incomplete import',async t=>{
  const f=fixture();t.after(()=>fs.rmSync(f.base,{recursive:true,force:true}));
  const meta=JSON.stringify({pack:{pack_format:48,description:'fixture'}});
  const good=new AdmZip();good.addFile('pack.mcmeta',Buffer.from(meta));good.addFile('data/test/function/test.mcfunction',Buffer.from('say hello'));
  const out=await importWorldZip(f.game,f.make({'level.dat':level('Pack'),'datapacks/test.zip':good.toBuffer()}));
  assert.ok(fs.existsSync(path.join(f.saves,out.dirName,'datapacks/test.zip')));
  const bad=new AdmZip();bad.addFile('pack.mcmeta',Buffer.from(meta));bad.addFile('danger.exe',Buffer.from('bad'));
  await assert.rejects(importWorldZip(f.game,f.make({'level.dat':level('Broken'),'datapacks/bad.zip':bad.toBuffer()})),/неподдерживаемый/);
  assert.deepEqual(fs.readdirSync(f.saves),[out.dirName]);
});
test('world ZIP: refuses a symlinked saves or archive entry',async t=>{
  const f=fixture();t.after(()=>fs.rmSync(f.base,{recursive:true,force:true}));
  const outside=path.join(f.base,'outside');fs.mkdirSync(outside);
  try{fs.symlinkSync(outside,f.saves,process.platform==='win32'?'junction':'dir');}catch{t.skip('filesystem does not permit symlinks');return;}
  await assert.rejects(importWorldZip(f.game,f.make({'level.dat':level()})),/Папка saves/);
  assert.deepEqual(fs.readdirSync(outside),[]);fs.rmSync(f.saves);
  const zip=new AdmZip();zip.addFile('level.dat',level());const entry=zip.addFile('danger.dat',Buffer.from('outside'));
  entry.attr=(0o120777<<16)>>>0;const p=path.join(f.base,'symlink.zip');zip.writeZip(p);
  await assert.rejects(importWorldZip(f.game,p),/Символьные ссылки/);
});
test('world ZIP: rejects inflated size before decompression',async t=>{
  const f=fixture();t.after(()=>fs.rmSync(f.base,{recursive:true,force:true}));
  const p=f.make({'level.dat':level(),'large.dat':'tiny'});const data=fs.readFileSync(p);
  let off=data.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));
  while(off>=0){const nameLen=data.readUInt16LE(off+28);if(data.subarray(off+46,off+46+nameLen).toString()==='large.dat'){data.writeUInt32LE(128*1024*1024,off+24);break;}off=data.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]),off+4);}
  assert.ok(off>=0);fs.writeFileSync(p,data);await assert.rejects(importWorldZip(f.game,p),/Слишком большой/);
});
test('world ZIP rejects distinct Unicode normalization forms in one directory and DEL paths',async t=>{
  const f=fixture();t.after(()=>fs.rmSync(f.base,{recursive:true,force:true}));
  // A conservative cross-platform guard: the raw ancestor spellings collide
  // after NFC even when their descendants differ.
  await assert.rejects(importWorldZip(f.game,f.make({'level.dat':level(),'data/café/first.dat':'x','data/cafe\u0301/second.dat':'y'})),/конфликтующие пути/);
  await assert.rejects(importWorldZip(f.game,f.make({'level.dat':level(),'data/control\x7f.dat':'bad'})),/Небезопасный путь/);
  assert.equal(fs.existsSync(f.saves),false);
});

// os.tmpdir() can be a short-name or redirected platform alias. Fixtures use
// its real directory before allocating their own private roots, but production
// still refuses an instance reached via a symlink/junctioned ancestor.
test('world ZIP: rejects an instance reached through an aliased parent directory',async t=>{
  const f=fixture();t.after(()=>fs.rmSync(f.base,{recursive:true,force:true}));
  const physical=path.join(f.base,'physical'),game=path.join(physical,'game'),alias=path.join(f.base,'alias');
  fs.mkdirSync(game,{recursive:true});
  try{fs.symlinkSync(physical,alias,process.platform==='win32'?'junction':'dir');}catch{t.skip('filesystem does not permit symlinks');return;}
  const archive=f.make({'level.dat':level()});
  await assert.rejects(importWorldZip(path.join(alias,'game'),archive),/Папка инстанса или мира/);
  assert.deepEqual(fs.readdirSync(game),[]);
});

test('world ZIP review summarizes recognized region filenames without exposing seed, coordinates or custom folder names',async t=>{
 const f=fixture();t.after(()=>fs.rmSync(f.base,{recursive:true,force:true}));
 const region=Buffer.alloc(8192);const files={'level.dat':level(),'region/r.0.0.mca':region,'region/r.-1.2.mcr':region,'DIM-1/region/r.-2.0.mca':region,'DIM1/region/r.1.1.mca':region,'dimensions/qa/private-dimension/region/r.0.0.mca':region,'dimensions/qa/private-dimension/region/r.1.0.mca':region,'dimensions/qa/nested/other/region/r.0.0.mca':region,'entities/r.0.0.mca':region,'poi/r.0.0.mca':region,'data/region/r.0.0.mca':region,'region/r.01.0.mca':region,'region/c.0.0.mcc':region,'datapacks/test/region/r.0.0.mca':region};
 for(const wrapped of [false,true]){
  const archive=f.make(Object.fromEntries(Object.entries(files).map(([p,b])=>[wrapped?'world/'+p:p,b])));
  const result=await reviewedWorldZip(f.game,archive,{assertCurrent(){},confirm:async review=>{
   assert.deepEqual(review.regions,{overworldFiles:2,netherFiles:1,endFiles:1,customFolders:2,customFiles:3});assert.ok(Object.isFrozen(review.regions));
   const text=formatWorldRegionSummary(review.regions);assert.match(text,/обычный мир — 2, Нижний мир — 1, Край — 1/);assert.match(text,/Нестандартные папки измерений: 2; файлов регионов в них: 3/);assert.match(text,/Содержимое чанков не проверялось/);assert.doesNotMatch(text,/private-dimension|r\.0\.0|seed/);assert.equal(fs.existsSync(f.saves),false);return false;
  }});assert.equal(result,null);assert.equal(fs.existsSync(f.saves),false);
 }
});
test('world ZIP review identifies no standard region files without claiming empty terrain',async t=>{
 const f=fixture();t.after(()=>fs.rmSync(f.base,{recursive:true,force:true}));
 const result=await reviewedWorldZip(f.game,f.make({'level.dat':level(),'data/world.dat':'data'}),{assertCurrent(){},confirm:async review=>{assert.deepEqual(review.regions,{overworldFiles:0,netherFiles:0,endFiles:0,customFolders:0,customFiles:0});assert.match(formatWorldRegionSummary(review.regions),/Файлы регионов по стандартным путям не обнаружены/);return false;}});assert.equal(result,null);assert.equal(fs.existsSync(f.saves),false);
});
