/** Explicit local Windows test only: node scripts/vpn-native-qa.mjs. Never run on startup. */
import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const projectRoot=fileURLToPath(new URL('../',import.meta.url));
if(process.platform!=='win32')throw Error('Packaged VPN DPAPI QA must run on Windows 10/11.');
if(process.arch!=='x64'&&process.arch!=='arm64')throw Error('Unsupported Windows architecture.');
const require=createRequire(import.meta.url);
const builder=require.resolve('electron-builder/cli.js');
const root=await fs.mkdtemp(path.join(os.tmpdir(),'timor-vpn-native-qa-'));
const project=path.join(root,'package'),output=path.join(root,'out');
const electronVersion=require('electron/package.json').version;
try{
  await fs.mkdir(project);
  await build({entryPoints:[path.join(projectRoot,'scripts/vpn-native-qa-main.ts')],outfile:path.join(project,'main.js'),bundle:true,external:['electron'],platform:'node',format:'cjs',target:'node20'});
  await build({entryPoints:[path.join(projectRoot,'scripts/vpn-native-qa-preload.ts')],outfile:path.join(project,'preload.js'),bundle:true,external:['electron'],platform:'node',format:'cjs',target:'node20'});
  for(const filename of ['qa.html','qa-other.html'])await fs.writeFile(path.join(project,filename),"<!doctype html><meta charset=utf-8><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'none'; connect-src 'none'\"><title>Local VPN QA</title>");
  await fs.writeFile(path.join(project,'package.json'),JSON.stringify({
    name:'timor-vpn-native-qa',productName:'TimorVpnNativeQA',version:'0.0.1',private:true,main:'main.js',
    build:{appId:'io.github.timorlauncher.vpn.nativeqa',electronVersion,asar:true,files:['main.js','preload.js','qa.html','qa-other.html','package.json'],directories:{output},win:{target:['dir'],signAndEditExecutable:false},npmRebuild:false}
  }));
  // Pack only the isolated harness; not a launcher build, no installer or publishing.
  const packaged=spawnSync(process.execPath,[builder,'--projectDir',project,'--dir','--win',process.arch==='x64'?'--x64':'--arm64','--publish','never'],
    {cwd:projectRoot,env:{...process.env,CSC_IDENTITY_AUTO_DISCOVERY:'false'},stdio:'inherit',timeout:240000,shell:false,windowsHide:true});
  assert.equal(packaged.status,0,'Native QA packaging failed');
  const folder=process.arch==='arm64'?'win-arm64-unpacked':'win-unpacked';
  const exe=path.join(output,folder,'TimorVpnNativeQA.exe');
  assert((await fs.stat(exe)).isFile(),'Expected dedicated QA EXE missing');
  const names=new Set(['path','pathext','systemroot','windir','temp','tmp','localappdata','appdata','userprofile','username','userdomain','homedrive','homepath','programfiles','programfiles(x86)','programdata','comspec','systemdrive','processor_architecture','allusersprofile']);
  const nativeEnv=Object.fromEntries(Object.entries(process.env).filter(([name])=>names.has(name.toLowerCase())));
  for(const phase of ['write','read']){
    const child=spawnSync(exe,[],{env:{...nativeEnv,TIMOR_VPN_QA_DIR:root,TIMOR_VPN_QA_PHASE:phase},stdio:'ignore',timeout:45000,shell:false,windowsHide:true});
    const result=await fs.readFile(path.join(root,'qa-'+phase+'.result'),'utf8').catch(()=> 'MISSING');
    if(child.status!==0||result!=='PASS'){
      // Only fixed stage markers from this dedicated QA executable. Never raw exceptions.
      console.log('Native QA failure stage: '+(/^FAIL:[a-z-]+$/.test(result)?result.slice(5):'missing-safe-marker'));
    }
    assert.equal(child.status,0,'Packaged DPAPI phase '+phase+' failed');
    assert.equal(result,'PASS');
    console.log('PASS packaged Windows DPAPI '+phase);
  }
  await assert.rejects(fs.stat(path.join(root,'vpn-profiles.dpapi')),{code:'ENOENT'});
  console.log('PASS DPAPI restart/redaction/erase, exact packaged IPC sender and reload revocation, fail-closed fixture, synthetic lifecycle; no VPN network.');
}finally{
  await fs.rm(root,{recursive:true,force:true});
}
