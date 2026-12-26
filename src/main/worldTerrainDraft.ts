/** Dormant read-only metadata proof, not a world parser or a block renderer.
 * Input must be the exact root overworld region from a validated vanilla
 * Java 1.20.1 archive. No paths, devices, network or file operations here. */
import zlib from 'node:zlib';
import {parseNbt,type Tag} from './nbt';
export const WORLD_TERRAIN_PREVIEW_READY=false;
export const TERRAIN_REGION_LIMIT=1024*1024;
const SECTOR=4096,COMPRESSED_LIMIT=256*1024,INFLATED_LIMIT=512*1024,MAX_CHUNKS=4;
const VERSION=3465,MIN_Y=-64,HEIGHT=384;
export interface TerrainHeightPreviewDraft {
 readonly source:'cached-world-surface-heightmap';readonly minecraftVersion:'1.20.1';readonly dataVersion:3465;
 readonly minY:-64;readonly worldHeight:384;readonly width:number;readonly depth:number;
 /** Relative X-fast grid of cached height offsets. 0=empty column, null=missing chunk.
  * No absolute chunk coordinates, block types, textures or seed. */
 readonly heightOffsets:readonly (number|null)[];readonly decodedChunks:number;
}
const invalid=()=>new Error('Terrain preview unavailable');
function need(test:unknown):asserts test{if(!test)throw invalid();}
const integer=(tag:Tag|undefined):number|null=>tag?.type===3?tag.value:null;
const text=(tag:Tag|undefined):string|null=>tag?.type===8?tag.value:null;
function packedHeights(tag:Tag|undefined):number[]{
 need(tag?.type===12&&tag.value.length===37);
 const heights:number[]=[];
 for(const signed of tag.value){
  const word=BigInt.asUintN(64,signed),count=Math.min(7,256-heights.length);
  need(count>0&&word>>BigInt(9*count)===0n); // padding incl final unused entries
  for(let i=0;i<count;i++){
   const value=Number((word>>BigInt(i*9))&511n);need(value<=HEIGHT);heights.push(value);
  }
 }
 need(heights.length===256);return heights;
}
function chunkHeights(region:Buffer,offset:number,count:number,expectedX:number,expectedZ:number):number[]{
 const start=offset*SECTOR,allocated=count*SECTOR,length=region.readUInt32BE(start);
 // Length includes compression byte; only normal inline zlib type 2 is accepted.
 need(length>=2&&length-1<=COMPRESSED_LIMIT&&length+4<=allocated&&Math.ceil((length+4)/SECTOR)===count&&region[start+4]===2);
 const compressed=region.subarray(start+5,start+4+length);
 const result=zlib.inflateSync(compressed,{info:true,maxOutputLength:INFLATED_LIMIT}) as unknown as {buffer:Buffer;engine:{bytesWritten:number}};
 need(Buffer.isBuffer(result.buffer)&&result.buffer.length>0&&result.buffer.length<=INFLATED_LIMIT&&result.engine.bytesWritten===compressed.length&&result.buffer[0]===10);
 const root=parseNbt(result.buffer,true);
 need(integer(root.get('DataVersion'))===VERSION&&integer(root.get('xPos'))===expectedX&&integer(root.get('zPos'))===expectedZ&&integer(root.get('yPos'))===-4&&text(root.get('Status'))==='minecraft:full');
 const map=root.get('Heightmaps');need(map?.type===10);
 return packedHeights(map.value.get('WORLD_SURFACE'));
}
/** Test-only pure decoding of a compact, tiny already-validated region. */
export function decodeTinyTerrainRegionDraft(region:Buffer,filename:string):TerrainHeightPreviewDraft|null{
 try{
  const match=/^r\.(0|-?[1-9]\d{0,4})\.(0|-?[1-9]\d{0,4})\.mca$/.exec(filename);
  need(match&&Buffer.isBuffer(region)&&region.length>=3*SECTOR&&region.length<=TERRAIN_REGION_LIMIT&&region.length%SECTOR===0);
  const rx=Number(match[1]),rz=Number(match[2]);need(Math.abs(rx)<=58593&&Math.abs(rz)<=58593);
  const sectors=region.length/SECTOR,occupied=new Set<number>([0,1]),records:{x:number;z:number;offset:number;count:number}[]=[];
  for(let i=0;i<1024;i++){
   const offset=region.readUIntBE(i*4,3),count=region[i*4+3];if(!offset&&!count)continue;
   need(offset>=2&&count>=1&&offset+count<=sectors&&records.length<MAX_CHUNKS);
   for(let j=offset;j<offset+count;j++){need(!occupied.has(j));occupied.add(j);}
   records.push({x:i%32,z:Math.floor(i/32),offset,count});
  }
  // Tiny compact fixture only: no unused sectors and no empty region.
  need(records.length>0&&occupied.size===sectors);
  const x0=Math.min(...records.map(r=>r.x)),z0=Math.min(...records.map(r=>r.z));
  const width=16*(Math.max(...records.map(r=>r.x))-x0+1),depth=16*(Math.max(...records.map(r=>r.z))-z0+1);
  need(width<=32&&depth<=32);
  const heightOffsets:(number|null)[]=Array(width*depth).fill(null);
  // Reject the entire preview if any stored chunk fails; never fabricate or
  // interpolate an elevation or return a partly parsed malformed region.
  for(const r of records){
   const heights=chunkHeights(region,r.offset,r.count,rx*32+r.x,rz*32+r.z);
   for(let z=0;z<16;z++)for(let x=0;x<16;x++)heightOffsets[((r.z-z0)*16+z)*width+(r.x-x0)*16+x]=heights[z*16+x];
  }
  return Object.freeze({source:'cached-world-surface-heightmap',minecraftVersion:'1.20.1',dataVersion:VERSION,minY:MIN_Y,worldHeight:HEIGHT,width,depth,heightOffsets:Object.freeze(heightOffsets),decodedChunks:records.length});
 }catch{return null;}
}
