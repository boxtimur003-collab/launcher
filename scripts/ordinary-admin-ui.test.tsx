import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {MediaAdminStatus} from '../src/renderer/components/MediaAdminStatus';
import {GlobalVisualControls} from '../src/renderer/components/GlobalVisualControls';
import {MEDIA_ADMIN_LABELS,MEDIA_ADMIN_WAITING,ordinaryMediaAdminOwner,ordinaryMediaTargetEligible} from '../web/assets/ordinary-media-admin.mjs';
import {VISUAL_FEATURE_ROLLOUT_READY} from '../web/assets/global-visual-features.mjs';

const owner={uid:'owner-fixture',email:'boxtimur003@gmail.com',emailVerified:true};
const other={uid:'member-fixture',email:'other@example.invalid',emailVerified:true};
const target={uid:'member-fixture',name:'Выбранный друг',protected:false,disabled:false};
test('ordinary admin media status names all three requested controls but does not show fake policy or actual switches',()=>{
 assert.equal(ordinaryMediaAdminOwner(owner),true);assert.equal(ordinaryMediaTargetEligible(owner,target),true);
 const summary=renderToStaticMarkup(createElement(MediaAdminStatus,{owner}));
 assert.ok(summary.includes(MEDIA_ADMIN_WAITING));assert.match(summary,/Ожидает проверки/);
 for(const label of MEDIA_ADMIN_LABELS)assert.ok(summary.includes(label));
 assert.doesNotMatch(summary,/type="checkbox"|type="button"|Сохранить|VPN/);
 const detail=renderToStaticMarkup(createElement(MediaAdminStatus,{owner,target,onClose:()=>undefined}));
 assert.match(detail,/Функции: Выбранный друг/);assert.match(detail,/member-fixture/);
 assert.equal((detail.match(/Не подтверждено/g)||[]).length,3);assert.match(detail,/Закрыть/);
 assert.doesNotMatch(detail,/type="checkbox"|Сохранить|VPN/);
});
test('ordinary account status and global controls are omitted for non-owner, invalid/worker and protected targets',()=>{
 const hostile=[null,other,{...owner,emailVerified:false},{...owner,uid:'timor-worker-v1'},{...owner,uid:'/'},{...owner,uid:''}];
 for(const user of hostile){
  assert.equal(ordinaryMediaAdminOwner(user),false);
  assert.equal(ordinaryMediaTargetEligible(user,target),false);
  assert.equal(renderToStaticMarkup(createElement(MediaAdminStatus,{owner:user,target})),'');
  assert.equal(renderToStaticMarkup(createElement(GlobalVisualControls,{user,save:async()=>{throw Error('must not save');}})),'');
 }
 for(const item of [{...target,uid:owner.uid},{...target,uid:'timor-worker-v1'},{...target,uid:'/'},{...target,protected:true},{...target,disabled:true}]){
  assert.equal(ordinaryMediaTargetEligible(owner,item),false);
  assert.equal(renderToStaticMarkup(createElement(MediaAdminStatus,{owner,target:item})),'');
 }
 assert.equal(VISUAL_FEATURE_ROLLOUT_READY,true);
 const html=renderToStaticMarkup(createElement(GlobalVisualControls,{user:owner,save:async()=>{throw Error('must not save');}}));
 assert.match(html,/Новогодняя гирлянда/);assert.match(html,/Панель сервисов/);assert.match(html,/Для изменения нужен вход через Google владельца/);assert.match(html,/Ожидаем обе настройки по подписке/);
 const switches=html.match(/<input\b[^>]*role="switch"[^>]*>/g)||[];assert.equal(switches.length,2);
 for(const control of switches)assert.match(control,/\bdisabled=""/);
});
test('stable ordinary Windows, Android and website entry points use the same guarded status; experimental files not imported',()=>{
 const source=(p:string)=>readFileSync(p,'utf8');
 const manager=source('src/renderer/components/AccountManager.tsx'),mobile=source('src/mobile/SettingsTab.tsx'),desktop=source('src/renderer/pages/Settings.tsx'),web=source('web/assets/chat-tc2.js');
 assert.match(manager,/<MediaAdminStatus owner=\{user\}/);assert.match(manager,/ordinaryMediaTargetEligible\(auth.currentUser,a\)/);assert.match(manager,/Статус функций/);
 assert.match(mobile,/<AccountManager/);assert.match(desktop,/<AccountManager/);
 const webUI=web.slice(web.indexOf('function TcMediaAdminStatus'),web.indexOf('function TcTurnRelayCheck'));
 assert.match(webUI,/ordinaryMediaAdminOwner\(owner\)/);assert.match(webUI,/ordinaryMediaTargetEligible\(Yr.currentUser,a\)/);assert.match(webUI,/MEDIA_ADMIN_WAITING/);
 assert.doesNotMatch(webUI,/mountUserCapabilityAdmin|USER_CAPABILITY|capabilityAdapter/);
 assert.match(web,/watchVisualFeatureLeaves\(\(path,accept,reject\)=>/);
 assert.match(source('src/renderer/components/GlobalVisualSettings.tsx'),/onIdTokenChanged\(auth,u=>setUser\(ownerView\(u\)\)\)/);
});
