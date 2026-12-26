/** Минимальный читатель/писатель NBT (servers.dat, level.dat). Без внешних зависимостей. */
import zlib from 'node:zlib';

export type Tag =
  | { type: 1 | 2 | 3 | 5 | 6; value: number }
  | { type: 4; value: bigint }
  | { type: 7; value: Buffer }
  | { type: 8; value: string; raw?: Buffer }
  | { type: 9; itemType: number; value: Tag[] }
  | { type: 10; value: Map<string, Tag> }
  | { type: 11; value: number[] }
  | { type: 12; value: bigint[] };

export function parseNbt(input: Buffer, strictWorld=false): Map<string, Tag> {
  const buf = input[0] === 0x1f && input[1] === 0x8b ? zlib.gunzipSync(input,strictWorld?{maxOutputLength:4*1024*1024}:undefined) : input;
  if(strictWorld&&buf.length>4*1024*1024)throw Error('Повреждённый NBT-файл.');
  let pos = 0, tags=0;
  const take = (n: number): Buffer => {
    if (n < 0 || pos + n > buf.length) throw new Error('Повреждённый NBT-файл.');
    pos += n;
    return buf.subarray(pos - n, pos);
  };
  const u8 = (): number => take(1).readUInt8(0);
  const i32 = (): number => take(4).readInt32BE(0);
  const str = (): Buffer => take(take(2).readUInt16BE(0));
  const read = (type: number, depth: number): Tag => {
    if (depth > 64 || strictWorld && ++tags>250_000) throw new Error('Повреждённый NBT-файл.');
    switch (type) {
      case 1:
        return { type, value: take(1).readInt8(0) };
      case 2:
        return { type, value: take(2).readInt16BE(0) };
      case 3:
        return { type, value: i32() };
      case 4:
        return { type, value: take(8).readBigInt64BE(0) };
      case 5:
        return { type, value: take(4).readFloatBE(0) };
      case 6:
        return { type, value: take(8).readDoubleBE(0) };
      case 7:
        return { type, value: Buffer.from(take(i32())) };
      case 8: {
        // исходные байты сохраняем: Java пишет «modified UTF-8», эмодзи иначе испортятся
        const raw = Buffer.from(str());
        return { type, value: raw.toString('utf8'), raw };
      }
      case 9: {
        const itemType = u8();
        const n = i32();
        if(strictWorld&&(n<0||n>250_000||itemType>12||itemType===0&&n!==0))throw Error('Повреждённый NBT-файл.');
        const value: Tag[] = [];
        for (let i = 0; i < n; i++) value.push(read(itemType, depth + 1));
        return { type, itemType, value };
      }
      case 10: {
        const value = new Map<string, Tag>();
        for (let t = u8(); t !== 0; t = u8()) {
          const name = str().toString('utf8');
          if(strictWorld&&value.has(name))throw Error('Повреждённый NBT-файл.');
          value.set(name, read(t, depth + 1));
        }
        return { type, value };
      }
      case 11: {
        const n = i32();
        if(strictWorld&&(n<0||n>Math.floor((buf.length-pos)/4)))throw Error('Повреждённый NBT-файл.');
        const value: number[] = [];
        for (let i = 0; i < n; i++) value.push(i32());
        return { type, value };
      }
      case 12: {
        const n = i32();
        if(strictWorld&&(n<0||n>Math.floor((buf.length-pos)/8)))throw Error('Повреждённый NBT-файл.');
        const value: bigint[] = [];
        for (let i = 0; i < n; i++) value.push(take(8).readBigInt64BE(0));
        return { type, value };
      }
      default:
        throw new Error('Повреждённый NBT-файл.');
    }
  };
  if (u8() !== 10) throw new Error('Повреждённый NBT-файл.');
  str();
  const root=(read(10, 0) as Extract<Tag, { type: 10 }>).value;
  if(strictWorld&&pos!==buf.length)throw Error('Повреждённый NBT-файл.');
  return root;
}

export function writeNbt(root: Map<string, Tag>): Buffer {
  const out: Buffer[] = [];
  const num = (n: number, fn: (b: Buffer) => void): void => {
    const b = Buffer.alloc(n);
    fn(b);
    out.push(b);
  };
  const u8 = (v: number): void => num(1, (b) => b.writeUInt8(v));
  const i32 = (v: number): void => num(4, (b) => b.writeInt32BE(v));
  const i64 = (v: bigint): void => num(8, (b) => b.writeBigInt64BE(v));
  const str = (s: Buffer): void => {
    num(2, (b) => b.writeUInt16BE(s.length));
    out.push(s);
  };
  const write = (t: Tag): void => {
    switch (t.type) {
      case 1:
        return num(1, (b) => b.writeInt8(t.value));
      case 2:
        return num(2, (b) => b.writeInt16BE(t.value));
      case 3:
        return i32(t.value);
      case 4:
        return i64(t.value);
      case 5:
        return num(4, (b) => b.writeFloatBE(t.value));
      case 6:
        return num(8, (b) => b.writeDoubleBE(t.value));
      case 7:
        i32(t.value.length);
        out.push(t.value);
        return;
      case 8:
        return str(t.raw ?? Buffer.from(t.value, 'utf8'));
      case 9:
        u8(t.itemType);
        i32(t.value.length);
        t.value.forEach(write);
        return;
      case 10:
        for (const [k, v] of t.value) {
          u8(v.type);
          str(Buffer.from(k, 'utf8'));
          write(v);
        }
        return u8(0);
      case 11:
        i32(t.value.length);
        t.value.forEach(i32);
        return;
      case 12:
        i32(t.value.length);
        t.value.forEach(i64);
        return;
    }
  };
  u8(10);
  str(Buffer.alloc(0));
  write({ type: 10, value: root });
  return Buffer.concat(out);
}
