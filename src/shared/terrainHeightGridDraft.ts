/** Dormant renderer contract for a bounded, relative cached-height grid only.
 * No environment, file, network, texture, block model or renderer bridge. */
export const TERRAIN_HEIGHT_GRID_VISUAL_READY=false;
export interface CachedHeightGridDraft {
 readonly source:'cached-world-surface-heightmap';readonly minecraftVersion:'1.20.1';readonly dataVersion:3465;
 readonly minY:-64;readonly worldHeight:384;readonly width:16|32;readonly depth:16|32;
 readonly heightOffsets:readonly (number|null)[];readonly decodedChunks:number;
}
const KEYS=['source','minecraftVersion','dataVersion','minY','worldHeight','width','depth','heightOffsets','decodedChunks'] as const;
function ownValue(object:object,key:PropertyKey):unknown {const d=Object.getOwnPropertyDescriptor(object,key);if(!d||!Object.hasOwn(d,'value'))throw Error('height grid value');return d.value;}
/** Defensive display validation for a future structured-clone boundary.
 * This is not a sandbox for arbitrary JavaScript objects or a file parser. */
export function validateCachedHeightGrid(input:unknown):CachedHeightGridDraft|null{
 try{
  if(!input||typeof input!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(input)))return null;
  const keys=Reflect.ownKeys(input);if(keys.length!==KEYS.length||!KEYS.every(k=>keys.includes(k)))return null;
  const get=(k:typeof KEYS[number])=>ownValue(input,k);
  if(get('source')!=='cached-world-surface-heightmap'||get('minecraftVersion')!=='1.20.1'||get('dataVersion')!==3465||get('minY')!==-64||get('worldHeight')!==384)return null;
  const width=get('width'),depth=get('depth'),count=get('decodedChunks'),raw=get('heightOffsets');
  if((width!==16&&width!==32)||(depth!==16&&depth!==32)||typeof count!=='number'||!Number.isInteger(count)||count<1||count>4||!Array.isArray(raw)||raw.length!==width*depth)return null;
  if(Reflect.ownKeys(raw).length!==raw.length+1)return null;
  const heights:(number|null)[]=Array.from({length:width*depth},(_,i)=>{const v=ownValue(raw,String(i));if(v===null)return null;if(typeof v!=='number'||!Number.isInteger(v)||v<0||v>384)throw Error('height grid value');return v;});
  let chunks=0;
  for(let cz=0;cz<depth;cz+=16)for(let cx=0;cx<width;cx+=16){let known=0;for(let z=cz;z<cz+16;z++)for(let x=cx;x<cx+16;x++)if(heights[z*width+x]!==null)known++;if(known!==0&&known!==256)return null;if(known)chunks++;}
  if(chunks!==count)return null;
  return Object.freeze({source:'cached-world-surface-heightmap',minecraftVersion:'1.20.1',dataVersion:3465,minY:-64,worldHeight:384,width,depth,decodedChunks:count,heightOffsets:Object.freeze(heights)});
 }catch{return null;}
}
export const HEIGHT_GRID_COLORS={gap:'#17202b',empty:'#2d3948',low:'#457d91',mid:'#64a28d',high:'#b0b47c',highest:'#e3b67d',sideX:'#33505c',sideZ:'#425a5d',line:'#1a2b36',gapLine:'#778396'} as const;
export type HeightGridFaceKind='missing'|'empty'|'surface'|'relative-step-x'|'relative-step-z';
export interface HeightGridFace{readonly kind:HeightGridFaceKind;readonly points:string;readonly fill:string;readonly stroke:string;}
export interface HeightGridProjection{readonly canvasWidth:number;readonly canvasHeight:number;readonly missing:number;readonly empty:number;readonly positive:number;readonly minPositive:number|null;readonly maxPositive:number|null;readonly faces:readonly HeightGridFace[];}
/** Fixed isometric projection of relative offsets only. Top facets are discrete;
 * side joins exist only where two positive known adjacent columns meet. No
 * guessed walls, missing-data interpolation, actual block faces or textures. */
export function projectCachedHeightGrid(input:unknown):HeightGridProjection|null{
 const g=validateCachedHeightGrid(input);if(!g)return null;
 const {width,depth,heightOffsets:h}=g;const unitX=10,unitY=5,elevation=.25,margin=21;
 const canvasWidth=(width+depth)*unitX+2*margin,canvasHeight=(width+depth)*unitY+384*elevation+101;
 const px=(x:number,z:number,y:number):string=>`${(depth+x-z)*unitX+margin},${56+384*elevation+(x+z)*unitY-y*elevation}`;
 const quad=(x:number,z:number,y:number)=>[px(x,z,y),px(x+1,z,y),px(x+1,z+1,y),px(x,z+1,y)].join(' ');
 const faces:HeightGridFace[]=[];let missing=0,empty=0,positive=0,minPositive:number|null=null,maxPositive:number|null=null;
 const add=(kind:HeightGridFaceKind,points:string,fill:string,stroke:string=HEIGHT_GRID_COLORS.line)=>faces.push(Object.freeze({kind,points,fill,stroke}));
 // The plane identifies holes as absent samples, not flat terrain. Draw plane
 // marks behind the discrete height facets; they are never joined to them.
 for(let z=0;z<depth;z++)for(let x=0;x<width;x++){
  const v=h[z*width+x];if(v===null){missing++;add('missing',quad(x,z,0),HEIGHT_GRID_COLORS.gap,HEIGHT_GRID_COLORS.gapLine);}else if(v===0){empty++;add('empty',quad(x,z,0),HEIGHT_GRID_COLORS.empty);}
 }
 // Far-to-near painter order, front-facing joins before the surface facet.
 for(let diagonal=0;diagonal<=width+depth-2;diagonal++)for(let z=0;z<depth;z++){
  const x=diagonal-z;if(x<0||x>=width)continue;const v=h[z*width+x];if(v===null||v===0)continue;
  positive++;minPositive=minPositive===null?v:Math.min(minPositive,v);maxPositive=maxPositive===null?v:Math.max(maxPositive,v);
  const vx=x+1<width?h[z*width+x+1]:null,vz=z+1<depth?h[(z+1)*width+x]:null;
  if(vx!==null&&vx>0&&vx<v)add('relative-step-x',[px(x+1,z,v),px(x+1,z+1,v),px(x+1,z+1,vx),px(x+1,z,vx)].join(' '),HEIGHT_GRID_COLORS.sideX);
  if(vz!==null&&vz>0&&vz<v)add('relative-step-z',[px(x,z+1,v),px(x+1,z+1,v),px(x+1,z+1,vz),px(x,z+1,vz)].join(' '),HEIGHT_GRID_COLORS.sideZ);
  add('surface',quad(x,z,v),v<=96?HEIGHT_GRID_COLORS.low:v<=192?HEIGHT_GRID_COLORS.mid:v<=288?HEIGHT_GRID_COLORS.high:HEIGHT_GRID_COLORS.highest);
 }
 return Object.freeze({canvasWidth,canvasHeight,missing,empty,positive,minPositive,maxPositive,faces:Object.freeze(faces)});
}
