import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { modPreviewFrame } from '../src/main/modPreviewFrame';
// Resolve only newly created synthetic roots. Production still rejects any
// redirected parent/root, including the deliberate negative fixture below.
const ordinaryFixture=async(prefix:string)=>fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),prefix)));
test('mod preview bridge shape+generation validation, bounded coalescing, deletion wins, exact startup cleanup', async()=>{
 const dir=await ordinaryFixture('mod-preview-fixture-');
 try {
  const old=path.join(dir,'frame.bin'), file=path.join(dir,'frame-v2.bin');
  await fs.writeFile(old,'old pixels');await fs.writeFile(file,'old generation');await fs.writeFile(path.join(dir,'keep.txt'),'keep');
  const publish=modPreviewFrame(dir), gen='12345678-1234-1234-1234-123456789abc';
  const frame=Buffer.concat([Buffer.from(gen),Buffer.from([1,1,1,2,3])]);
  assert.equal(await publish(frame),true);assert.deepEqual(await fs.readFile(file),frame);await assert.rejects(fs.stat(old),{code:'ENOENT'});
  assert.equal(await publish(Uint8Array.of(1,1,1)),false);assert.deepEqual(await fs.readFile(file),frame);
  const all=await Promise.all([publish(frame),publish(frame),publish(new Uint8Array(0)),publish(frame)]);
  assert.equal(all[2],true);assert.equal(all[3],false);await assert.rejects(fs.stat(file),{code:'ENOENT'});assert.deepEqual(await fs.readdir(dir),['keep.txt']);
 } finally {await fs.rm(dir,{recursive:true,force:true});}
});

test('preview factory does not clean before first owned publish; redirected roots fail closed without deleting target files', async()=>{
 const parent=await ordinaryFixture('mod-preview-redirect-fixture-'),dir=path.join(parent,'real'),redirect=path.join(parent,'link');
 try {
  await fs.mkdir(dir);const file=path.join(dir,'frame.bin');await fs.writeFile(file,'retain');
  await fs.symlink(dir,redirect,'junction');const publish=modPreviewFrame(redirect);
  assert.equal(await fs.readFile(file,'utf8'),'retain');assert.equal(await publish(new Uint8Array(0)),false);assert.equal(await fs.readFile(file,'utf8'),'retain');
  const owned=modPreviewFrame(dir);assert.equal(await fs.readFile(file,'utf8'),'retain');assert.equal(await owned(new Uint8Array(0)),true);await assert.rejects(fs.stat(file),{code:'ENOENT'});
 } finally {await fs.rm(parent,{recursive:true,force:true});}
});

test('remote preview recovers after temporary startup cleanup failure; only exact ordinary bridge files are removed',async()=>{
 const dir=await ordinaryFixture('mod-preview-recovery-fixture-');
 try {
  const blocked=path.join(dir,'frame-v2.tmp'),sentinel=path.join(blocked,'keep.txt'),file=path.join(dir,'frame-v2.bin');
  // The writer must refuse a non-ordinary temporary entry, not recursively remove it.
  await fs.mkdir(blocked);await fs.writeFile(sentinel,'untouched');
  await fs.writeFile(path.join(dir,'frame.bin'),'old preview');await fs.writeFile(path.join(dir,'other.txt'),'retain');
  const publish=modPreviewFrame(dir),frame=Buffer.concat([Buffer.from('12345678-1234-1234-1234-123456789abc'),Buffer.from([1,1,1,2,3])]);
  assert.equal(await publish(frame),false);assert.equal(await fs.readFile(sentinel,'utf8'),'untouched');
  await fs.rm(blocked,{recursive:true,force:true}); // remove only the synthetic blocker created above
  assert.equal(await publish(frame),true,'next owned preview must recover without restarting the launcher');
  assert.deepEqual(await fs.readFile(file),frame);
  assert.equal(await publish(new Uint8Array(0)),true);await assert.rejects(fs.stat(file),{code:'ENOENT'});
  assert.deepEqual(await fs.readdir(dir),['other.txt']);assert.equal(await fs.readFile(path.join(dir,'other.txt'),'utf8'),'retain');
 } finally {await fs.rm(dir,{recursive:true,force:true});}
});


test('aliased parent remains denied even when the child directory is ordinary',async()=>{
 const root=await ordinaryFixture('mod-preview-parent-redirect-');
 try{
  const real=path.join(root,'actual-parent'),alias=path.join(root,'alias-parent'),child=path.join(real,'bridge');
  await fs.mkdir(child,{recursive:true});const old=path.join(child,'frame.bin');await fs.writeFile(old,'retain');
  await fs.symlink(real,alias,'junction');
  const publish=modPreviewFrame(path.join(alias,'bridge'));
  assert.equal(await publish(new Uint8Array(0)),false);
  assert.equal(await fs.readFile(old,'utf8'),'retain');assert.deepEqual(await fs.readdir(child),['frame.bin']);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
