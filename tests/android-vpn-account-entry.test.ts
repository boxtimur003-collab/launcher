import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ANDROID_VPN_NATIVE_ACCOUNT_READY,boundedAndroidVpnCancel} from '../src/shared/androidVpnAccountBoundary';

test('hard-disabled Android native bridge admits only exact closed response; immediate call before awaits; failed/late response cannot enable VPN',async()=>{
 assert.equal(ANDROID_VPN_NATIVE_ACCOUNT_READY,false);
 let called=false,resolve!:(value:unknown)=>void;const result=boundedAndroidVpnCancel(()=>{called=true;return new Promise(r=>{resolve=r;});});assert(called);resolve({closed:true,available:false});assert.equal(await result,true);
 for(const value of [null,undefined,{}, {closed:true,available:true}, {closed:false,available:false}, {closed:true,available:false,uid:'synthetic'}, true])assert.equal(await boundedAndroidVpnCancel(async()=>value),false);
 assert.equal(await boundedAndroidVpnCancel(async()=>{throw Error('fixture');}),false);assert.equal(await boundedAndroidVpnCancel(()=>{throw Error('fixture');}),false);
 const late=boundedAndroidVpnCancel(()=>new Promise(r=>{resolve=r;}),5);assert.equal(await late,false);resolve({closed:true,available:false});assert.equal(await late,false);
});
test('actual Android entry exposes status and cancellation only; no native authority, permission launch, service registration or OS routing',()=>{
 const p=readFileSync('android-native/TimorPlugin.java','utf8'),boundary=readFileSync('android-native/vpnqa/AndroidVpnLockedBoundary.java','utf8'),adapter=readFileSync('android-native/vpnqa/AndroidVpnPermissionAdapterDraft.java','utf8'),build=readFileSync('scripts/android-prepare.mjs','utf8');
 const seam=p.slice(p.indexOf('private final AndroidVpnLockedBoundary'),p.indexOf('public void getLauncherIcon'));
 assert.match(seam,/public void vpnAccountStatus/);assert.match(seam,/public void cancelVpnAccountAccess/);assert.equal((seam.match(/public void /g)||[]).length,2);assert.doesNotMatch(seam,/getString\(|getBoolean\(|getObject\(|\.prepare\(|\.begin\(/);
 assert.match(p,/handleOnDestroy\(\) \{\s*vpnAccountBoundary\.destroy\(\)/);assert.match(boundary,/NATIVE_RECEIPT_AUTHORITY_PRESENT=false/);assert.match(boundary,/currentPrincipal\(\)\{return null;\}/);assert.match(boundary,/verify\([^)]*\)\{return null;\}/);assert.match(boundary,/currentLease\([^)]*\)\{return false;\}/);assert.match(boundary,/public boolean available\(\)\{return false;\}/);assert.match(adapter,/PLATFORM_PERMISSION_ENABLED=false/);
 assert.doesNotMatch(boundary,/VpnService|Builder|\.prepare\(/);assert.doesNotMatch(build,/BIND_VPN_SERVICE|android\.net\.VpnService/);
});
test('Android logout, PIN gate and pre-auth callbacks invalidate before existing awaits; only no-argument cancel bridge',()=>{
 const social=readFileSync('src/renderer/social/SocialProvider.tsx','utf8'),gate=readFileSync('src/renderer/social/Gate.tsx','utf8'),mobile=readFileSync('src/mobile/main.tsx','utf8'),bridge=readFileSync('src/renderer/social/androidVpnAccountBoundary.ts','utf8');
 const logout=social.slice(social.indexOf('async logout()'),social.indexOf('async addFriend(',social.indexOf('async logout()')));assert.match(logout,/await resetAndroidVpnBeforeAuth\(\);\s*await resetLocalAssistantAccount\(\)/);assert.ok(logout.indexOf('resetAndroidVpnBeforeAuth')<logout.indexOf('signOut(auth)'));
 assert.match(gate,/resetAndroidVpnBeforeAuth\(\)\.then\(\(\)=>resetLocalAssistantAccount\(\)\)\.then\(\(\)=>signOut\(auth\)\)/);assert.ok(mobile.indexOf('installAndroidVpnAccountBoundary();')<mobile.indexOf('createRoot('));
 assert.match(bridge,/beforeAuthStateChanged\(auth,resetAndroidVpnBeforeAuth/);assert.match(bridge,/Capacitor\.getPlatform\(\)!=='android'/);assert.match(bridge,/native\.cancelVpnAccountAccess\(\)/);assert.doesNotMatch(bridge,/getIdToken|\.uid|setSession\(|\.prepare\(|\.enable\(|\.connect\(/);
});
