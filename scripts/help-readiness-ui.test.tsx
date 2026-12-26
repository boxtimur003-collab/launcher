import assert from 'node:assert/strict';
import { test } from 'node:test';
import {readFileSync} from 'node:fs';
import { createElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HelpReadiness, QuickAssistHandoffView } from '../src/renderer/components/HelpReadiness';
import { changeQuickAssist,INITIAL_QUICK_ASSIST,quickAssistLink,resolveQuickAssistPlatform,QUICK_ASSIST_GUIDE,QUICK_ASSIST_STORE,type QuickAssistEvent,type QuickAssistLink,type QuickAssistState,type QuickAssistRole } from '../src/renderer/components/quickAssistHandoff';

const unused=()=>{throw Error('SSR must not perform an action');};
function ready(role:QuickAssistRole){
 let state=changeQuickAssist(INITIAL_QUICK_ASSIST,{kind:'role',role},true);
 state=changeQuickAssist(state,{kind:'trust',value:true},true);
 return changeQuickAssist(state,{kind:'prepare'},true);
}
const html=(state:QuickAssistState)=>renderToStaticMarkup(createElement(QuickAssistHandoffView,{platform:'windows',state,busy:false,note:'',onChange:unused,onOpen:unused}));

test('actual settings card keeps semantic access closed and starts without session links or credentials',()=>{
 const markup=renderToStaticMarkup(createElement(HelpReadiness));
 assert.match(markup,/Доступ через лаунчер закрыт/);assert.match(markup,/Встроенного удалённого управления в лаунчере нет/);
 assert.match(markup,/Проверяем платформу Windows/);
 assert.doesNotMatch(markup,/Получить помощь|Помочь знакомому/);
 assert.doesNotMatch(markup,/Официальная инструкция Microsoft|<iframe|<form|<input|<a href=|<script/);
});
test('role, explicit trust, real local gesture and preparation must all precede either official link',()=>{
 let state=INITIAL_QUICK_ASSIST;
 assert.equal(quickAssistLink(state,'guide',true),null);assert.equal(changeQuickAssist(state,{kind:'role',role:'recipient'},false),state);
 state=changeQuickAssist(state,{kind:'role',role:'recipient'},true);
 assert.equal(changeQuickAssist(state,{kind:'prepare'},true),state);assert.equal(quickAssistLink(state,'store',true),null);
 state=changeQuickAssist(state,{kind:'trust',value:true},true);
 assert.equal(changeQuickAssist(state,{kind:'prepare'},false),state);assert.equal(quickAssistLink(state,'store',true),null);
 state=changeQuickAssist(state,{kind:'prepare'},true);
 assert.equal(quickAssistLink(state,'guide',false),null);assert.equal(quickAssistLink(state,'store',false),null);
 assert.equal(quickAssistLink(state,'guide',true),QUICK_ASSIST_GUIDE);assert.equal(quickAssistLink(state,'store',true),QUICK_ASSIST_STORE);
 assert.equal(quickAssistLink(state,'https://evil.invalid' as QuickAssistLink,true),null);
 assert.equal(QUICK_ASSIST_GUIDE,'https://support.microsoft.com/en-us/windows/apps/solve-pc-problems-remotely-using-quick-assist');
 assert.equal(QUICK_ASSIST_STORE,'https://apps.microsoft.com/detail/9p7bp5vnwkx5');
 const changed=changeQuickAssist(state,{kind:'role',role:'helper'},true);assert.equal(changed.trusted,false);assert.equal(quickAssistLink(changed,'guide',true),null);
 assert.equal(quickAssistLink(changeQuickAssist(state,{kind:'trust',value:false},true),'guide',true),null);
 assert.equal(changeQuickAssist(state,{kind:'reset'},true),INITIAL_QUICK_ASSIST);
});
test('recipient/helper views clearly distinguish screen permission, optional control and external stop',()=>{
 for(const role of ['recipient','helper'] as const){
  const markup=html(ready(role));assert.match(markup,/Доступ через лаунчер закрыт/);assert.match(markup,/<kbd>Ctrl<\/kbd> \+ <kbd>Win<\/kbd> \+ <kbd>Q<\/kbd>/);
  assert.match(markup,/Официальная инструкция Microsoft/);assert.match(markup,/Microsoft Store/);
  assert.match(markup,/Закрытие этой инструкции не завершает внешнюю сессию/);assert.match(markup,/Лаунчер не проверяет, установлено ли оно/);assert.match(markup,/Личность помощника проверяете сами/);assert.match(markup,/не получает его код/);
  assert.equal((markup.match(/<input\b/g)??[]).length,1);assert.match(markup,/<input type="checkbox"/);assert.doesNotMatch(markup,/<iframe|<form|<a href=|<script|type="(?:text|password|number)"/);
 }
 assert.match(html(ready('recipient')),/Управление требует отдельного согласия/);assert.match(html(ready('recipient')),/Отменить управление/);
 assert.match(html(ready('helper')),/ещё одно его согласие/);assert.match(html(ready('helper')),/Передайте временный код знакомому самостоятельно/);
});
// Actual production JSX view handlers: events become local state only; no native
// OS input is sent and no genuine external browser or Microsoft session is opened.
interface NodeProps{children?:ReactNode;onClick?:(e:unknown)=>void;onChange?:(e:unknown)=>void;disabled?:boolean;type?:string}
function flatten(node:ReactNode,out:ReactElement<NodeProps>[]=[]):ReactElement<NodeProps>[] {
 if(Array.isArray(node)){for(const child of node)flatten(child,out);return out;}
 if(node&&typeof node==='object'&&'props' in node){const e=node as ReactElement<NodeProps>;out.push(e);flatten(e.props.children,out);}
 return out;
}
function txt(node:ReactNode):string{if(Array.isArray(node))return node.map(txt).join('');if(typeof node==='string')return node;if(node&&typeof node==='object'&&'props' in node)return txt((node as ReactElement<NodeProps>).props.children);return '';}
test('actual view click path rejects synthetic gestures, shows manual handoff and resets without sending anything',()=>{
 let state=INITIAL_QUICK_ASSIST;const requests:string[]=[];
 const render=()=>flatten(QuickAssistHandoffView({platform:'windows',state,busy:false,note:'',onChange:(e:QuickAssistEvent,t:boolean)=>{state=changeQuickAssist(state,e,t);},onOpen:(kind,t)=>{const u=quickAssistLink(state,kind,t);if(u)requests.push(u);}}));
 const click=(label:string,isTrusted:boolean)=>{const button=render().find(e=>e.type==='button'&&txt(e.props.children).includes(label));assert.ok(button);if(!button.props.disabled)button.props.onClick?.({nativeEvent:{isTrusted}});};
 click('Получить помощь',false);assert.equal(state.role,null);click('Получить помощь',true);assert.equal(state.role,'recipient');
 const consent=(trusted:boolean,value:boolean)=>{const input=render().find(e=>e.type==='input');assert.ok(input);input.props.onChange?.({nativeEvent:{isTrusted:trusted},target:{checked:value}});};
 consent(false,true);assert.equal(state.trusted,false);click('Показать безопасные шаги',true);assert.equal(state.prepared,false);
 consent(true,true);click('Показать безопасные шаги',true);assert.equal(state.prepared,true);
 click('Официальная инструкция Microsoft',false);assert.deepEqual(requests,[]);click('Официальная инструкция Microsoft',true);click('Установить / открыть через Microsoft Store',true);
 assert.deepEqual(requests,[QUICK_ASSIST_GUIDE,QUICK_ASSIST_STORE]);click('Закрыть инструкцию',true);assert.equal(state,INITIAL_QUICK_ASSIST);assert.equal(render().some(e=>e.type==='button'&&txt(e.props.children).includes('Microsoft Store')),false);
});

