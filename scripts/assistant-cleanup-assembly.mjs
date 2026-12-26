/** Compile the exact checked-in AI-only native file-identity helper once per Windows build.
 * The application embeds the managed PE bytes and SHA-256; no runtime compiler,
 * temporary executable/script or externally supplied helper. Non-Windows is empty. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';

const same=(a,b)=>a.toLowerCase()===b.toLowerCase();
const source=fileURLToPath(new URL('../native/windows-assistant-cleanup/TimorOwnedAssistantFile.cs',import.meta.url));
const reviewedSourceSha='637fd7fc0dfc35f883eb9d24f706499fc7296f4930d173c48e03cbef244dc24c';
const hash=data=>createHash('sha256').update(data).digest('hex');
const sameId=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
const encode=(data,sha)=>({
  __TIMOR_ASSISTANT_CLEANUP_ASSEMBLY__:JSON.stringify(data),
  __TIMOR_ASSISTANT_CLEANUP_ASSEMBLY_SHA256__:JSON.stringify(sha),
});
export async function assistantCleanupDefine(){
  if(process.platform!=='win32')return encode('','');
  assert.equal(process.arch,'x64','Native assistant cleanup build requires Windows x64');
  const system=process.env.SystemRoot;
  assert.ok(system&&/^[A-Za-z]:\\/.test(system)&&same(path.resolve(system),system),'Canonical Windows system root required');
  const root=await fs.lstat(system);
  assert.ok(root.isDirectory()&&!root.isSymbolicLink()&&same(await fs.realpath(system),system),'Windows system root redirected');
  const compiler=path.join(system,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
  const c=await fs.lstat(compiler);
  assert.ok(c.isFile()&&!c.isSymbolicLink()&&same(await fs.realpath(compiler),compiler),'Trusted Windows framework compiler required');
  const input=await fs.lstat(source);
  assert.ok(input.isFile()&&!input.isSymbolicLink()&&same(await fs.realpath(source),source)&&hash(await fs.readFile(source))===reviewedSourceSha,'Fixed reviewed native source required');
  const stage=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'timor-assistant-native-build-'));
  const dll=path.join(stage,'TimorOwnedAssistantFile.dll');
  const stageId=await fs.lstat(stage,{bigint:true});
  const checkStage=async()=>{const st=await fs.lstat(stage,{bigint:true});assert.ok(st.isDirectory()&&!st.isSymbolicLink()&&sameId(st,stageId)&&same(await fs.realpath(stage),stage),'Build staging redirected');};
  let captured=null;
  try{
    await checkStage();
    // No shell and no response files from cwd. All compilation occurs on the
    // build machine, not in the distributed application.
    await promisify(execFile)(compiler,['/nologo','/noconfig','/target:library','/platform:x64','/optimize+','/debug-','/out:'+dll,source],{cwd:stage,windowsHide:true,timeout:120_000,maxBuffer:128*1024}).catch(error=>{
      // Compiler receives only the checked-in source and disposable output.
      // Keep diagnostic codes/messages, not paths, arguments or environment.
      const lines=(String(error?.stdout??'')+'\n'+String(error?.stderr??'')).split(/\r?\n/);
      const diagnostics=lines.map(line=>line.match(/\berror CS\d{4}\b/)?.[0]).filter(Boolean).slice(0,8);
      if(diagnostics.length)console.error('Assistant compiler diagnostics:',diagnostics.join(' | '));
      throw Error('Windows assistant cleanup build-time compilation failed');
    });
    await checkStage();
    assert.equal(hash(await fs.readFile(source)),reviewedSourceSha,'Native source changed during compilation');
    const output=await fs.lstat(dll,{bigint:true});
    assert.ok(output.isFile()&&!output.isSymbolicLink()&&same(await fs.realpath(dll),dll)&&output.nlink===1n&&output.size>=1024n&&output.size<=65536n,'Invalid compiled native helper');
    const fh=await fs.open(dll,'r');let data;
    try{const opened=await fh.stat({bigint:true});assert.ok(sameId(output,opened)&&opened.size===output.size&&opened.nlink===1n,'Compiled helper changed');data=await fh.readFile();const after=await fh.stat({bigint:true});assert.ok(sameId(opened,after)&&after.size===opened.size&&after.mtimeNs===opened.mtimeNs&&after.ctimeNs===opened.ctimeNs&&after.nlink===1n,'Compiled helper changed during read');captured=after;}finally{await fh.close();}
    assert.equal(BigInt(data.length),output.size);
    assert.equal(data.toString('ascii',0,2),'MZ');
    const pe=data.readUInt32LE(0x3c);
    assert.ok(pe>=64&&pe+26<=data.length&&data.readUInt32LE(pe)===0x4550&&data.readUInt16LE(pe+4)===0x8664&&data.readUInt16LE(pe+24)===0x20b,'Expected x64 PE assembly');
    const sha=hash(data);
    console.log('Prepared embedded Windows assistant cleanup assembly:',data.length,'bytes, SHA256',sha);
    return encode(data.toString('base64'),sha);
  }finally{
    // Only the known build output and then its empty freshly-created directory.
    // No runtime writes; never sweep or recursively delete an uncertain path.
    await checkStage();
    if(captured){
      const current=await fs.lstat(dll,{bigint:true});
      assert.ok(current.isFile()&&!current.isSymbolicLink()&&sameId(current,captured)&&current.size===captured.size&&current.mtimeNs===captured.mtimeNs&&current.ctimeNs===captured.ctimeNs&&current.nlink===1n&&same(await fs.realpath(dll),dll),'Build helper replaced; temporary file retained');
      await fs.unlink(dll);
    }
    await fs.rmdir(stage);
  }
}
