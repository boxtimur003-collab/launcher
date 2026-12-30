import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp, rm} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';

// Real React and the actual component body. Synthetic hooks represent a signed-in
// mobile screen; never contact Firebase, permission APIs or a real account.
async function fixture(oldSource) {
  const temp=await mkdtemp(path.join(os.tmpdir(),'mobile-diag-context-'));
  const entry=`
    import {createElement} from 'react';
    import {renderToStaticMarkup} from 'react-dom/server';
    import {DeviceDiagnostics} from './src/renderer/components/DeviceDiagnostics';
    export function render(props){return renderToStaticMarkup(createElement(DeviceDiagnostics,props));}
  `;
  const providers={
    '../social/SocialProvider':"export const useSocial=()=>({status:'ready',uid:'synthetic-fixture',name:'Fixture',diagnosticsEnabled:true})",
    '../social/VoiceProvider':"export const useVoice=()=>({room:null,incoming:[]})",
    '../social/firebase':"export const rtdb=null",
    '../social/presenceClock':"export const presenceNow=()=>0",
    '@capacitor/core':"export const Capacitor={isNativePlatform:()=>false,getPlatform:()=>''};export const registerPlugin=()=>({})",
    'firebase/database':"const unexpected=()=>{throw Error('Network operation attempted in SSR fixture')};export const onDisconnect=unexpected,onValue=unexpected,ref=unexpected,remove=unexpected,serverTimestamp=unexpected,set=unexpected",
    '../../../web/assets/device-sessions.mjs':"const unexpected=()=>{throw Error('Unexpected diagnostics side effect in SSR fixture')};export const coarseDevice=unexpected,inspectPermissions=unexpected,permissionLabel=unexpected,startDeviceSession=unexpected",
  };
  try{
    const out=path.join(temp,'fixture.cjs');
    await build({stdin:{contents:entry,resolveDir:process.cwd(),sourcefile:'mobile-diagnostics-fixture.tsx'},bundle:true,format:'cjs',platform:'node',jsx:'automatic',outfile:out,loader:{'.css':'empty'},logLevel:'error',plugins:[{
      name:'mobile-diagnostics-isolated-backend',
      setup(b){
        // Keep ../store and all React implementation real. The old component will
        // throw from the actual desktop hook when mounted without its provider.
        if(oldSource)b.onLoad({filter:/DeviceDiagnostics\.tsx$/},args=>({loader:'tsx',contents:oldSource,resolveDir:path.dirname(args.path)}));
        b.onResolve({filter:/.*/},args=>Object.hasOwn(providers,args.path)?{path:args.path,namespace:'synthetic-diag'}:undefined);
        b.onLoad({filter:/.*/,namespace:'synthetic-diag'},args=>({loader:'js',contents:providers[args.path]}));
      }
    }]});
    return createRequire(import.meta.url)(out);
  }finally{await rm(temp,{recursive:true,force:true});}
}

test('actual signed-in mobile diagnostics renders without a desktop LauncherProvider',async()=>{
 const candidate=await fixture();
 assert.equal(candidate.render({blocked:true}),'');
 assert.equal(candidate.render({blocked:false}),'');
 assert.equal(candidate.render({hideActivity:true}),'');
 const mobile=readFileSync('src/mobile/App.tsx','utf8'),desktop=readFileSync('src/renderer/App.tsx','utf8'),component=readFileSync('src/renderer/components/DeviceDiagnostics.tsx','utf8');
 assert.match(mobile,/<DeviceDiagnostics blocked=\{showPermissions\} \/>/);
 assert.match(desktop,/<DeviceDiagnostics hideActivity=\{L\.settings\?\.ownerHidden === true\} \/>/);
 assert.match(component,/hideActivity = false/);
 assert.match(component,/publishActivity:!hideActivity/);
 assert.match(component,/if\(hideActivity\)void remove\(/);
});
test('released exact source reproduced LauncherProvider exception in real React', {skip:process.env.TIMOR_QA_DIAG_BASELINE!=='1'},async()=>{
 const source=execFileSync('git',['show','fa1395341e91f9b4ce0082d56ca8e9c2c00097ff:src/renderer/components/DeviceDiagnostics.tsx'],{encoding:'utf8'});
 const original=await fixture(source);
 assert.throws(()=>original.render({blocked:false}),/LauncherProvider отсутствует/);
});
