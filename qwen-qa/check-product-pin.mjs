import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=p=>readFileSync(path.join(root,p)),hash=b=>createHash('sha256').update(b).digest('hex');
const pins=JSON.parse(read('qwen-qa/source-pins.json'));
for(const [p,expected] of Object.entries(pins))assert.equal(hash(read(p)),expected,p);
const lock=JSON.parse(read('package-lock.json')),pkg=JSON.parse(read('package.json'));
assert.equal(lock.lockfileVersion,3);
assert.deepEqual(lock.packages[''].dependencies,pkg.dependencies);
assert.deepEqual(lock.packages[''].devDependencies,pkg.devDependencies);
for(const [p,entry] of Object.entries(lock.packages))if(p){
 assert(!entry.link,p);const url=new URL(entry.resolved);
 assert(url.protocol==='https:'&&url.hostname==='registry.npmjs.org'&&!url.username&&!url.password,p);
 assert(/^sha(?:512|1)-[A-Za-z0-9+/=]+$/.test(entry.integrity),p);
}
const w='node_modules/@wllama/wllama';
assert.equal(lock.packages[w].version,'4.1.0');
assert.equal(lock.packages[w].integrity,'sha512-xth8DsL5/pxqZXf48TiY7Y+kRz/mmpxe8DMwuxeid8Mbzj5NoymuLVk4NpAlHxg2R8eD3bcFJv/IIVqGlF8HxQ==');
assert.equal(JSON.parse(read(w+'/package.json')).version,'4.1.0');
const wasmHash='4479bbad00e1d88b434c846313ceac3e47b4fb96107e691546e78ea3d99f62f5';
assert.equal(hash(read(w+'/esm/wasm/wllama.wasm')),wasmHash);
if(process.argv.includes('--built')){
 for(const variant of ['raw','compact']){
 const dir='dist/renderer/'+variant;
 const files=readdirSync(path.join(root,dir,'assets'));
 assert.equal(files.length,2,'Only inference JS and local WASM expected');
 const wasm=files.find(x=>/^wllama-[A-Za-z0-9_-]+\.wasm$/.test(x)),js=files.find(x=>/^assistant-[A-Za-z0-9_-]+\.js$/.test(x));
 assert(wasm&&js);
 assert.equal(hash(read(dir+'/assets/'+wasm)),wasmHash);
 const html=read(dir+'/assistant-qa-'+variant+'.html').toString('utf8');
 assert(html.includes('./assets/'+js));
 console.log(variant+' isolated seeded inference bundle SHA256',hash(read(dir+'/assets/'+js)),'WASM',wasmHash);
 }
}
console.log('Exact source pins, npm lock graph registry/SRI metadata and installed Wllama WASM verified');
