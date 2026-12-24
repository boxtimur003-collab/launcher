import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILD_ARTWORK, isBuildArtwork, normalizeBuildArtwork, readIconArtwork } from '../src/shared/buildArtwork';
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
