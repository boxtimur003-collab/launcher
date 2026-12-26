/** Strict bounded single-profile JSON reader. No revivers, duplicate keys, arbitrary config,
 * or special object prototypes. This module never executes or fetches values. */
export type JsonRecord=Record<string,unknown>;
const bad=():never=>{throw Error('Неподдерживаемый JSON-профиль.');};
export function jsonRecord(v:unknown,required:readonly string[],optional:readonly string[]=[]):JsonRecord{
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.getPrototypeOf(v)!==null)return bad();
 const r=v as JsonRecord;if(!required.every(k=>Object.hasOwn(r,k))||Object.keys(r).some(k=>!required.includes(k)&&!optional.includes(k)))return bad();return r;
}
export function singleJsonProfile(raw:string):JsonRecord{
 if(raw.length===0||raw.length>8192)return bad();
 let i=0,nodes=0;const skip=()=>{while(i<raw.length&&/[ \t\r\n]/.test(raw[i]))i++;};
 const quoted=():string=>{const token=/"(?:[^"\\]|\\.)*"/y;token.lastIndex=i;const m=token.exec(raw);if(!m)return bad();i=token.lastIndex;return JSON.parse(m[0]) as string;};
 const value=(depth:number):unknown=>{
  skip();if(depth>8||++nodes>256)return bad();const c=raw[i];
  if(c==='"')return quoted();
  if(c==='{'){
   i++;skip();const r:JsonRecord=Object.create(null) as JsonRecord;if(raw[i]==='}'){i++;return r;}
   for(;;){skip();const k=quoted();if(Object.hasOwn(r,k)||['__proto__','constructor','prototype'].includes(k))return bad();skip();if(raw[i++]!==':')return bad();r[k]=value(depth+1);skip();const end=raw[i++];if(end==='}')return r;if(end!==',')return bad();}
  }
  if(c==='['){i++;skip();const a:unknown[]=[];if(raw[i]===']'){i++;return a;}
   for(;;){a.push(value(depth+1));skip();const end=raw[i++];if(end===']')return a;if(end!==',')return bad();}
  }
  const atom=/(?:true|false|null|0|[1-9][0-9]*)/y;atom.lastIndex=i;const m=atom.exec(raw);if(!m)return bad();i=atom.lastIndex;const result:unknown=JSON.parse(m[0]);if(typeof result==='number'&&!Number.isSafeInteger(result))return bad();return result;
 };
 let r=value(0);skip();if(i!==raw.length||!r||typeof r!=='object'||Array.isArray(r)||Object.getPrototypeOf(r)!==null)return bad();
 if(Object.hasOwn(r,'outbounds')){const a=jsonRecord(r,['outbounds']).outbounds;if(!Array.isArray(a)||a.length!==1)return bad();r=a[0];}
 if(!r||typeof r!=='object'||Array.isArray(r)||Object.getPrototypeOf(r)!==null)return bad();return r as JsonRecord;
}
export function isUnsupportedXhttpProfile(raw:string):boolean{
 try{
  if(raw.trimStart().startsWith('{')){const r=singleJsonProfile(raw);const t=r.transport,s=r.streamSettings;return (!!t&&typeof t==='object'&&Object.hasOwn(t,'type')&&(t as JsonRecord).type==='xhttp')|| (!!s&&typeof s==='object'&&Object.hasOwn(s,'network')&&['xhttp','splithttp'].includes(String((s as JsonRecord).network)));}
  if(!raw.startsWith('vless://'))return false;
  const q=raw.split('#',1)[0].split('?')[1];return !!q&&new URLSearchParams(q).getAll('type').some(v=>v==='xhttp'||v==='splithttp');
 }catch{return false;}
}
