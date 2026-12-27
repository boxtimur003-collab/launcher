import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MEDIA_ADMIN_LABELS,MEDIA_ADMIN_WAITING,ordinaryMediaAdminOwner,ordinaryMediaTargetEligible} from '../web/assets/ordinary-media-admin.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('current real shared account admin entry remains owner-only, read-only and no capability endpoint mounted',()=>{
 const owner={uid:'owner-fixture',email:'boxtimur003@gmail.com',emailVerified:true},target={uid:'synthetic-target',protected:false,disabled:false};
 assert.equal(ordinaryMediaAdminOwner(owner),true);assert.equal(ordinaryMediaTargetEligible(owner,target),true);assert.equal(ordinaryMediaTargetEligible({...owner,emailVerified:false},target),false);assert.equal(ordinaryMediaTargetEligible(owner,{...target,uid:owner.uid}),false);
 assert.equal(MEDIA_ADMIN_LABELS.length,3);assert.match(MEDIA_ADMIN_WAITING,/пока не действуют/);assert.match(MEDIA_ADMIN_WAITING,/Изменения не отправляются/);
 const component=read('src/renderer/components/MediaAdminStatus.tsx'),bundle=read('web/assets/chat-tc2.js'),entry=read('functions/index.cjs');
 assert.match(component,/MEDIA_ADMIN_WAITING/);assert.match(component,/Не подтверждено/);assert.doesNotMatch(component,/onChange=|fetch\(|account-capability-lease-draft/);
 assert.doesNotMatch(bundle,/account-capability-lease-draft/);assert.doesNotMatch(entry,/account-capability-lease-draft/);
});
