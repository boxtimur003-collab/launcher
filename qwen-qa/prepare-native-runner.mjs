/** QA-only generated runner: exact product source retained, one hard-off runtime
 * check replaced with an isolated packaged fixture assertion. No product main. */
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const base=path.join(root,'src/main');
const original=readFileSync(path.join(base,'localAssistantRunner.ts'),'utf8');
const from="  if(!LOCAL_MODEL_RUNTIME_RELEASE_READY||!LOCAL_ASSISTANT_NATIVE_CLEANUP_READY)throw new Error('Локальная модель пока проходит проверку Windows.');";
const to='  assertQaInvocation();';
const header="import {assertQaInvocation} from './qaGuard';\n";
assert.equal(original.split(from).length,2);
const generated=header+original.replace(from,to);
assert.equal(generated.slice(header.length).replace(to,from),original);
writeFileSync(path.join(base,'localAssistantRunner-qa.ts'),generated,{flag:'wx'});
console.log('QA-only runner generated: exactly one gate replaced with packaged synthetic-root assertion; product gates remain false.');
