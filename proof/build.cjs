const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const exact=path.resolve('exact');
const check=(file,sha)=>assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(exact,file))).digest('hex'),sha);
check('old-sw.js','c6e7c90e1c31c991dce2a077f72b7b815e70979501e87dc02e64684bc7830631');
check('new-sw.js','3e17bbbae00c8d30453338ea70a47a1d900eb620bf2f60a731cad45e9d4e084f');
check('routePolicy.ts','7dc7762cb9ea4baf481608023d97e816766bcdde4ccfd07daa29899623d7b7be');
check('temporaryPermit.ts','9e41ad915b417609337b695783dde3bc8775f47fed4075eac6b983c34bdc4c38');
require('esbuild').build({entryPoints:['proof/fixture.ts'],bundle:true,format:'iife',platform:'browser',outfile:'proof/build/fixture.js',plugins:[{
 name:'loopback-only-policy-for-synthetic-fixture',setup(b){b.onLoad({filter:/routePolicy\.ts$/},a=>{
  assert.equal(a.path,path.join(exact,'routePolicy.ts'));
  const src=fs.readFileSync(a.path,'utf8');
  assert.equal(src.split('https://timurcall.web.app').length,2);
  assert(src.includes('TEMP_OWNER_DIAGNOSTIC_ENABLED = false;'));
  return{contents:src.replace('https://timurcall.web.app','http://127.0.0.1:4197'),loader:'ts'};
 });
 b.onLoad({filter:/temporaryPermit\.ts$/},a=>{
  assert.equal(a.path,path.join(exact,'temporaryPermit.ts'));
  const src=fs.readFileSync(a.path,'utf8');
  assert.equal(src.split('function acknowledge(').length,2);
  return{contents:src.replace('function acknowledge(','export function acknowledge('),loader:'ts'};
 });}
}]}).then(()=>{
 const out=fs.readFileSync('proof/build/fixture.js','utf8');
 assert(!out.includes('timurcall.web.app') && !out.includes('accounts:lookup') && !out.includes('identitytoolkit'));
}).catch(e=>{console.error(e.message);process.exitCode=1;});