test('non-Windows or unavailable native bridge renders only explanatory status, even with prepared state',()=>{
 const markup=renderToStaticMarkup(createElement(QuickAssistHandoffView,{platform:'unavailable',state:ready('recipient'),busy:false,note:'',onChange:unused,onOpen:unused}));
 assert.match(markup,/На Android и сайте удалённая помощь не поддерживается/);
 assert.doesNotMatch(markup,/Получить помощь|Помочь знакомому|<button|<input|Microsoft Store|<a href=/);
});

test('native attestation is exact true only; missing/false/rejected or malformed bridge fails closed',async()=>{
 assert.equal(await resolveQuickAssistPlatform(()=>Promise.resolve(true)),'windows');
 for(const val of [false,null,undefined,'true',1,{}])assert.equal(await resolveQuickAssistPlatform(()=>val),'unavailable');
 assert.equal(await resolveQuickAssistPlatform(()=>Promise.reject(Error('native bridge unavailable'))),'unavailable');
 assert.equal(await resolveQuickAssistPlatform(()=>{throw Error('missing bridge')}),'unavailable');
});
test('handoff mounts only in the existing desktop communication group, not Android or web entries',()=>{
 const settings=readFileSync('src/renderer/pages/Settings.tsx','utf8');
 assert.match(settings,/import \{ HelpReadiness \} from/);
 assert.match(settings,/activeGroup==='communication'[\s\S]*?<Fold title="Помощь владельца" defaultOpen><HelpReadiness \/><\/Fold>/);
 for(const f of ['src/mobile/main.tsx','src/mobile/SettingsTab.tsx','web/index.html','web/assets/chat-tc2.js'])assert.doesNotMatch(readFileSync(f,'utf8'),/QuickAssistHandoffView|QUICK_ASSIST_STORE|HelpReadiness|9p7bp5vnwkx5/i);
 const native=readFileSync('src/main/ipc.ts','utf8');assert.match(native,/handle\('system:windowsDesktop', \(\) => process.platform === 'win32' && app.isPackaged\)/);
});
