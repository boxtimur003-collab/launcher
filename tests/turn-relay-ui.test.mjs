import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {transformSync} from 'esbuild';
import {canRunTurnSelfTest,selfTestServers,turnTestLabel} from '../web/assets/turn-selftest.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const owner={uid:'owner-fixture',email:'boxtimur003@gmail.com',emailVerified:true};
const config={urls:['turn:31.56.196.196:3478?transport=udp','turn:31.56.196.196:3478?transport=tcp'],username:'qa-only',credential:'qa-only'};
const tick=async()=>{await Promise.resolve();await Promise.resolve();};
const jsx=(type,props,...children)=>({type,props:props??{},children});
const text=node=>Array.isArray(node)?node.map(text).join(' '):typeof node==='string'?node:node&&typeof node==='object'?text(node.children):'';
const walk=(node,out=[])=>{if(Array.isArray(node))for(const x of node)walk(x,out);else if(node&&typeof node==='object'&&node.type){out.push(node);walk(node.children,out);}return out;};
const button=(nodes,label)=>nodes.find(x=>x.type==='button'&&text(x).trim()===label);
const evt=trusted=>({nativeEvent:{isTrusted:trusted}});
function makeHooks(){
 let cursor=0;const state=[],effects=[],pending=[];
 return {begin(){cursor=0;},flush(){for(const f of pending.splice(0))f();},useState(initial){const i=cursor++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return [state[i],v=>{state[i]=typeof v==='function'?v(state[i]):v;}];},useRef(initial){const i=cursor++;if(!(i in state))state[i]={current:initial};return state[i];},useEffect(effect,deps){const i=cursor++,old=effects[i];if(!old||deps.some((v,j)=>v!==old.deps[j]))pending.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:effect()};});},unmount(){for(const e of effects)e?.cleanup?.();}};
}
function harness(platform){
 const hooks=makeHooks(),auth={currentUser:{...owner}},T={isAdmin:true,account:{...owner},cloud:config},calls=[];
 const run=(cloud,options)=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});calls.push({cloud,options,resolve,reject});return promise;};
 const globals={...hooks,jsx,Fragment:Symbol('frag'),useTurn:()=>({...T}),auth,canRunTurnSelfTest,selfTestServers,testTurnRelay:run,turnTestLabel,
   te:hooks,Yr:auth,tcH:jsx,k9:()=>({...T}),tcIsAdmin:()=>T.isAdmin,tcRelayOwner:canRunTurnSelfTest,tcRelayServers:selfTestServers,tcRelayTest:run,tcRelayLabel:turnTestLabel,AbortController};
 let code;
 if(platform==='native'){
  const source=read('src/renderer/components/TurnRelayCheck.tsx');
  code=transformSync(source.slice(source.indexOf('export function TurnRelayCheck')).replace('export function','function'),{loader:'tsx',jsx:'transform',jsxFactory:'jsx',jsxFragment:'Fragment'}).code+'; TurnRelayCheck;';
 }else{
  const source=read('web/assets/chat-tc2.js'),a=source.indexOf('function TcTurnRelayCheck(){'),b=source.indexOf('function useTcServicePreview()',a);
  assert.ok(a>=0&&b>a);code=source.slice(a,b)+'; TcTurnRelayCheck;';
 }
 const component=vm.runInNewContext(code,globals);
 return {T,auth,calls,hooks,render(){hooks.begin();const tree=component(platform==='native'?{className:'rowbtn'}:undefined);hooks.flush();return {tree,nodes:walk(tree)};}};
}
for(const platform of ['native','web'])test(`actual ${platform} owner TURN buttons: explicit gesture, one selected path, separate result, no fallback, revoke/cancel`,async()=>{
 const h=harness(platform);let v=h.render();assert.equal(h.calls.length,0);
 const udp=button(v.nodes,'Проверить UDP'),tcp=button(v.nodes,'Проверить TCP'),all=button(v.nodes,'Проверить передачу TURN');assert.ok(udp&&tcp&&all);
 udp.props.onClick(evt(false));assert.equal(h.calls.length,0);
 udp.props.onClick(evt(true));tcp.props.onClick(evt(true));all.props.onClick(evt(true));
 assert.equal(h.calls.length,1);assert.equal(h.calls[0].options.transport,'udp');assert.equal(h.calls[0].options.authorize(),true);
 let busy=h.render();assert.equal(button(busy.nodes,'Проверить UDP').props.disabled,true);assert.equal(button(busy.nodes,'Проверить TCP').props.disabled,true);
 h.calls[0].resolve({status:'no-relay',transport:'udp',relay:0,delivered:0,latencyMs:null,iceErrorCodes:[]});await tick();v=h.render();
 assert.match(text(v.tree),/Клиент → TURN: UDP/);assert.match(text(v.tree),/не сообщил код ошибки ICE/);assert.equal(h.calls.length,1,'no automatic TCP fallback');
 button(v.nodes,'Проверить TCP').props.onClick(evt(true));assert.equal(h.calls.length,2);assert.equal(h.calls[1].options.transport,'tcp');
 h.calls[1].resolve({status:'ok',transport:'tcp',relay:2,delivered:2,latencyMs:1,iceErrorCodes:[]});await tick();v=h.render();
 assert.match(text(v.tree),/Клиент → TURN: UDP/);assert.match(text(v.tree),/Клиент → TURN: TCP/);assert.match(text(v.tree),/2\/2 сообщений/);
 button(v.nodes,'Проверить UDP').props.onClick(evt(true));assert.equal(h.calls.length,3);
 h.auth.currentUser={...owner,uid:'switched'};assert.equal(h.calls[2].options.authorize(),false);
 const revoked=h.render();assert.equal(revoked.tree,null);assert.equal(h.calls[2].options.signal.aborted,true);
 h.calls[2].resolve({status:'ok',transport:'udp',relay:2,delivered:2,latencyMs:7});await tick();assert.equal(h.render().tree,null);
 // Restore same synthetic owner, but only one configured path. Missing TCP is
 // disabled and an attempted stale callback cannot fall back to UDP or all.
 h.auth.currentUser={...owner};h.T.cloud={...config,urls:[config.urls[0]]};h.render();v=h.render();
 assert.equal(button(v.nodes,'Проверить TCP').props.disabled,true);button(v.nodes,'Проверить TCP').props.onClick(evt(true));assert.equal(h.calls.length,3);
 button(v.nodes,'Проверить UDP').props.onClick(evt(true));assert.equal(h.calls.length,4);busy=h.render();
 button(busy.nodes,'Отменить').props.onClick();assert.equal(h.calls[3].options.signal.aborted,true);
 h.calls[3].resolve({status:'cancelled',transport:'udp',relay:0,delivered:0,latencyMs:null});await tick();v=h.render();assert.match(text(v.tree),/Клиент → TURN: UDP.*Проверка отменена/);
 assert.equal(h.calls.length,4);
 const oldUdp=button(v.nodes,'Проверить UDP');oldUdp.props.onClick(evt(true));assert.equal(h.calls.length,5);
 const activeOld=h.calls[4];h.T.cloud={...config,urls:[config.urls[1]]};h.render();assert.equal(activeOld.options.authorize(),false);assert.equal(activeOld.options.signal.aborted,true);
 oldUdp.props.onClick(evt(true));assert.equal(h.calls.length,5,'stale old cloud callback must not re-run');
 activeOld.resolve({status:'ok',transport:'udp',relay:2,delivered:2,latencyMs:1});await tick();v=h.render();
 assert.doesNotMatch(text(v.tree),/2\/2 сообщений/);
 assert.equal(button(v.nodes,'Проверить UDP').props.disabled,true);assert.equal(button(v.nodes,'Проверить TCP').props.disabled,false);
 h.hooks.unmount();
 if(platform==='native')assert.match(read('src/mobile/SettingsTab.tsx'),/<TurnRelayCheck className="rowbtn"/);
});
