const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const exact=path.resolve('exact');
const check=(file,sha)=>assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(exact,file))).digest('hex'),sha);
check('old-sw.js','c6e7c90e1c31c991dce2a077f72b7b815e70979501e87dc02e64684bc7830631');
check('new-sw.js','c1832b402d1c77ec323e4e6d7c48e670065d194a2603d2ed1ab3943739ed9b50');
check('routePolicy.ts','07ca6aa060d5d449b8c71455873aab8ec34c21c897e572d7ad8835d04239fd1a');
check('temporaryPermit.ts','43055ea88cea4dad1f0af5f1555f0ae79d4a38336eba2aca0f80935f31f51cfb');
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
