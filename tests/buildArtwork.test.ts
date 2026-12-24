import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { BUILD_ARTWORK, BUILD_ICONS, isBuildArtwork, isBuildIcon, normalizeBuildArtwork, normalizeBuildIcon, readIconArtwork } from '../src/shared/buildArtwork';
test('nine stable, distinct illustrated presets',()=>{
 assert.equal(BUILD_ARTWORK.length,9);assert.equal(new Set(BUILD_ARTWORK.map(x=>x.id)).size,9);
 for(const p of BUILD_ARTWORK){ assert.ok(isBuildArtwork(p.id));assert.equal(normalizeBuildArtwork(p.id),p.id); }
});
test('legacy, unknown and unsafe paths default to ordinary cover',()=>{
 for(const bad of [undefined,null,'','../file.png','https://x.test/file','__proto__',8,{}]) assert.equal(normalizeBuildArtwork(bad),null);
});

test('legacy icon follows explicit old preset and new icon values remain independent',()=>{
 assert.equal(readIconArtwork(undefined,'lake'),'lake');
 assert.equal(readIconArtwork(undefined,undefined),null);
 assert.equal(readIconArtwork(null,'lake'),null);
 assert.equal(readIconArtwork('cat','lake'),'cat');
 assert.equal(readIconArtwork('../unsafe','lake'),null);
});

test('new square icons are validated independently and cannot become covers',()=>{
 assert.equal(BUILD_ICONS.length,9);assert.equal(new Set(BUILD_ICONS.map(p=>p.id)).size,9);
 for(const {id} of BUILD_ICONS){
  assert.ok(isBuildIcon(id));assert.equal(normalizeBuildIcon(id),id);
  assert.equal(normalizeBuildArtwork(id),null);assert.equal(readIconArtwork(id,'lake'),id);
  assert.equal(readIconArtwork(undefined,id),null);
 }
 for(const bad of [undefined,null,'','../file.png','https://x.test/file','__proto__',8,{}]) assert.equal(normalizeBuildIcon(bad),null);
});

test('all new icon assets are separate, locally bundled small WebP illustrations',()=>{
 const covers = new Set(BUILD_ARTWORK.map(({id})=>createHash('sha256').update(readFileSync(`src/renderer/assets/build-art/${id}.webp`)).digest('hex')));
 const icons = BUILD_ICONS.map(({id})=>{
  const data=readFileSync(`src/renderer/assets/build-icons/${id}.webp`);
  assert.equal(data.subarray(8,12).toString('ascii'),'WEBP');
  assert.ok(data.length<24_000);
  const hash=createHash('sha256').update(data).digest('hex');assert.ok(!covers.has(hash));return hash;
 });
 assert.equal(new Set(icons).size,BUILD_ICONS.length);
});
