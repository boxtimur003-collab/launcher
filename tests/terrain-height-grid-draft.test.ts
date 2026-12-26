import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TERRAIN_HEIGHT_GRID_VISUAL_READY,validateCachedHeightGrid,projectCachedHeightGrid,type CachedHeightGridDraft} from '../src/shared/terrainHeightGridDraft';
function fixture():CachedHeightGridDraft{
 const offsets:(number|null)[]=Array(1024).fill(null);for(let z=0;z<32;z++)for(let x=0;x<32;x++)if(x<16||z<16)offsets[z*32+x]=x===0&&z===0?0:80+x-z;
 return {source:'cached-world-surface-heightmap',minecraftVersion:'1.20.1',dataVersion:3465,minY:-64,worldHeight:384,width:32,depth:32,heightOffsets:offsets,decodedChunks:3};
}
test('dormant height grid projection stays bounded, preserves missing/empty samples, no extrapolated faces',()=>{
 assert.equal(TERRAIN_HEIGHT_GRID_VISUAL_READY,false);const grid=fixture(),before=JSON.stringify(grid),shape=projectCachedHeightGrid(grid);assert.ok(shape);assert.equal(JSON.stringify(grid),before);assert.equal(shape.missing,256);assert.equal(shape.empty,1);assert.equal(shape.positive,767);
 assert.equal(shape.faces.filter(f=>f.kind==='missing').length,256);assert.equal(shape.faces.filter(f=>f.kind==='empty').length,1);assert.equal(shape.faces.filter(f=>f.kind==='surface').length,767);assert.ok(shape.faces.length<=3072);assert.ok(shape.canvasWidth<=682&&shape.canvasHeight<=517);assert.ok(Object.isFrozen(shape)&&Object.isFrozen(shape.faces));
 for(const f of shape.faces){assert.match(f.points,/^\d+(?:\.\d+)?,\d+(?:\.\d+)?(?: \d+(?:\.\d+)?,\d+(?:\.\d+)?){3}$/);for(const point of f.points.split(' ')){const [x,y]=point.split(',').map(Number);assert.ok(x>=0&&x<=shape.canvasWidth&&y>=0&&y<=shape.canvasHeight);}}
 const simple={...grid,width:16 as const,depth:16 as const,decodedChunks:1,heightOffsets:Array(256).fill(10)};const flat=projectCachedHeightGrid(simple);assert.ok(flat);assert.equal(flat.faces.length,256);assert.ok(flat.faces.every(f=>f.kind==='surface'));
 const zero=projectCachedHeightGrid({...simple,heightOffsets:Array(256).fill(0)});assert.ok(zero);assert.equal(zero.empty,256);assert.equal(zero.minPositive,null);assert.ok(!zero.faces.some(f=>f.kind.startsWith('relative-step')));
});
test('cached grid rejects invalid types, wrong version/dimensions, malformed holes, unknown keys and accessors without executing getters',()=>{
 const g=fixture(),cases:unknown[]=[null,[],{...g,seed:1234},{...g,xPos:20},{...g,source:'blocks'},{...g,dataVersion:3955},{...g,width:64},{...g,decodedChunks:4},{...g,heightOffsets:[...g.heightOffsets,0]},{...g,heightOffsets:Array(1025)},{...g,heightOffsets:g.heightOffsets.map((v,i)=>i===0?385:v)},{...g,heightOffsets:g.heightOffsets.map((v,i)=>i===0?-1:v)},{...g,heightOffsets:g.heightOffsets.map((v,i)=>i===0?NaN:v)},{...g,heightOffsets:g.heightOffsets.map((v,i)=>i===0?null:v)},{...g,heightOffsets:g.heightOffsets.map((v,i)=>i===0?'80':v)}];
 let getter=false;cases.push(Object.defineProperty({...g},'width',{get(){getter=true;return 32;}}));const a=[...g.heightOffsets];Object.defineProperty(a,'0',{get(){getter=true;return 0;}});cases.push({...g,heightOffsets:a});const extra=[...g.heightOffsets];Object.defineProperty(extra,'seed',{value:1});cases.push({...g,heightOffsets:extra});
 for(const x of cases){assert.equal(validateCachedHeightGrid(x),null);assert.equal(projectCachedHeightGrid(x),null);}assert.equal(getter,false);
});
