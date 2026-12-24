import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCallFullscreen } from '../web/assets/call-fullscreen.mjs';

function fixture(){
 const doc=new EventTarget() as EventTarget&{fullscreenElement:unknown;documentElement:{dataset:Record<string,string>;requestFullscreen():Promise<void>};exitFullscreen():Promise<void>};
 const root={dataset:{} as Record<string,string>,requestFullscreen:async()=>{doc.fullscreenElement=root;doc.dispatchEvent(new Event('fullscreenchange'));}};
 let exits=0;
 doc.documentElement=root;doc.fullscreenElement=null;
 doc.exitFullscreen=async()=>{exits++;doc.fullscreenElement=null;doc.dispatchEvent(new Event('fullscreenchange'));};
 return {doc,root,exits:()=>exits,source:doc as unknown as Parameters<typeof createCallFullscreen>[0]};
}
test('call owns fullscreen only when it entered, Escape and collapse clear the call flag without session changes',async()=>{
 const {doc,root,source,exits}=fixture();const states:boolean[]=[];
 const controller=createCallFullscreen(source,(active)=>states.push(active));
 await controller.toggle();assert.equal(doc.fullscreenElement,root);assert.equal(root.dataset.callFullscreen,'on');
 await doc.exitFullscreen();assert.equal(root.dataset.callFullscreen,undefined);assert.equal(states.at(-1),false);
 await controller.toggle();assert.equal(root.dataset.callFullscreen,'on');
 controller.dispose();await Promise.resolve();assert.equal(root.dataset.callFullscreen,undefined);assert.equal(exits(),2);
});
test('unrelated fullscreen is never exited by call control; stale async entry closes only its own session',async()=>{
 const {doc,root,source,exits}=fixture();let errors=0;
 const unrelated={};doc.fullscreenElement=unrelated;
 const c=createCallFullscreen(source,()=>undefined,()=>errors++);
 await c.toggle();c.dispose();assert.equal(doc.fullscreenElement,unrelated);assert.equal(exits(),0);assert.equal(errors,1);
 doc.fullscreenElement=null;
 let resolvePending=()=>{};
 root.requestFullscreen=()=>new Promise<void>(resolve=>{resolvePending=()=>{doc.fullscreenElement=root;doc.dispatchEvent(new Event('fullscreenchange'));resolve();};});
 const pending=createCallFullscreen(source);const promise=pending.toggle();pending.dispose();
 const next=createCallFullscreen(source,()=>undefined,()=>errors++);await next.toggle();assert.equal(errors,2);
 resolvePending();await promise;assert.equal(doc.fullscreenElement,null);assert.equal(exits(),1);assert.equal(root.dataset.callFullscreen,undefined);
 next.dispose();
});
test('all call routes use shared tile layout and scoped theme/fullscreen; video matte remains neutral',()=>{
 const read=(file:string)=>readFileSync(file,'utf8');
 const desktop=read('src/renderer/components/VoiceDock.tsx');
 assert.match(desktop,/CallLayout sessionKey=\{roomKey\}/);assert.match(desktop,/call-mini-stage"><VideoStage/);
 assert.match(desktop,/createCallFullscreen\(document/);assert.doesNotMatch(desktop,/document\.documentElement\.requestFullscreen/);
 const video=read('src/renderer/components/VideoStage.tsx');
 assert.doesNotMatch(video,/function Tile\(|video-tile|requestFullscreen\(/);
 assert.match(video,/return <CallLayout sessionKey/);
 assert.match(read('src/mobile/CallScreen.tsx'),/<VideoStage \/>/);
 const web=read('web/assets/chat-tc2.js');
 assert.match(web,/tcCreateCallFullscreen\(document/);assert.match(web,/function TcCallLayout\(/);
 assert.match(web,/se=!!\(pe&&x\|\|r&&\(R\|\|F\)\)/,'expanded incoming call opens narrow mobile main even when no chat is selected');
 const css=read('src/renderer/styles/calls.css');
 assert.match(css,/--call-bg: var\(--bg-app\)/);assert.match(css,/--call-green: var\(--accent\)/);
 assert.match(css,/data-call-fullscreen='on'\] \.call-view \{ inset:0/);
 const layout=read('web/assets/call-layout.css');
 assert.match(layout,/--call-tile/);assert.match(layout,/>video\{[^}]*background:#101114/);
});
