'use strict';
/** Only this isolated build can activate the test copy; the product source stays
 * byte-identical with ENABLE_HELP_NATIVE=false. The modal response is replaced
 * by an explicit fixture main-owned gesture. Every BrowserWindow/Menu/lifecycle
 * call is still actual Electron. No production artifact is made. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{build}=require('esbuild');
const root=path.resolve(__dirname,'..');const pins={
 'src/main/helpNative.ts':'31d2277da8d1e44389ea77e84f745a8fc36bebb0a247c0e1928dd3cbc62ef715',
 'src/main/helpDevice.ts':'dfb647b98295b40b29d8a8def297f4bf4456204ff71b81f9cbe8744d46442822',
 'src/renderer/social/helpConsent.ts':'54ab0a266fedf2bfff48e8449096c96ec2421611e6040a369229c36811a1ca56',
 'functions/help-broker.cjs':'6a71c3b8c0c6aa7d53dff0f5b1c7b66bc9e8198438f2d5a248d0f47062b18e10'};
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
for(const [file,expected] of Object.entries(pins))assert.equal(hash(fs.readFileSync(path.join(root,file))),expected,file);
const sourcePath=path.join(root,'src/main/helpNative.ts'),out=path.join(root,'native-qa/build/app');assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});let transformed=0;
(async()=>{await build({entryPoints:[path.join(root,'native-qa/main.ts')],outfile:path.join(out,'main.cjs'),bundle:true,format:'cjs',platform:'node',external:['electron'],logLevel:'info',plugins:[{name:'fixture-only-native-consent',setup(b){b.onLoad({filter:/helpNative\.ts$/},args=>{assert.equal(path.resolve(args.path),sourcePath);const source=fs.readFileSync(args.path,'utf8');const gate='const ENABLE_HELP_NATIVE=false;',importLine="import { BrowserWindow, Menu, dialog } from 'electron';";assert.equal(source.split(gate).length,2);assert.equal(source.split(importLine).length,2);const text=source.replace(gate,'const ENABLE_HELP_NATIVE=true;').replace(importLine,"import { BrowserWindow, Menu, dialog } from '../../native-qa/fixture-electron';");assert.equal(text.replace('const ENABLE_HELP_NATIVE=true;',gate).replace("import { BrowserWindow, Menu, dialog } from '../../native-qa/fixture-electron';",importLine),source);transformed++;return{contents:text,loader:'ts',resolveDir:path.dirname(args.path)};});}}]});assert.equal(transformed,1);fs.copyFileSync(path.join(root,'native-qa/app-package.json'),path.join(out,'package.json'));console.log('Fixture-only two-line transform; reviewed candidate sources exact and still gated false. Bundle SHA256',hash(fs.readFileSync(path.join(out,'main.cjs'))));})().catch(error=>{console.error(error);process.exitCode=1;});
