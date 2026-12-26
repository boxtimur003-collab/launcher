import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import AdmZip from 'adm-zip';
import {writeNbt,type Tag} from '../src/main/nbt';
import {validateWorldZipLayout} from '../src/main/worldZipLayout';
import {importWorldZip} from '../src/main/worldImport';
const MiB=1024**2;
const layout=(bytes:Buffer)=>validateWorldZipLayout(bytes,2*1024*MiB,64*MiB,20_000);
const level=()=>writeNbt(new Map<string,Tag>([['Data',{type:10,value:new Map<string,Tag>([['LevelName',{type:8,value:'Fixture'}],['DataVersion',{type:3,value:3465}]])}]]));
function fixture(){
 const root=fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()),'timor-zip-layout-')),game=path.join(root,'game'),archive=path.join(root,'fixture.zip');
 fs.mkdirSync(game);let reviews=0;
 const run=(bytes:Buffer)=>{fs.writeFileSync(archive,bytes);return importWorldZip(game,archive,{assertCurrent(){},confirm:async()=>{reviews++;return true;}});};
 return {root,game,archive,run,reviews:()=>reviews,close:()=>fs.rmSync(root,{recursive:true,force:true})};
}
function standard(entries:Record<string,Buffer|string>):Buffer{
 const zip=new AdmZip();for(const [name,value] of Object.entries(entries))zip.addFile(name,Buffer.from(value));return zip.toBuffer();
}
/** A minimal ordinary UTF-8/deflate ZIP with optional 12/16-byte descriptor. */
function descriptorZip(name:string,data:Buffer,signature:boolean):Buffer{
 const rawName=Buffer.from(name),compressed=zlib.deflateRawSync(data),crc=zlib.crc32(data),flags=0x808;
 const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(flags,6);local.writeUInt16LE(8,8);local.writeUInt16LE(rawName.length,26);
 const descriptor=Buffer.alloc(signature?16:12),at=signature?4:0;
 if(signature)descriptor.writeUInt32LE(0x08074b50,0);
 descriptor.writeUInt32LE(crc,at);descriptor.writeUInt32LE(compressed.length,at+4);descriptor.writeUInt32LE(data.length,at+8);
 const centralAt=local.length+rawName.length+compressed.length+descriptor.length,central=Buffer.alloc(46);
 central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(flags,8);central.writeUInt16LE(8,10);
 central.writeUInt32LE(crc,16);central.writeUInt32LE(compressed.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(rawName.length,28);
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);
 end.writeUInt32LE(central.length+rawName.length,12);end.writeUInt32LE(centralAt,16);
 return Buffer.concat([local,rawName,compressed,descriptor,central,rawName,end]);
}
test('ordinary UTF-8 ZIP data descriptors are validated and imported, no full-pack installer involved',async t=>{
 const f=fixture();t.after(f.close);
 for(const signature of [true,false]){
  const bytes=descriptorZip('мир/level.dat',level(),signature);
  assert.equal(layout(bytes)[0].name,'мир/level.dat');
  assert.ok(await f.run(bytes));
 }
 assert.deepEqual(fs.readdirSync(path.join(f.game,'saves')).sort(),['Fixture','Fixture (2)']);
});
test('local/central name and CRC disagreements, overlapping ranges, encrypted flags and ZIP64 fail before approval',async t=>{
 const f=fixture();t.after(f.close);
 const valid=standard({'level.dat':level(),'data/example.dat':'x'}),central=valid.indexOf(Buffer.from([0x50,0x4b,1,2]));
 const mutate=(change:(b:Buffer)=>void)=>{const copy=Buffer.from(valid);change(copy);return copy;};
 const local=valid.readUInt32LE(central+42),next=central+46+valid.readUInt16LE(central+28)+valid.readUInt16LE(central+30)+valid.readUInt16LE(central+32);
 const cases=[
  mutate(b=>{b[local+30]^=1;}),
  mutate(b=>b.writeUInt32LE((b.readUInt32LE(central+16)^1)>>>0,central+16)),
  mutate(b=>b.writeUInt32LE(local,next+42)),
  mutate(b=>b.writeUInt16LE(b.readUInt16LE(central+8)|1,central+8)),
  mutate(b=>b.writeUInt32LE(0xffffffff,central+42)),
  mutate(b=>b.writeUInt16LE(1,b.length-22+4))
 ];
 for(const bytes of cases)await assert.rejects(f.run(bytes));
 assert.equal(f.reviews(),0);assert.equal(fs.existsSync(path.join(f.game,'saves')),false);
});
test('corrupt data descriptor cannot pass a valid central-directory CRC',async t=>{
 const f=fixture();t.after(f.close);const valid=descriptorZip('level.dat',level(),true);
 const marker=valid.lastIndexOf(Buffer.from([0x50,0x4b,7,8]));
 assert.ok(marker>0);const bad=Buffer.from(valid);bad.writeUInt32LE((bad.readUInt32LE(marker+4)^1)>>>0,marker+4);
 await assert.rejects(f.run(bad),/descriptor/);assert.equal(f.reviews(),0);
});
test('strict level metadata and Windows device-name aliases fail before approval',async t=>{
 const f=fixture();t.after(f.close);
 const badLevel=Buffer.concat([level(),Buffer.from([1,2])]);
 for(const bytes of [
  standard({'level.dat':badLevel}),
  standard({'level.dat':level(),'data/CON .txt':'danger'}),
  standard({'level.dat':level(),'data/CONOUT$.dat':'danger'}),
  standard({'level.dat':level(),'data/COM¹.dat':'danger'})
 ])await assert.rejects(f.run(bytes));
 assert.equal(f.reviews(),0);
});
test('embedded packs cannot hide an unsupported executable in metadata directories',async t=>{
 const f=fixture();t.after(f.close);
 const nested=standard({'pack.mcmeta':'{"pack":{"pack_format":48,"description":"fixture"}}','__MACOSX/unknown.exe':'fixture'});
 await assert.rejects(f.run(standard({'level.dat':level(),'datapacks/test.zip':nested})),/неподдерживаемый/);
 assert.equal(f.reviews(),0);assert.equal(fs.existsSync(path.join(f.game,'saves')),false);
});
