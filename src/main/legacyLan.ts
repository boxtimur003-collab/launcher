/** Identify the retired LAN plugin from its actual loader metadata, not a filename. */
import fs from 'node:fs';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';

const MAX_METADATA = 128 * 1024;
const MAX_DIRECTORY = 4 * 1024 * 1024;
const METADATA = new Set(['fabric.mod.json','quilt.mod.json','META-INF/mods.toml','META-INF/neoforge.mods.toml']);

function read(fd:number, length:number, offset:number):Buffer {
  const b=Buffer.alloc(length);
  for(let n=0;n<length;){
    const count=fs.readSync(fd,b,n,length-n,offset+n);
    if(!count)throw new Error('truncated archive');
    n+=count;
  }
  return b;
}

function identifies(name:string, text:string):boolean {
  if(name.endsWith('.json')){
    const value=JSON.parse(text);
    return name==='fabric.mod.json' ? value?.id==='mcwifipnp' : value?.quilt_loader?.id==='mcwifipnp';
  }
  // Match a mod declaration, never a dependency's modId, a filename, or a substring.
  const blocks=text.split(/^\s*\[\[/m);
  return blocks.slice(1).some(b=>/^mods\]\]\s*(?:#.*)?$/m.test(b.split(/\r?\n/,1)[0]??'') &&
    /^\s*modId\s*=\s*(?:"mcwifipnp"|'mcwifipnp')\s*(?:#.*)?$/m.test(b));
}

/** Read only bounded ZIP directory and metadata; never extract or run code from a JAR. */
export function isLegacyLanJar(file:string):boolean {
  let fd:number|undefined;
  try{
    if(!/\.jar(?:\.disabled|\.timor-off)?$/i.test(file) || !fs.lstatSync(file).isFile())return false;
    fd=fs.openSync(file,'r');
    const size=fs.fstatSync(fd).size;
    if(size<22)return false;
    const tail=read(fd,Math.min(size,65557),Math.max(0,size-65557));
    let end=-1;
    for(let i=tail.length-22;i>=0;i--){
      if(tail.readUInt32LE(i)===0x06054b50 && i+22+tail.readUInt16LE(i+20)===tail.length){end=i;break;}
    }
    if(end<0||tail.readUInt16LE(end+4)||tail.readUInt16LE(end+6))return false;
    const entries=tail.readUInt16LE(end+10), length=tail.readUInt32LE(end+12), offset=tail.readUInt32LE(end+16);
    if(entries!==tail.readUInt16LE(end+8)||length>MAX_DIRECTORY||offset+length>size-tail.length+end)return false;
    const dir=read(fd,length,offset);
    const found=new Map<string,{method:number;compressed:number;plain:number;local:number}>();
    for(let i=0,n=0;n<entries;n++){
      if(i+46>dir.length||dir.readUInt32LE(i)!==0x02014b50)return false;
      const nameLength=dir.readUInt16LE(i+28),extra=dir.readUInt16LE(i+30),comment=dir.readUInt16LE(i+32),next=i+46+nameLength+extra+comment;
      if(next>dir.length)return false;
      const name=dir.toString('utf8',i+46,i+46+nameLength);
      if(METADATA.has(name)){
        if(found.has(name)||dir.readUInt16LE(i+8)&1)return false;
        found.set(name,{method:dir.readUInt16LE(i+10),compressed:dir.readUInt32LE(i+20),plain:dir.readUInt32LE(i+24),local:dir.readUInt32LE(i+42)});
      }
      i=next;
    }
    for(const [name,e] of found){
      if(e.plain>MAX_METADATA||e.compressed>MAX_METADATA||e.local+30>offset||![0,8].includes(e.method))continue;
      const h=read(fd,30,e.local);
      if(h.readUInt32LE(0)!==0x04034b50||h.readUInt16LE(8)!==e.method||h.readUInt16LE(6)&1)continue;
      const n=h.readUInt16LE(26),start=e.local+30+n+h.readUInt16LE(28);
      if(start+e.compressed>offset||read(fd,n,e.local+30).toString('utf8')!==name)continue;
      const bytes=read(fd,e.compressed,start);
      const data=e.method===0?bytes:inflateRawSync(bytes,{maxOutputLength:MAX_METADATA});
      if(data.length===e.plain&&identifies(name,data.toString('utf8')))return true;
    }
  }catch{/* malformed, inaccessible or unsupported archive: never modify it */}
  finally{if(fd!==undefined)fs.closeSync(fd);}
  return false;
}

export function activeLegacyLan(gameDir:string):string[]{
  const mods=path.join(gameDir,'mods');
  try{
    if(!fs.lstatSync(mods).isDirectory())return [];
    return fs.readdirSync(mods,{withFileTypes:true}).filter(e=>e.isFile()&&/\.jar$/i.test(e.name)&&isLegacyLanJar(path.join(mods,e.name))).map(e=>e.name).sort();
  }catch{return [];}
}

/** Explicit, reversible choice. Revalidate exact metadata; never delete or overwrite a JAR. */
export function disableLegacyLan(gameDir:string,files:string[]):void{
  const mods=path.join(gameDir,'mods');
  if(!fs.lstatSync(mods).isDirectory())throw new Error('Папка модов недоступна.');
  const plan=files.map(name=>{
    if(!name||name!==path.basename(name)||! /\.jar$/i.test(name))throw new Error('Некорректное имя мода.');
    const file=path.join(mods,name), target=file+'.disabled';
    if(!isLegacyLanJar(file))throw new Error('Старый LAN-мод изменился. Проверьте список модов.');
    if(fs.existsSync(target)||fs.lstatSync(file).isSymbolicLink())throw new Error('Резервная копия уже существует. Проверьте список модов.');
    return {file,target};
  });
  // Link with exclusive destination creation before unlinking the original. If the
  // filesystem cannot create a hard link, leave the original intact and report failure.
  for(const {file,target} of plan){
    fs.linkSync(file,target);
    try{fs.unlinkSync(file);}catch(e){try{fs.unlinkSync(target);}catch{/* original survives */}throw e;}
  }
}
