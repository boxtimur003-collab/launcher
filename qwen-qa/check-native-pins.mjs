import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=p=>readFileSync(path.join(root,p)),hash=b=>createHash('sha256').update(b).digest('hex');
for(const [p,expected] of Object.entries(JSON.parse(read('qwen-qa/source-pins.json'))))assert.equal(hash(read(p)),expected,p);
const lock=JSON.parse(read('package-lock.json'));
const w='node_modules/@wllama/wllama',e='node_modules/electron';
assert.equal(lock.packages[w].version,'4.1.0');
assert.equal(lock.packages[w].integrity,'sha512-xth8DsL5/pxqZXf48TiY7Y+kRz/mmpxe8DMwuxeid8Mbzj5NoymuLVk4NpAlHxg2R8eD3bcFJv/IIVqGlF8HxQ==');
assert.equal(lock.packages[e].version,'44.12.2');
assert.equal(JSON.parse(read(e+'/package.json')).version,'44.12.2');
assert.equal(JSON.parse(read(e+'/checksums.json'))['electron-v44.12.2-win32-x64.zip'],'32068f41ef9675b08358d9a0e90566eea3fdd5046ce259db0d7cce22fe83c821');
const wasmHash='4479bbad00e1d88b434c846313ceac3e47b4fb96107e691546e78ea3d99f62f5';
assert.equal(hash(read(w+'/esm/wasm/wllama.wasm')),wasmHash);
const gates=read('src/shared/assistantModelCatalog.ts').toString('utf8');
for(const name of ['LOCAL_MODEL_RUNTIME_RELEASE_READY','LOCAL_ASSISTANT_MANUAL_READONLY_READY'])assert(gates.includes(name+':boolean=true'));
for(const name of ['LOCAL_ASSISTANT_NATIVE_CLEANUP_READY','LOCAL_RAM_MUTATION_RELEASE_READY','LOCAL_ASSISTANT_MANAGED_DOWNLOAD_READY'])assert(gates.includes(name+':boolean=false'));
assert(gates.includes("platform==='win32'&&arch==='x64'&&packaged===true"));
assert(read('src/main/localAssistantRunner.ts').toString('utf8').includes('!supportsLocalAssistant(process.platform,process.arch,app.isPackaged)'));

assert(!read('src/main/localAssistantRunner.ts').toString('utf8').includes('assistantTemp'));assert(!read('src/main/assistantReadOnlyModel.ts').toString('utf8').includes('writeFile'));
if(process.argv.includes('--built')){
 const files=readdirSync(path.join(root,'dist/renderer/assets'));assert.equal(files.length,2);
 const wasm=files.find(x=>/^wllama-[A-Za-z0-9_-]+\.wasm$/.test(x)),js=files.find(x=>/^assistant-[A-Za-z0-9_-]+\.js$/.test(x));assert(wasm&&js);
 assert.equal(hash(read('dist/renderer/assets/'+wasm)),wasmHash);
 console.log('Exact renderer JS SHA',hash(read('dist/renderer/assets/'+js)),'WASM SHA',wasmHash);
}
console.log('Exact native source pins, Electron 44.12.2 official checksum, Wllama/WASM and manual-only activated candidate flags verified');
