/** QA only. Keep both tracked renderer sources exact; generated copies differ only in seed option. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const base=path.join(root,'src/renderer');
const html=readFileSync(path.join(base,'assistant-inference.html'),'utf8');
for(const [variant,source] of [['raw','assistant-inference-raw.ts'],['compact','assistant-inference.ts']]){
 const original=readFileSync(path.join(base,source),'utf8');
 const name='assistant-qa-'+variant;
 const from="mode:'ram'|'diagnosis'='ram'): Promise<string>";
 const to="mode:'ram'|'diagnosis'='ram',seed:number=42): Promise<string>";
 const checkFrom="if (running || typeof prompt";
 const checkTo="if (![42,123].includes(seed) || running || typeof prompt";
 const modelFrom='n_gpu_layers:0,n_batch:64}';
 const modelTo='n_gpu_layers:0,n_batch:64,seed}';
 const unique=(s,a,b)=>{assert.equal(s.split(a).length,2);return s.replace(a,b)};
 let seeded=unique(original,from,to);seeded=unique(seeded,checkFrom,checkTo);seeded=unique(seeded,modelFrom,modelTo);
 assert.equal(seeded.replace(modelTo,modelFrom).replace(checkTo,checkFrom).replace(to,from),original);
 writeFileSync(path.join(base,name+'.ts'),seeded,{flag:'wx'});
 writeFileSync(path.join(base,name+'.html'),unique(html,'./assistant-inference.ts','./'+name+'.ts'),{flag:'wx'});
}
console.log('QA-only raw/compact generated copies: only explicit seed, seed allowlist and seed loadModel parameter added.');
