/** Actual App route selection, React lazy/Suspense SSR with synthetic child modules.
 * No Electron, Firebase, real account, capture, or network. */
import {build} from 'esbuild';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const stage=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'optional-page-fixture-'));
const entry=`
import assert from 'node:assert/strict';
import React from 'react';
import {renderToString} from 'react-dom/server';
import {App} from './src/renderer/App';
globalThis.optionalPageLoads=[];
globalThis.testPage='home';
const render=()=>renderToString(React.createElement(App));
const wait=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
let html=render();assert.match(html,/data-fixture="Home"/);assert.match(html,/data-fixture="CallPublisher"/);assert.match(html,/data-fixture="VoiceDock"/);assert.deepEqual(optionalPageLoads,[]);
for(const [page,name] of [['modrinth','Modrinth'],['library','Library'],['skin','SkinEditor'],['about','About']]){
 testPage=page;html=render();assert.match(html,/Открываем раздел/);assert.match(html,/data-fixture="CallPublisher"/);assert.match(html,/data-fixture="VoiceDock"/);await wait();html=render();assert.match(html,new RegExp('data-fixture="'+name+'"'));assert.doesNotMatch(html,/Открываем раздел/);assert.equal(optionalPageLoads.at(-1),name);
 testPage='home';assert.match(render(),/data-fixture="Home"/);
}
assert.deepEqual(optionalPageLoads,['Modrinth','Library','SkinEditor','About']);testPage='modrinth';assert.match(render(),/data-fixture="Modrinth"/);assert.equal(optionalPageLoads.length,4);
console.log('ACTUAL App route: home/call shell eager; 4 lazy routes first-visit fallback, navigation return and revisit PASS (React SSR, synthetic child components)');
`;
const stageFile=path.join(stage,'entry.mjs');
try{
 await build({stdin:{contents:entry,resolveDir:process.cwd(),sourcefile:'optional-page-entry-fixture.tsx'},bundle:true,format:'esm',platform:'node',outfile:stageFile,logLevel:'error',jsx:'automatic',banner:{js:"import {createRequire} from 'node:module'; const require=createRequire(import.meta.url);"},plugins:[{name:'synthetic-app-children',setup(b){b.onResolve({filter:/^\.(?:\/components\/|\/pages\/|\/social\/|\/store$)/},a=>a.importer.endsWith('/App.tsx')?{path:a.path,namespace:'synthetic'}:null);b.onLoad({filter:/.*/,namespace:'synthetic'},a=>{
 let contents='';const name=a.path.split('/').at(-1);
 if(name==='store')contents='export const useLauncher=()=>({page:globalThis.testPage,modal:null,detailsId:null,setPage:()=>{}})';
 else if(name==='VoiceProvider')contents='export const useVoice=()=>({room:null})';
 else if(name==='SocialProvider')contents='export const useSocial=()=>({status:"signedOut",uid:null})';
 else if(name==='localAssistantAccountBoundary')contents='export const useAssistantAccountBoundaryReady=()=>false';
 else {const names=name==='ui'?['Modal']:name==='NickMenu'?['MinecraftNickPicker']:name==='CallOverlay'?['CallPublisher']:name==='Settings'?['SettingsPage']:[name];contents=`import React from 'react';${['Modrinth','Library','SkinEditor','About'].includes(name)?`globalThis.optionalPageLoads.push('${name}');`:''}${names.map(n=>`export const ${n}=()=>React.createElement('span',{'data-fixture':'${n}'});`).join('')}`;}
 return {loader:'js',contents,resolveDir:process.cwd()};});}}]});
 await import(pathToFileURL(stageFile));
}finally{await fs.rm(stage,{recursive:true,force:true});}
