/** Shared local-only QA pin; not an app/runtime entry. No user-supplied path. */
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {CORE_ARCHIVES} from '../src/main/vpn/coreProvenance';
export const DIRECTORY='/tmp/timor-sing-box-1.14.11-offline-qa';
export const EXECUTABLE=path.join(DIRECTORY,'sing-box');
export function verifyPinnedLab():void{
  assert(process.platform==='linux'&&process.arch==='x64','Linux x64 isolated QA only.');
  for(const [file,expected] of [
    [path.join(DIRECTORY,'official.tar.gz'),CORE_ARCHIVES.linuxX64.sha256],
    [EXECUTABLE,CORE_ARCHIVES.linuxX64.executableSha256],
  ]){
    const stat=fs.lstatSync(file);
    assert(stat.isFile()&&!stat.isSymbolicLink()&&stat.size>1&&stat.size<=128*1024*1024);
    assert.equal(fs.realpathSync(file),file);
    assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'),expected,'Pinned QA core verification failed.');
  }
}
