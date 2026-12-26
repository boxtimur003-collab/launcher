import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ENABLE_PRIVATE_GUIDANCE_ROUTE_UI, guidanceRouteUiChoice, privateRouteMayAct,
  privateRouteMayApply, type GuidanceRoutePresence,
} from '../../src/guidance-web/privateRouteUiPolicy';
import { ENABLE_FIRST_PARTY_GUIDANCE_ROUTE, HELP_APP_ORIGIN, HELP_APP_PATH } from '../../src/guidance-web/routePolicy';
const good: GuidanceRoutePresence = {href:HELP_APP_ORIGIN+HELP_APP_PATH,secure:true,topLevel:true,visible:true,focused:true};
test('current route and private UI independently off; legacy default unchanged, explicit private does not expose legacy enrollment',()=>{
 assert.equal(ENABLE_FIRST_PARTY_GUIDANCE_ROUTE,false);assert.equal(ENABLE_PRIVATE_GUIDANCE_ROUTE_UI,false);
 assert.deepEqual(guidanceRouteUiChoice(false),{transport:'legacy',legacyEnrollment:true,existingSessionOnly:false});
 assert.deepEqual(guidanceRouteUiChoice(true),{transport:'private',legacyEnrollment:false,existingSessionOnly:true});
});
test('private route action requires exact secure top-level focused visible route and trusted active gesture',()=>{
 assert.equal(privateRouteMayAct(good,true,true),true);
 assert.equal(privateRouteMayAct(good,false,true),false);assert.equal(privateRouteMayAct(good,true,false),false);
 for(const bad of [{...good,secure:false},{...good,topLevel:false},{...good,visible:false},{...good,focused:false},
   {...good,href:good.href+'?uid=synthetic'},{...good,href:good.href+'#token'},{...good,href:'file:///help/'},
   {...good,href:'https://timurcall.web.app.evil.invalid/help/'},{...good,href:'https://timurcall.web.app/help'}])
  assert.equal(privateRouteMayAct(bad,true,true),false);
});
test('delayed connect result cannot be applied after account/epoch/focus/route loss even if later focused',()=>{
 assert.equal(privateRouteMayApply(good,true,true),true);
 assert.equal(privateRouteMayApply(good,false,true),false);assert.equal(privateRouteMayApply(good,true,false),false);
 assert.equal(privateRouteMayApply({...good,visible:false},true,true),false);
 assert.equal(privateRouteMayApply({...good,focused:false},true,true),false);
 assert.equal(privateRouteMayApply({...good,href:HELP_APP_ORIGIN+'/'},true,true),false);
 // Focus restored after a blur still carries invalidated operation epoch.
 assert.equal(privateRouteMayApply(good,false,true),false);
});
