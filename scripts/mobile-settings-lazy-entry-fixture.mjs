/** Actual mobile App + React SSR; only tab state and external children/providers
 * injected. No Firebase, device profile, native API, browser or network. */
import {build} from 'esbuild';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const stage=await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()),'mobile-settings-lazy-fixture-'));
const entry=`
import assert from 'node:assert/strict';
import React from 'react';
import {renderToString} from 'react-dom/server';
import {App} from './src/mobile/App';
globalThis.testStatus='loading';globalThis.testTab='settings';globalThis.settingsLoads=0;
const render=()=>renderToString(React.createElement(App));
const wait=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
let html=render();assert.match(html,/data-fixture="LoginProgress"/);assert.doesNotMatch(html,/data-fixture="SettingsTab"/);assert.equal(settingsLoads,0);
testStatus='signedOut';html=render();assert.match(html,/Войти через Google/);assert.equal(settingsLoads,0);
testStatus='ready';testTab='chats';html=render();assert.match(html,/Чаты/);assert.match(html,/data-fixture="CallScreen"/);assert.match(html,/data-fixture="IncomingScreen"/);assert.equal(settingsLoads,0);
testTab='settings';html=render();assert.match(html,/Открываем настройки/);assert.match(html,/data-fixture="CallScreen"/);assert.match(html,/data-fixture="IncomingScreen"/);assert.match(html,/data-fixture="DeviceDiagnostics"/);assert.match(html,/<nav>/);await wait();html=render();assert.match(html,/data-fixture="SettingsTab"/);assert.doesNotMatch(html,/Открываем настройки/);assert.equal(settingsLoads,1);
testTab='contacts';assert.match(render(),/Контакты/);testTab='settings';assert.match(render(),/data-fixture="SettingsTab"/);assert.equal(settingsLoads,1);
testStatus='signedOut';html=render();assert.doesNotMatch(html,/data-fixture="SettingsTab"/);assert.doesNotMatch(html,/data-fixture="CallScreen"/);assert.match(html,/Войти через Google/);
console.log('ACTUAL mobile App: loading/signed-out/chats no settings load; ready-only lazy first visit fallback; call/incoming/diagnostics/nav stay mounted; revisit/logout PASS (React SSR synthetic provider)');
`;
try{
 const file=path.join(stage,'entry.mjs');await build({stdin:{contents:entry,resolveDir:process.cwd(),sourcefile:'mobile-settings-lazy-fixture.tsx'},bundle:true,format:'esm',platform:'node',outfile:file,logLevel:'error',jsx:'automatic',banner:{js:"import {createRequire} from 'node:module'; const require=createRequire(import.meta.url);"},plugins:[{name:'synthetic-mobile-boundary',setup(b){b.onResolve({filter:/^react$|^lucide-react$|^\.\.?\//},a=>a.importer.endsWith('/src/mobile/App.tsx')?{path:a.path,namespace:'synthetic'}:null);b.onLoad({filter:/.*/,namespace:'synthetic'},a=>{
 const name=a.path.split('/').at(-1);let contents='';
 const stub=(names)=>`import React from 'react';${names.map(n=>`export const ${n}=()=>React.createElement('span',{'data-fixture':'${n}'});`).join('')}`;
 if(a.path==='react')contents=`export * from 'react';import {useState as actualState} from 'react';export const useState=initial=>actualState(initial==='chats'?globalThis.testTab:initial);`;
 else if(a.path==='lucide-react')contents=stub(['ArrowLeft','Hash','MessageCircle','Phone','Plus','Search','Settings','UserPlus','Users','Volume2']);
 else if(name==='SocialProvider')contents=`export const useSocial=()=>({status:globalThis.testStatus,activeChat:null,friends:[],unread:new Set(),last:{},lastActive:{},presence:{},diagnosticsEnabled:false});`;
 else if(name==='VoiceProvider')contents='export const useVoice=()=>({room:null,incoming:[],missed:[]})';
 else if(name==='GroupsProvider')contents='export const useGroups=()=>({groups:[],unread:new Set(),invites:[]})';
 else if(name==='Cinema')contents=stub(['Cinema'])+'export const useCinemaAccess=()=>false;';
 else if(name==='activityClock')contents='export const activityLabel=()=>"",activityOnline=()=>false,useActivityClock=()=>0';
 else if(name==='errors')contents='export const socialError=()=>""';
 else if(name==='store')contents='export const onToast=()=>{}';
 else if(name==='SettingsTab')contents='globalThis.settingsLoads++;'+stub(['SettingsTab']);
 else if(name==='Avatar')contents=stub(['Avatar','GroupTile']);
 else if(name==='CallScreen')contents=stub(['CallScreen','IncomingScreen']);
 else if(name==='chatBits')contents=stub(['ChatInput','MessageRow'])+'export const dayLabel=()=>"",time=()=>"";';
 else if(name==='media')contents='export const previewText=x=>x';
 else if(name==='update')contents=stub(['UpdateBar']);
 else if(name==='PermissionChecklist')contents=stub(['PermissionOnboarding'])+'export const rememberPermissionExplanation=()=>{},shouldExplainPermissions=()=>false;';
 else if(name==='Splash')contents=stub(['LoginProgress','Pickaxe','Splash']);
 else if(name==='clock')contents='export const people=()=>""';
 else if(name==='native')contents='export const googleLogin=async()=>{},useNative=()=>{}';
 else if(name==='animatedMessages')contents='export const useAnimatedMobileMessages=()=>[]';
 else contents=stub([name]);return {loader:'js',contents,resolveDir:process.cwd()};});}}]});await import(pathToFileURL(file));
}finally{await fs.rm(stage,{recursive:true,force:true});}
