import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_RAM_MUTATION_RELEASE_READY} from '../src/shared/assistantModelCatalog';
const native='native/windows-assistant-install-qa/TimorOwnedInstallLeaseQa.cs',runner='scripts/assistant-owned-install-windows-qa.mjs';
const src=readFileSync(native,'utf8'),js=readFileSync(runner,'utf8');
test('Windows lease QA source pin and fixed test-only boundary; gates remain unchanged',()=>{
 for(const gate of [LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY,LOCAL_ASSISTANT_NATIVE_CLEANUP_READY,LOCAL_RAM_MUTATION_RELEASE_READY])assert.equal(gate,false);
 const pinnedLf=js.match(/const sourceSha='([a-f0-9]{64})'/)?.[1];
 assert.equal(pinnedLf,'b3f90477726df94ab8c9a70d5490587ac39974aec36ffb4bfbf35a3bf9de0f64');
 // Default Windows checkout may convert the exact C# source to CRLF.
 // Accept only the two precomputed exact hashes; the explicit native runner still pins raw LF.
 const actualHash=createHash('sha256').update(src).digest('hex');
 assert.ok(actualHash===pinnedLf||actualHash==='e18819791ee5cfad200eca77cc5bfdce6cd6c4a58ed0acca9d8cb3aac5138c61','Unexpected QA source bytes');
 assert.doesNotMatch(readFileSync('src/main/localAssistant.ts','utf8'),/TimorOwnedInstallLeaseQa|assistant-owned-install-windows-qa/);
 assert.doesNotMatch(readFileSync('scripts/build-main.mjs','utf8'),/TimorOwnedInstallLeaseQa|assistant-owned-install-windows-qa/);
 assert.match(src,/args.Length==3/);assert.match(src,/QaName\(Path.GetFileName\(stage\)\)/);assert.match(src,/Path.GetTempPath\(\)/);assert.match(src,/Eq\(Path.GetDirectoryName\(stage\),temp\)/);
 assert.match(js,/process.platform,'win32'/);assert.match(js,/process.arch,'x64'/);assert.match(js,/fs\.mkdtemp\(path\.join\(temp,'timor-owned-install-native-qa-'/);assert.match(js,/\/noconfig/);assert.doesNotMatch(js,/fs\.(?:rm|rmdir|unlink)\s*\(|recursive\s*:\s*true/);
});
test('Windows proof uses documented single-component rooted native opens, exclusive create and handle checks',()=>{
 assert.match(src,/parent!=null&&!ValidComponent\(name\)/);assert.match(src,/rootDirectory=parent==null\?IntPtr.Zero:parent.DangerousGetHandle\(\)/);assert.match(src,/attributes=OBJ_CASE_INSENSITIVE/);
 assert.match(src,/FILE_OPEN=1,FILE_CREATE=2/);assert.match(src,/create\?FILE_CREATE:FILE_OPEN/);assert.match(src,/FILE_GENERIC_READ\|\(create\?FILE_GENERIC_WRITE:0\)\|SYNC,0,/);assert.match(src,/SYNCHRONOUS_NONALERT\|NON_DIRECTORY\|OPEN_REPARSE/);
 assert.match(src,/GetTag\(h,9,out tag/);assert.match(src,/GetIdentity\(h,18,out id/);assert.match(src,/info.links!=1/);assert.match(src,/legacy==id.low/);assert.match(src,/Eq\(fs.ToString\(\),"NTFS"\)/);
 assert.match(src,/DenyShare\(slot,GENERIC_READ\);DenyShare\(slot,GENERIC_WRITE\);DenyShare\(slot,DELETE\)/);assert.match(src,/error==SHARING_VIOLATION/);assert.match(src,/!MoveFileExW\(/);assert.match(src,/status==NAME_COLLISION/);
 assert.match(src,/READ_ATTRIBUTES\|SYNC,SHARE_READ,FILE_OPEN/);assert.match(src,/tag.tag!=0/);assert.match(src,/CheckFixture\(d,fr,fixture,fid\)/);assert.doesNotMatch(src,/\b(?:DeleteFileW|RemoveDirectoryW|SetFileInformationByHandle|FILE_OPEN_IF|FILE_OVERWRITE|FILE_SUPERSEDE)\b/);
 assert.match(js,/PASS NODE_CROSSCHECK_AND_PRESERVATION/);assert.match(js,/captured.get\(preexisting\)/);assert.match(js,/await fs\.readFile\(sentinel\),outsideBytes/);
});
test('non-Windows refuses native harness before any fixture/compilation; no simulated native success',{skip:process.platform==='win32'?'native runner must only be invoked explicitly on disposable Windows QA':false},()=>{
 const result=spawnSync(process.execPath,[runner],{encoding:'utf8',timeout:10_000});assert.notEqual(result.status,0);assert.match(result.stderr,/Native Windows QA cannot be simulated/);assert.doesNotMatch(result.stdout,/QA_PASS|QA_EXECUTABLE_SHA256/);
});
