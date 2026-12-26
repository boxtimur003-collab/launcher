import {test} from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import AdmZip from 'adm-zip';
import {writeNbt,type Tag} from '../src/main/nbt';
import {decodeTinyTerrainRegionDraft,WORLD_TERRAIN_PREVIEW_READY,TERRAIN_REGION_LIMIT} from '../src/main/worldTerrainDraft';
import {previewTinyWorldTerrainDraft} from '../src/main/worldImport';
const SECTOR=4096;
const compound=(value:Record<string,Tag>):Tag=>({type:10,value:new Map(Object.entries(value))});
const str=(value:string):Tag=>({type:8,value});const n=(value:number):Tag=>({type:3,value});
function level(options:{version?:string;dv?:number;pack?:string;type?:string}={}):Buffer{
 return zlib.gzipSync(writeNbt(new Map([['Data',compound({LevelName:str('Original synthetic QA world'),DataVersion:n(options.dv??3465),Version:compound({Name:str(options.version??'1.20.1')}),DataPacks:compound({Enabled:{type:9,itemType:8,value:[str(options.pack??'vanilla')]},Disabled:{type:9,itemType:8,value:[]}}),WorldGenSettings:compound({dimensions:compound({'minecraft:overworld':compound({type:str(options.type??'minecraft:overworld'),generator:compound({type:str('minecraft:noise'),settings:str('minecraft:overworld')})})})})})]])));
}
function packHeight(heights:number[]):bigint[]{const words=Array<bigint>(37).fill(0n);for(let i=0;i<heights.length;i++)words[Math.floor(i/7)]|=BigInt(heights[i])<<BigInt(9*(i%7));return words.map(v=>BigInt.asIntN(64,v));}
function chunk(x:number,z:number,heights:number[],overrides:Record<string,Tag>={}):Buffer{
 return writeNbt(new Map(Object.entries({DataVersion:n(3465),xPos:n(x),zPos:n(z),yPos:n(-4),Status:str('minecraft:full'),Heightmaps:compound({WORLD_SURFACE:{type:12,value:packHeight(heights)}}),...overrides})));
}
function region(chunks:{x:number;z:number;raw:Buffer;compression?:number;compressed?:Buffer}[]):Buffer{
 const header=Buffer.alloc(SECTOR*2),blocks:Buffer[]=[header];let offset=2;
 for(const row of chunks){const payload=row.compressed??zlib.deflateSync(row.raw),size=payload.length+5,count=Math.ceil(size/SECTOR),b=Buffer.alloc(count*SECTOR);b.writeUInt32BE(payload.length+1,0);b[4]=row.compression??2;payload.copy(b,5);const idx=(row.x+row.z*32)*4;header.writeUIntBE(offset,idx,3);header[idx+3]=count;blocks.push(b);offset+=count;}
 return Buffer.concat(blocks);
}
const heights=(base=0)=>Array.from({length:256},(_,i)=>(base+i)%385);
const regionOne=()=>region([{x:0,z:0,raw:chunk(0,0,heights())}]);
function archive(bytes:Buffer,levelBytes=level(),extras:Record<string,Buffer>={},prefix='wrapped/'):Buffer{
 const z=new AdmZip();z.addFile(prefix+'level.dat',levelBytes);z.addFile(prefix+'region/r.0.0.mca',bytes);for(const [p,b] of Object.entries(extras))z.addFile(p,b);return z.toBuffer();
}
test('dormant real-format synthetic compact region decodes 9-bit known elevation offsets and leaves holes null',async()=>{
 assert.equal(WORLD_TERRAIN_PREVIEW_READY,false);
 const a=heights(0),b=heights(129);a[6]=384;a[7]=1;a[255]=383;
 const bytes=region([{x:0,z:0,raw:chunk(0,0,a)},{x:1,z:1,raw:chunk(1,1,b)}]);
 for(const prefix of ['', 'wrapped/']){
  const snapshot=archive(bytes,level(),{},prefix),before=Buffer.from(snapshot);const result=await previewTinyWorldTerrainDraft(snapshot);assert.ok(result);assert.deepEqual(snapshot,before);
  assert.equal(result.source,'cached-world-surface-heightmap');assert.equal(result.minecraftVersion,'1.20.1');assert.equal(result.minY,-64);assert.equal(result.worldHeight,384);assert.equal(result.width,32);assert.equal(result.depth,32);assert.equal(result.decodedChunks,2);assert.ok(Object.isFrozen(result)&&Object.isFrozen(result.heightOffsets));
  for(let z=0;z<32;z++)for(let x=0;x<32;x++){const expected=x<16&&z<16?a[z*16+x]:x>=16&&z>=16?b[(z-16)*16+x-16]:null;assert.equal(result.heightOffsets[z*32+x],expected);}
  assert.equal(result.heightOffsets[0],0);assert.equal(result.heightOffsets[6],384);assert.equal(result.heightOffsets[7],1);assert.equal(result.heightOffsets[15*32+15],383);assert.deepEqual(Object.keys(result).sort(),['dataVersion','decodedChunks','depth','heightOffsets','minY','minecraftVersion','source','width','worldHeight']);
 }
});
test('region coordinates checked against actual chunk NBT; no coordinate output',()=>{
 const b=region([{x:31,z:0,raw:chunk(-1,64,heights())}]);const result=decodeTinyTerrainRegionDraft(b,'r.-1.2.mca');assert.ok(result);assert.equal(result.width,16);assert.equal(result.depth,16);assert.deepEqual(result.heightOffsets,heights());assert.equal(decodeTinyTerrainRegionDraft(b,'r.0.2.mca'),null);assert.equal(decodeTinyTerrainRegionDraft(b,'r.-01.2.mca'),null);
});
test('terrain decoder fails closed on malformed sector headers, overlap, length, bounds and unsupported compression',()=>{
 const valid=regionOne();
 const cases:Buffer[]=[valid.subarray(0,valid.length-1),Buffer.alloc(TERRAIN_REGION_LIMIT+SECTOR),Buffer.alloc(2*SECTOR)];
 for(const mutate of [(b:Buffer)=>b.writeUIntBE(1,0,3),(b:Buffer)=>b[3]=0,(b:Buffer)=>b.writeUIntBE(255,0,3),(b:Buffer)=>b.writeUInt32BE(0,2*SECTOR),(b:Buffer)=>b.writeUInt32BE(100000,2*SECTOR),(b:Buffer)=>b[2*SECTOR+4]=0x82,(b:Buffer)=>b[2*SECTOR+4]=1,(b:Buffer)=>b[2*SECTOR+4]=3,(b:Buffer)=>b[2*SECTOR+4]=4,(b:Buffer)=>b.copy(b,4,0,4)]){const x=Buffer.from(valid);mutate(x);cases.push(x);}
 cases.push(Buffer.concat([valid,Buffer.alloc(SECTOR)]));
 for(const bytes of cases)assert.equal(decodeTinyTerrainRegionDraft(bytes,'r.0.0.mca'),null);
 const far=region([{x:0,z:0,raw:chunk(0,0,heights())},{x:3,z:0,raw:chunk(3,0,heights())}]);assert.equal(decodeTinyTerrainRegionDraft(far,'r.0.0.mca'),null);
 const many=region(Array.from({length:5},(_,i)=>({x:i,z:0,raw:chunk(i,0,heights())})));assert.equal(decodeTinyTerrainRegionDraft(many,'r.0.0.mca'),null);
});
test('strict chunk metadata rejects stale/unsupported/forged heights, malformed or excessive deflate and NBT',()=>{
 const h=heights(),good=chunk(0,0,h),packed=packHeight(h);const badWords=[packed.slice(0,36),[...packed,0n],packed.map((v,i)=>i===0?BigInt.asIntN(64,v|(1n<<63n)):v),packed.map((v,i)=>i===36?v|(1n<<36n):v)];
 const duplicate=Buffer.concat([good.subarray(0,-1),good.subarray(3,3+1+2+'DataVersion'.length+4),Buffer.from([0])]);
 const cases=[duplicate,chunk(0,0,h,{DataVersion:n(3463)}),chunk(0,0,h,{Status:str('minecraft:features')}),chunk(0,0,h,{yPos:n(0)}),chunk(1,0,h),chunk(0,0,h,{Heightmaps:compound({})}),chunk(0,0,h.map((v,i)=>i===4?385:v)),...badWords.map(value=>chunk(0,0,h,{Heightmaps:compound({WORLD_SURFACE:{type:12,value}})})),good.subarray(0,good.length-1),Buffer.concat([good,Buffer.from([0])]),Buffer.alloc(600*1024)];
 for(const raw of cases)assert.equal(decodeTinyTerrainRegionDraft(region([{x:0,z:0,raw}]),'r.0.0.mca'),null);
 const compressed=zlib.deflateSync(good);for(const payload of [Buffer.from('bad'),compressed.subarray(0,compressed.length-1),Buffer.concat([compressed,Buffer.from([1,2])]),Buffer.concat([compressed,compressed]),Buffer.alloc(300*1024)])assert.equal(decodeTinyTerrainRegionDraft(region([{x:0,z:0,raw:good,compressed:payload}]),'r.0.0.mca'),null);
 const partial=region([{x:0,z:0,raw:good},{x:1,z:0,raw:chunk(1,0,h,{DataVersion:n(0)})}]);assert.equal(decodeTinyTerrainRegionDraft(partial,'r.0.0.mca'),null);
});
test('tiny archive boundary requires complete existing ZIP validation and exact vanilla world metadata',async()=>{
 const b=regionOne();for(const z of [archive(b,level({version:'1.20.2'})),archive(b,level({dv:3463})),archive(b,level({pack:'custom-pack'})),archive(b,level({type:'custom:overworld'})),archive(b,level(),{'wrapped/DIM-1/region/r.0.0.mca':b}),archive(b,level(),{'wrapped/datapacks/demo.zip':Buffer.from('not a pack')}),archive(b,level(),{'extra.exe':Buffer.from('not executable')}),archive(Buffer.alloc(TERRAIN_REGION_LIMIT+SECTOR)),archive(Buffer.alloc(2*1024*1024+1)),Buffer.alloc(2*1024*1024+1)])assert.equal(await previewTinyWorldTerrainDraft(z),null);
 const invalid=archive(b);const prefix=Buffer.from('wrapped/region/r.0.0.mca');const index=invalid.indexOf(prefix);assert.ok(index>=0);invalid[index]=0x2e;assert.equal(await previewTinyWorldTerrainDraft(invalid),null);
});
