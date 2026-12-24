/** Shared local-only QA pin; not an app/runtime entry. No user-supplied path. */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {CORE_ARCHIVES} from '../src/main/vpn/coreProvenance';
export const DIRECTORY=process.platform==='win32'?path.join(os.tmpdir(),'timor-sing-box-1.14.11-windows-x64-qa'):'/tmp/timor-sing-box-1.14.11-offline-qa';
export const EXECUTABLE=path.join(DIRECTORY,process.platform==='win32'?'sing-box.exe':'sing-box');
export function labEnv():NodeJS.ProcessEnv{
  if(process.platform!=='win32')return {PATH:'/usr/bin:/bin',HOME:DIRECTORY};
  const systemRoot=process.env.SystemRoot??process.env.SYSTEMROOT;
  assert(systemRoot&&path.isAbsolute(systemRoot),'Windows system directory unavailable');
  return {SystemRoot:systemRoot,WINDIR:systemRoot,PATH:DIRECTORY+';'+path.join(systemRoot,'System32'),TEMP:DIRECTORY,TMP:DIRECTORY};
}
export function verifyPinnedLab():void{
  assert((process.platform==='linux'||process.platform==='win32')&&process.arch==='x64','Linux/Windows x64 isolated QA only.');
  const files:readonly (readonly [string,string])[]=process.platform==='win32'?[
    [path.join(DIRECTORY,'official.zip'),CORE_ARCHIVES.windowsX64.sha256],
    [EXECUTABLE,CORE_ARCHIVES.windowsX64.executableSha256],
    [path.join(DIRECTORY,'libcronet.dll'),CORE_ARCHIVES.windowsX64.librarySha256],
    [path.join(DIRECTORY,'LICENSE'),'bb3805862b583aee73ad6f7805ec634747a37257a637a3069857843f05ea589c'],
  ]:[
    [path.join(DIRECTORY,'official.tar.gz'),CORE_ARCHIVES.linuxX64.sha256],
    [EXECUTABLE,CORE_ARCHIVES.linuxX64.executableSha256],
  ];
  for(const [file,expected] of files){
    const stat=fs.lstatSync(file);
    assert(stat.isFile()&&!stat.isSymbolicLink()&&stat.size>1&&stat.size<=128*1024*1024);
    const real=fs.realpathSync(file);
    assert.equal(process.platform==='win32'?real.toLowerCase():real,process.platform==='win32'?file.toLowerCase():file);
    assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'),expected,'Pinned QA core verification failed.');
  }
}
