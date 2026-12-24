import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { activeLegacyLan, disableLegacyLan, isLegacyLanJar } from '../src/main/legacyLan';
import { disableManagedMods, dropManagedMods, restoreManagedMods } from '../src/main/managed-mods';
import { supportsTimorWorld } from '../src/shared/timorWorldVersions';

// Small real ZIP-shaped metadata fixtures: content is never executed or extracted.
function jar(file:string,name:string,text:string,compress=false):void{
  const plain=Buffer.from(text), body=compress?deflateRawSync(plain):plain, n=Buffer.from(name);
  const local=Buffer.alloc(30),central=Buffer.alloc(46),end=Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(compress?8:0,8);
  local.writeUInt32LE(body.length,18);local.writeUInt32LE(plain.length,22);local.writeUInt16LE(n.length,26);
  central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,6);central.writeUInt16LE(compress?8:0,10);
  central.writeUInt32LE(body.length,20);central.writeUInt32LE(plain.length,24);central.writeUInt16LE(n.length,28);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);
  end.writeUInt32LE(central.length+n.length,12);end.writeUInt32LE(local.length+n.length+body.length,16);
  fs.writeFileSync(file,Buffer.concat([local,n,body,central,n,end]));
}
function fixture(t:{after(fn:()=>void):void}){
  const game=fs.mkdtempSync(path.join(os.tmpdir(),'timor-lan-'));
  t.after(()=>fs.rmSync(game,{recursive:true,force:true}));
  const mods=path.join(game,'mods');fs.mkdirSync(mods);return {game,mods,file:(n:string)=>path.join(mods,n)};
}
test('exact released world-bridge matrix; no vanilla, NeoForge or unknown version claims',()=>{
  for(const loader of ['fabric','forge','quilt'])assert.ok(supportsTimorWorld(loader,'1.21.11'));
  for(const version of ['1.17.1','1.19.2','26.4','26.4.1'])assert.ok(supportsTimorWorld('fabric',version));
  for(const loader of ['vanilla','neoforge'])assert.equal(supportsTimorWorld(loader,'26.4'),false);
  assert.equal(supportsTimorWorld('forge','26.5'),false);
});
test('identification is by exact Fabric/Forge/Quilt metadata, not filename or dependency',t=>{
  const {game,file}=fixture(t);
  jar(file('renamed.jar'),'fabric.mod.json','{"id":"mcwifipnp"}',true);
  jar(file('forge.jar'),'META-INF/mods.toml','modLoader="javafml"\n[[mods]]\nmodId="mcwifipnp"\n[[dependencies.mcwifipnp]]\nmodId="forge"');
  jar(file('quilt.jar'),'quilt.mod.json','{"quilt_loader":{"id":"mcwifipnp"}}');
  jar(file('mcwifipnp-but-unrelated.jar'),'fabric.mod.json','{"id":"other","depends":{"mcwifipnp":"*"}}');
  jar(file('dependency-only.jar'),'META-INF/mods.toml','[[mods]]\nmodId="other"\n[[dependencies.other]]\nmodId="mcwifipnp"');
  jar(file('old.jar.disabled'),'fabric.mod.json','{"id":"mcwifipnp"}');
  jar(file('old2.jar.timor-off'),'fabric.mod.json','{"id":"mcwifipnp"}');
  fs.writeFileSync(file('broken.jar'),'not a ZIP');
  assert.deepEqual(activeLegacyLan(game),['forge.jar','quilt.jar','renamed.jar']);
  assert.ok(isLegacyLanJar(file('old2.jar.timor-off')));
  assert.equal(isLegacyLanJar(file('broken.jar')),false);
  assert.equal(isLegacyLanJar(file('dependency-only.jar')),false);
  assert.equal(isLegacyLanJar(file('mcwifipnp-but-unrelated.jar')),false);
});
test('fresh install and old disabled archive stay unchanged; no implicit restoration or removal',t=>{
  const {game,mods,file}=fixture(t);assert.deepEqual(activeLegacyLan(game),[]);
  restoreManagedMods(game);disableManagedMods(game);dropManagedMods(game);assert.deepEqual(fs.readdirSync(mods),[]);
  jar(file('active.jar'),'fabric.mod.json','{"id":"mcwifipnp"}');
  jar(file('old.jar.timor-off'),'fabric.mod.json','{"id":"mcwifipnp"}');
  jar(file('manual.jar.disabled'),'fabric.mod.json','{"id":"mcwifipnp"}');
  jar(file('mcwifipnp-named.jar'),'fabric.mod.json','{"id":"different"}');
  const before=fs.readdirSync(mods);restoreManagedMods(game);disableManagedMods(game);dropManagedMods(game);
  assert.deepEqual(fs.readdirSync(mods),before);assert.deepEqual(activeLegacyLan(game),['active.jar']);
});
test('explicit disable preserves exact bytes, never touches unrelated or already disabled files, can recover',t=>{
  const {game,file}=fixture(t);jar(file('actual.jar'),'fabric.mod.json','{"id":"mcwifipnp"}');
  jar(file('mcwifipnp-other.jar'),'fabric.mod.json','{"id":"unrelated"}');
  const active=fs.readFileSync(file('actual.jar')),other=fs.readFileSync(file('mcwifipnp-other.jar'));
  assert.throws(()=>disableLegacyLan(game,['mcwifipnp-other.jar']));
  assert.throws(()=>disableLegacyLan(game,['../actual.jar']));
  fs.writeFileSync(file('actual.jar.disabled'),'prior file');
  assert.throws(()=>disableLegacyLan(game,['actual.jar']));
  assert.deepEqual(fs.readFileSync(file('actual.jar')),active);
  assert.equal(fs.readFileSync(file('actual.jar.disabled'),'utf8'),'prior file');
  fs.unlinkSync(file('actual.jar.disabled'));
  disableLegacyLan(game,['actual.jar']);assert.equal(fs.existsSync(file('actual.jar')),false);
  assert.deepEqual(fs.readFileSync(file('actual.jar.disabled')),active);
  assert.deepEqual(fs.readFileSync(file('mcwifipnp-other.jar')),other);
  restoreManagedMods(game);assert.deepEqual(activeLegacyLan(game),[]);
  fs.renameSync(file('actual.jar.disabled'),file('actual.jar'));
  assert.deepEqual(activeLegacyLan(game),['actual.jar']);
});
test('symlink, oversized and corrupt metadata never become a detected plugin',t=>{
  const {game,file}=fixture(t);
  jar(file('large.jar'),'fabric.mod.json', '{"id":"mcwifipnp","padding":"'+('x'.repeat(150000))+'"}',true);
  jar(file('manual.jar.disabled'),'fabric.mod.json','{"id":"mcwifipnp"}');
  try{fs.symlinkSync(file('manual.jar.disabled'),file('link.jar'),'file');}catch{/* platforms without symlink privileges */}
  assert.equal(isLegacyLanJar(file('large.jar')),false);
  assert.deepEqual(activeLegacyLan(game),[]);
});
