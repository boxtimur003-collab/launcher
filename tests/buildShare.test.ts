import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildHashes, describeBuild, resolveBuild, type BuildLookup } from '../src/main/buildShareCore';
import { parseBuildManifest, safeBuildOption, type BuildManifest } from '../src/shared/buildManifest';
import type { Instance } from '../src/shared/types';

const base: BuildManifest = {
  schema: 1,name:'A',mcVersion:'1.21.11',loader:'fabric',loaderVersion:'0.17.1',files:[],unavailable:[],managed:[],options:{},
};
const hash = {sha1:'a'.repeat(40),sha512:'b'.repeat(128)};
const artifact = {folder:'mods' as const, filename:'test.jar',projectId:'Aa11',versionId:'Bb22',size:10,...hash};

test('manifest validates only safe destination paths, sizes and exact hashes', () => {
  const valid = {...base,files:[artifact]};
  assert.deepEqual(parseBuildManifest(JSON.stringify(valid)),valid);
  for (const filename of ['../test.jar','C:bad.jar','a\\x.jar','test.jar.','NUL.jar','a.jar\x00','launch.exe','/root.jar']) {
    assert.equal(parseBuildManifest({...base,files:[{...artifact,filename}]}),null,filename);
  }
  assert.equal(parseBuildManifest({...base,files:[artifact,{...artifact,filename:'TEST.jar'}]}),null);
  assert.equal(parseBuildManifest({...base,files:[{...artifact,sha512:'bad'}]}),null);
  assert.equal(parseBuildManifest({...base,files:[{...artifact,size:2**40}]}),null);
  assert.equal(parseBuildManifest({...base,mcVersion:'../../other'}),null);
  assert.equal(parseBuildManifest({...base,mcVersion:'..'}),null);
  assert.equal(parseBuildManifest({...base,loaderVersion:'..'}),null);
  assert.equal(parseBuildManifest('x'.repeat(180_001)),null);
});
test('settings preserve only whitelisted game values, never auth paths or commands', () => {
  assert(safeBuildOption('mouseSensitivity','0.5'));
  assert(safeBuildOption('key_key.forward','key.keyboard.w'));
  for (const [k,v] of [['authToken','abc'],['server','172.1.1.1'],['javaPath','C:\\x'],['lang','en_us\nkey:bad']]) assert(!safeBuildOption(k!,v));
  assert.deepEqual(parseBuildManifest({...base,options:{authToken:'secret',gamma:'0.5'}})?.options,{gamma:'0.5'});
});
test('provider lookup must return exact file hashes, version and CDN URL', async () => {
  const lookup = (url:string,version='Bb22',sha512=artifact.sha512):BuildLookup => async () => ({
    [hash.sha1]: {id:version,project_id:'Aa11',files:[{url,filename:artifact.filename,size:10,hashes:{...hash,sha512}}]},
  });
  const input={...base,files:[artifact]};
  const u='https://cdn.modrinth.com/data/Aa11/versions/Bb22/test.jar';
  assert.equal((await resolveBuild(input,lookup(u))).files[0]?.url,u);
  await assert.rejects(resolveBuild(input,lookup('https://evil.invalid/test.jar')));
  await assert.rejects(resolveBuild(input,lookup(u,'other')));
  await assert.rejects(resolveBuild(input,lookup(u,'Bb22','0'.repeat(128))));
  await assert.rejects(resolveBuild({...input,unavailable:['mods/other.jar']},lookup(u)));
});
test('describe exact local artifacts, identify unavailable and omit secrets/symlinks', async () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'timor-share-test-'));
  try {
    fs.mkdirSync(path.join(dir,'mods'));
    const file=path.join(dir,'mods','known.jar');
    fs.writeFileSync(file,'known');
    fs.writeFileSync(path.join(dir,'mods','unknown.jar'),'unknown');
    fs.writeFileSync(path.join(dir,'mods','timor-call-1.21.11.jar'),'managed');
    fs.writeFileSync(path.join(dir,'options.txt'),'gamma:0.8\nlastServer:10.0.0.1\ntoken:secret\n');
    const hashes = await buildHashes(file);
    const lookup:BuildLookup=async hashesList=>{
      assert(hashesList.includes(hashes.sha1));
      return {[hashes.sha1]:{id:'V123',project_id:'P123',files:[{url:'https://cdn.modrinth.com/test.jar',filename:'known.jar',size:5,hashes}]}};
    };
    const result=await describeBuild({name:'Test',mcVersion:'1.21.11',loader:'fabric',loaderVersion:'0.17.1'} as Instance,dir,lookup);
    assert.deepEqual(result.unavailable,['mods/unknown.jar']);
    assert.deepEqual(result.managed,['timor-call-1.21.11.jar']);
    assert.deepEqual(result.options,{gamma:'0.8'});
    assert.equal(result.files[0]?.sha512,hashes.sha512);
    assert.equal(result.files[0]?.filename,'known.jar');
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
