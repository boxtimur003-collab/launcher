/** Explicit hosted Windows x64 synthetic test. No production files or model. */
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {assistantCleanupDefine} from './assistant-cleanup-assembly.mjs';
assert.equal(process.platform,'win32','Native Windows QA cannot be simulated');assert.equal(process.arch,'x64');
const stage=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'assistant-native-qa-'));
const file=path.join(stage,'assistant-native-test.cjs');
try{
 await build({entryPoints:['tests/assistant-native-cleanup.test.ts'],bundle:true,platform:'node',target:'node20',format:'cjs',define:await assistantCleanupDefine(),outfile:file});
 const result=spawnSync(process.execPath,['--test','--test-reporter=spec',file],{encoding:'utf8',timeout:120_000});process.stdout.write(result.stdout??'');process.stderr.write(result.stderr??'');
 assert.equal(result.status,0);assert.match(result.stdout??'',/pass 6\b/);assert.match(result.stdout??'',/skipped 0\b/);console.log('ASSISTANT_NATIVE_CAPTURED_CLEANUP_QA_PASS');
}finally{await fs.unlink(file).catch(()=>undefined);await fs.rmdir(stage);}
