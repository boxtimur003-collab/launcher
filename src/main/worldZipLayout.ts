/** Active world-only ZIP layout validator. It does NOT extract entries or enable
 * the dormant full-modpack installer. Reject ambiguous records before AdmZip
 * reads their data. UTF-8/ASCII, store/deflate and ordinary data descriptors
 * are supported; ZIP64, multidisk and path-changing extra fields are not. */
import {TextDecoder} from 'node:util';

const EOCD=0x06054b50, CENTRAL=0x02014b50, LOCAL=0x04034b50, DESCRIPTOR=0x08074b50;
const MAX_TAIL=22+65535, MAX_CENTRAL=16*1024*1024;
const decoder=new TextDecoder('utf-8',{fatal:true});
export interface WorldZipRecord {readonly name:string;readonly size:number;readonly compressedSize:number;readonly method:0|8;readonly crc:number;readonly attrs:number;}
interface Parsed extends WorldZipRecord {readonly offset:number;readonly rawName:Buffer;readonly flags:number;readonly needed:number;}
function need(condition:unknown,message='Неподдерживаемая или повреждённая структура ZIP карты.'):asserts condition{
 if(!condition)throw Error(message);
}
function compatibleExtraFields(extra:Buffer):void{
 // Known non-path metadata only: NTFS times, extended timestamp, UID/GID.
 // ZIP64, Unicode path/name overrides, AES and all unknown fields fail closed.
 const ids=new Set<number>();
 for(let i=0;i<extra.length;){
  need(i+4<=extra.length);
  const id=extra.readUInt16LE(i),size=extra.readUInt16LE(i+2);i+=4;
  need(!ids.has(id)&&[0x000a,0x5455,0x7875,0x5855].includes(id)&&i+size<=extra.length,'Неподдерживаемое дополнительное поле ZIP.');
  ids.add(id);i+=size;
 }
}
function zippedName(raw:Buffer,flags:number):string{
 need(raw.length>0&&raw.length<=2048,'Недопустимое имя файла в ZIP.');
 need((flags&0x800)!==0||raw.every(byte=>byte<128),'Имя файла ZIP должно быть ASCII или UTF-8.');
 try{return decoder.decode(raw);}catch{throw Error('Имя файла ZIP не является корректным UTF-8.');}
}
function methods(flags:number,method:number,needed:number):asserts method is 0|8{
 need((method===0||method===8)&&needed>=10&&needed<=20);
 // UTF-8, optional data descriptor, and deflate speed flags only.
 need((flags&~(0x800|0x8|(method===8?0x6:0)))===0,'Шифрование или неподдерживаемый флаг ZIP.');
}
export function validateWorldZipLayout(bytes:Buffer,maxExpanded:number,maxFile:number,maxEntries:number):readonly WorldZipRecord[]{
 need(Buffer.isBuffer(bytes)&&bytes.length>=22);
 const endCandidates:number[]=[];
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-MAX_TAIL);i--){
  if(bytes.readUInt32LE(i)===EOCD&&i+22+bytes.readUInt16LE(i+20)===bytes.length)endCandidates.push(i);
 }
 need(endCandidates.length===1,'Неоднозначный или отсутствующий конец ZIP.');
 const e=endCandidates[0]!,count=bytes.readUInt16LE(e+10),centralSize=bytes.readUInt32LE(e+12),centralAt=bytes.readUInt32LE(e+16);
 need(bytes.readUInt16LE(e+4)===0&&bytes.readUInt16LE(e+6)===0&&count===bytes.readUInt16LE(e+8),'Многотомный ZIP не поддерживается.');
 need(count>0&&count!==0xffff&&count<=maxEntries,'Архив пуст или содержит слишком много файлов.');
 need(centralSize>=count*46&&centralSize<=MAX_CENTRAL&&centralAt+centralSize===e,'ZIP64, невалидные диапазоны или дополнительные записи в ZIP.');
 const records:Parsed[]=[];let cursor=centralAt,total=0;
 for(let i=0;i<count;i++){
  need(cursor+46<=e&&bytes.readUInt32LE(cursor)===CENTRAL);
  const madeBy=bytes.readUInt16LE(cursor+4),needed=bytes.readUInt16LE(cursor+6),flags=bytes.readUInt16LE(cursor+8),method=bytes.readUInt16LE(cursor+10);
  methods(flags,method,needed);
  const crc=bytes.readUInt32LE(cursor+16),compressedSize=bytes.readUInt32LE(cursor+20),size=bytes.readUInt32LE(cursor+24);
  need(size<=maxFile,'Слишком большой или повреждённый файл в архиве карты.');
  total+=size;need(total<=maxExpanded,'Карта слишком велика в распакованном виде.');
  const nameLength=bytes.readUInt16LE(cursor+28),extraLength=bytes.readUInt16LE(cursor+30),commentLength=bytes.readUInt16LE(cursor+32);
  const disk=bytes.readUInt16LE(cursor+34),attrs=bytes.readUInt32LE(cursor+38),offset=bytes.readUInt32LE(cursor+42);
  need(disk===0&&offset+30<=centralAt&&cursor+46+nameLength+extraLength+commentLength<=e);
  const rawName=bytes.subarray(cursor+46,cursor+46+nameLength),name=zippedName(rawName,flags);
  compatibleExtraFields(bytes.subarray(cursor+46+nameLength,cursor+46+nameLength+extraLength));
  const directory=name.endsWith('/'),mode=(attrs>>>16)&0xf000,dos=attrs&0xffff,platform=madeBy>>>8;
  need([0,3,10,19].includes(platform),'Неподдерживаемая платформа ZIP.');
  need((mode===0||mode===(directory?0x4000:0x8000))&&!(dos&~0x37)&&!(dos&0x10&&!directory),'Символьные ссылки и специальные файлы не поддерживаются.');
  need(!directory||size===0&&compressedSize===0&&method===0&&crc===0,'Каталог ZIP содержит данные.');
  need(method!==0||size===compressedSize,'Несогласованный размер stored ZIP.');
  need(compressedSize!==0||size===0&&crc===0,'Пустая ZIP-запись содержит неверный размер или CRC.');
  records.push({name,rawName,offset,size,compressedSize,method,crc,attrs,flags,needed});
  cursor+=46+nameLength+extraLength+commentLength;
 }
 need(cursor===e,'Лишние данные в центральном каталоге ZIP.');
 const ordered=[...records].sort((a,b)=>a.offset-b.offset);
 let rangeEnd=0;
 for(let i=0;i<ordered.length;i++){
  const r=ordered[i]!,local=r.offset,next=ordered[i+1]?.offset??centralAt;
  need(local===rangeEnd&&local+30<=next&&bytes.readUInt32LE(local)===LOCAL,'Перекрывающиеся записи, скрытые данные или промежуток в ZIP.');
  need(bytes.readUInt16LE(local+4)===r.needed&&bytes.readUInt16LE(local+6)===r.flags&&bytes.readUInt16LE(local+8)===r.method,'Локальный заголовок ZIP не совпадает с центральным.');
  const crc=bytes.readUInt32LE(local+14),compressed=bytes.readUInt32LE(local+18),size=bytes.readUInt32LE(local+22);
  const descriptor=Boolean(r.flags&8),zero=crc===0&&compressed===0&&size===0;
  need((crc===r.crc&&compressed===r.compressedSize&&size===r.size)||(descriptor&&zero),'Локальный размер или CRC ZIP не совпадает с центральным.');
  const nameLength=bytes.readUInt16LE(local+26),extraLength=bytes.readUInt16LE(local+28),data=local+30+nameLength+extraLength;
  need(nameLength===r.rawName.length&&data+r.compressedSize<=next);
  need(bytes.subarray(local+30,local+30+nameLength).equals(r.rawName),'Имя локальной записи ZIP не совпадает с центральным.');
  compatibleExtraFields(bytes.subarray(local+30+nameLength,data));
  const end=data+r.compressedSize;
  if(descriptor){
   const descriptorSize=next-end;
   need(descriptorSize===12||descriptorSize===16,'Некорректный data descriptor ZIP.');
   const at=end+(descriptorSize===16?4:0);
   need((descriptorSize!==16||bytes.readUInt32LE(end)===DESCRIPTOR)&&bytes.readUInt32LE(at)===r.crc&&bytes.readUInt32LE(at+4)===r.compressedSize&&bytes.readUInt32LE(at+8)===r.size,'Размер или CRC data descriptor ZIP не совпадает.');
  }else need(end===next,'Неожиданные данные между записями ZIP.');
  rangeEnd=next;
 }
 need(rangeEnd===centralAt);
 return Object.freeze(records.map(r=>Object.freeze({name:r.name,size:r.size,compressedSize:r.compressedSize,method:r.method,crc:r.crc,attrs:r.attrs})));
}
