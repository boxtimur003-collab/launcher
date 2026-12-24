import test from 'node:test';
import assert from 'node:assert/strict';
import { selectAndroidUpdate, type AndroidRelease } from '../src/mobile/updateChannel';
const repo = 'boxtimur003-collab/launcher';
function release(tag: string, name: string, extra: Partial<AndroidRelease> = {}): AndroidRelease {
  return { tag_name: tag, prerelease: tag.startsWith('android-next-v'), assets: [{ name, browser_download_url: `https://github.com/${repo}/releases/download/${tag}/${name}` }], ...extra };
}
const legacy = release('v1.17.68', 'TimorLauncher-1.17.68.apk');
const next = release('android-next-v1.18.1', 'TimorLauncher-AndroidNext-1.18.1.apk');
test('legacy and Android Next never accept each other’s APKs', () => {
  assert.equal(selectAndroidUpdate([next], '1.17.60', repo, false), null);
  assert.equal(selectAndroidUpdate([legacy], '1.18.0', repo, true), null);
  assert.equal(selectAndroidUpdate([legacy,next], '1.17.60', repo, false)?.version, '1.17.68');
  assert.equal(selectAndroidUpdate([legacy,next], '1.18.0', repo, true)?.version, '1.18.1');
});
test('only exact stable channel tag, APK filename, URL and newer version are accepted', () => {
  const wrong = [release('android-next-v1.18.9','TimorLauncher-1.18.9.apk'), release('android-next-v1.18.10','TimorLauncher-AndroidNext-1.18.9.apk'), release('android-next-v1.18.11','TimorLauncher-AndroidNext-1.18.11.apk',{prerelease:false}), release('android-next-v1.18.12','TimorLauncher-AndroidNext-1.18.12.apk',{draft:true}), release('android-next-v1.18.13','TimorLauncher-AndroidNext-1.18.13.apk',{assets:[{name:'TimorLauncher-AndroidNext-1.18.13.apk',browser_download_url:'https://github.com/other/repo/releases/download/file.apk'}]})];
  assert.equal(selectAndroidUpdate(wrong, '1.18.0', repo, true), null);
  assert.equal(selectAndroidUpdate([next], '1.18.1', repo, true), null);
  const latest = release('android-next-v1.18.20','TimorLauncher-AndroidNext-1.18.20.apk');
  assert.equal(selectAndroidUpdate([...wrong, latest, next], '1.18.0',repo,true)?.version,'1.18.20');
});
