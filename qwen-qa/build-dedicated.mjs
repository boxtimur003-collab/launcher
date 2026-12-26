/** Synthetic QA only. No installation, runtime compilation or production gate. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const sha=b=>createHash('sha256').update(b).digest('hex');
const same=(a,b)=>a.toLowerCase()===b.toLowerCase();
const sources=[
 ['TimorOwnedAssistantFile.cs','637fd7fc0dfc35f883eb9d24f706499fc7296f4930d173c48e03cbef244dc24c'],
 ['TimorAssistantCleanupProgram.cs','36e568971136f6a5620f27238fdfff5fefc5af9a28a03986ac01283e8c26720b']
];
export async function buildDedicated(stage){
 assert(process.platform==='win32'&&process.arch==='x64');
 assert(same(await fs.realpath(stage),stage));
 const system=process.env.SystemRoot;
 assert(system&&/^[A-Za-z]:\\/.test(system)&&same(path.resolve(system),system));
 const sys=await fs.lstat(system);assert(sys.isDirectory()&&!sys.isSymbolicLink()&&same(await fs.realpath(system),system));
 const compiler=path.join(system,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),cs=await fs.lstat(compiler);
 assert(cs.isFile()&&!cs.isSymbolicLink()&&same(await fs.realpath(compiler),compiler));
 const inputs=[];
 for(const [name,pin] of sources){const p=path.join(root,'native','windows-assistant-cleanup',name),st=await fs.lstat(p);assert(st.isFile()&&!st.isSymbolicLink()&&same(await fs.realpath(p),p)&&sha(await fs.readFile(p))===pin);inputs.push(p);}
 const output=path.join(stage,'TimorAssistantCleanup.exe');
 await promisify(execFile)(compiler,['/nologo','/noconfig','/target:exe','/main:TimorAssistantCleanupProgram','/platform:x64','/optimize+','/debug-','/out:'+output,...inputs],{cwd:stage,windowsHide:true,timeout:120_000,maxBuffer:128*1024}).catch(e=>{const lines=(String(e?.stdout??'')+'\n'+String(e?.stderr??'')).split(/\r?\n/);const diagnostics=lines.map(line=>{const m=line.match(/\berror (CS\d{4}):\s*(.{1,240})$/);if(!m)return null;const token=m[2].match(/(?:type or namespace name|predefined type|type) ['"]([A-Za-z0-9_.]{1,100})['"]/i)?.[1];return {code:m[1],type:token??null};}).filter(Boolean).slice(0,8);console.error('QA_COMPILER_DIAGNOSTICS',JSON.stringify(diagnostics));throw Error('Dedicated helper compile failed');});
 for(let i=0;i<inputs.length;i++)assert.equal(sha(await fs.readFile(inputs[i])),sources[i][1]);
 const st=await fs.lstat(output,{bigint:true});assert(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1n&&st.size>=1024n&&st.size<=65536n&&same(await fs.realpath(output),output));
 const fd=await fs.open(output,'r');let data;
 try{const before=await fd.stat({bigint:true});assert(before.dev===st.dev&&before.ino===st.ino&&before.size===st.size&&before.nlink===1n);data=await fd.readFile();const after=await fd.stat({bigint:true});assert(after.dev===before.dev&&after.ino===before.ino&&after.size===before.size&&after.mtimeNs===before.mtimeNs&&after.ctimeNs===before.ctimeNs&&after.nlink===1n);}finally{await fd.close();}
 assert.equal(BigInt(data.length),st.size);assert.equal(data.toString('ascii',0,2),'MZ');const pe=data.readUInt32LE(0x3c);assert(pe>=64&&pe+26<=data.length&&data.readUInt32LE(pe)===0x4550&&data.readUInt16LE(pe+4)===0x8664&&data.readUInt16LE(pe+24)===0x20b);
 const digest=sha(data);console.log('QA_DEDICATED_BUILD',JSON.stringify({bytes:data.length,sha256:digest}));return {output,digest};
}
