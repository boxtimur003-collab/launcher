import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('desktop Google bridge uses isolated transient auth; persistent launcher retains both local stores', () => {
  const bridge = readFileSync('web/desktop-login.html', 'utf8');
  assert.match(bridge, /}, 'timor-launcher-bridge'\);/);
  assert.match(bridge, /initializeAuth\(app, \{ persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver \}\)/);
  assert.match(bridge, /signInWithPopup\(auth, new GoogleAuthProvider\(\)\)/);
  const firebase = readFileSync('src/renderer/social/firebase.ts', 'utf8');
  assert.match(firebase, /persistence: \[indexedDBLocalPersistence, browserLocalPersistence\]/);
  assert.doesNotMatch(firebase, /signOut\(/);
});

test('website update removes only its service worker and cache, preserving all user storage', async () => {
  const removed: string[] = [], unregistered: string[] = [];
  let fresh = '';
  const win: { tcUpdateSite?: () => Promise<void> } = {};
  const guarded = new Proxy({}, { get: () => { throw new Error('Persistent session storage was accessed'); } });
  runInNewContext(readFileSync('web/assets/update-site.js', 'utf8'), {
    URL, window: Object.assign(win, { caches: true }),
    document: { addEventListener() {} },
    navigator: { serviceWorker: { getRegistrations: async () => [
      { active: { scriptURL: 'https://test.example/sw.js' }, unregister: async () => { unregistered.push('own'); } },
      { active: { scriptURL: 'https://test.example/another-sw.js' }, unregister: async () => { unregistered.push('other'); } }
    ] } },
    caches: { keys: async () => ['timor-web-v10', 'other'], delete: async (key: string) => { removed.push(key); } },
    localStorage: guarded, sessionStorage: guarded, indexedDB: guarded,
    location: { origin: 'https://test.example', href: 'https://test.example/?view=chat', replace: (url: string) => { fresh = url; } },
  });
  await win.tcUpdateSite?.();
  assert.deepEqual(removed, ['timor-web-v10']);
  assert.deepEqual(unregistered, ['own']);
  assert.equal(new URL(fresh).searchParams.get('view'), 'chat');
  assert.ok(new URL(fresh).searchParams.get('tc_update'));
});

test('Android startup asks no permissions; only explicit, supported feature selections request a grant', () => {
  const activity = readFileSync('android-native/MainActivity.java', 'utf8');
  assert.doesNotMatch(activity, /requestPermissions\(|ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS/);
  const plugin = readFileSync('android-native/TimorPlugin.java', 'utf8');
  assert.match(plugin, /requestPermissionForAlias\(feature, call, "featurePermissionResult"\)/);
  assert.match(plugin, /!feature\.equals\("mic"\) && !feature\.equals\("camera"\) && !feature\.equals\("notifications"\)/);
  const manifest = readFileSync('scripts/android-prepare.mjs', 'utf8');
  assert.doesNotMatch(manifest, /SYSTEM_ALERT_WINDOW|REQUEST_IGNORE_BATTERY_OPTIMIZATIONS|BIND_ACCESSIBILITY_SERVICE/);
  assert.match(manifest, /WAKE_LOCK/);
  const checklist = readFileSync('src/mobile/PermissionChecklist.tsx', 'utf8');
  assert.match(checklist, /onClick=\{\(\) => void request\(key\)\}/);
  assert.match(checklist, /Не сейчас/);
});
