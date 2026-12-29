import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { STYLES } from '../src/shared/styles';
import { parseMobileAppearance } from '../src/shared/mobileAppearance';

test('every desktop/mobile style has a local compressed scene and static preview', () => {
  const root = process.cwd();
  const css = readFileSync(join(root, 'src/renderer/styles/theme-scenes.css'), 'utf8');
  const webCss = readFileSync(join(root, 'web/assets/theme-scenes.css'), 'utf8');
  let total = 0;
  for (const style of STYLES) {
    if (style.sceneKind === 'gradient') {
      // The launcher-only macOS style uses a static native CSS composition, not
      // an extra compressed image or web route. All existing image styles retain
      // the exact compatibility and budget checks below.
      assert.equal(style.id, 'macos');
      const rule = css.match(/:root\[data-style='macos'\], \[data-theme-preview='macos'\]\s*\{([^}]*)\}/)?.[1];
      assert.ok(rule);
      assert.match(rule, /--theme-scene:[\s\S]+gradient\(/);
      assert.doesNotMatch(rule, /url\(|animation|transition/);
      continue;
    }
    const file = join(root, 'src/renderer/assets/theme-scenes', style.id + '.webp');
    const data = readFileSync(file);
    assert.equal(data.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(data.subarray(8, 12).toString('ascii'), 'WEBP');
    assert.deepEqual(readFileSync(join(root, 'web/assets/theme-scenes', style.id + '.webp')), data, style.id + ' web copy matches native');
    assert.ok(webCss.includes(style.id + '.webp'));
    assert.ok(statSync(file).size < 180_000, style.id + ' artwork budget');
    total += data.length;
    assert.ok(css.includes(`[data-theme-preview='${style.id}']`), style.id + ' preview');
    assert.ok(css.includes(`data-style='${style.id}'`), style.id + ' scene');
  }
  assert.ok(total < 1_500_000, 'all static artwork stays under 1.5 MB');
  // Only an enabled scene applies the app wallpaper; the independent welcome stays visible.
  assert.ok(css.includes(":root[data-scene='on'] .app"));
  assert.ok(css.includes(":root[data-scene='on'] .screen"));
  assert.match(css, /\.hero\.theme-hero\s*\{[^}]*background: var\(--theme-scene\)/);
  const home = readFileSync(join(root, 'src/renderer/pages/Home.tsx'), 'utf8');
  assert.match(home, /className="hero theme-hero"/);
  assert.doesNotMatch(home, /buildCover|hero-art|has-instance-cover|no-instance-cover/);
  assert.ok(!css.includes("data-scene='off'"), 'welcome hero is independent of the global wallpaper toggle');
  assert.ok(webCss.includes("not([data-wall=image])"));
  assert.ok(!webCss.includes("not([data-wall=none])"), "no extra chat pattern does not disable static theme scene");
  assert.match(readFileSync(join(root, "web/assets/chat-tc2.js"), "utf8"), /k: 'scene', label: 'Рисованный фон темы'/);
  assert.equal(parseMobileAppearance({ scene: false }).scene, false);
  assert.equal(parseMobileAppearance({}).scene, true);
});


test('all HD masters are shared by web and desktop, but not imported by the mobile entrypoint', () => {
  const root = process.cwd();
  const desktop = readFileSync(join(root, 'src/renderer/styles/theme-scenes-desktop.css'), 'utf8');
  const web = readFileSync(join(root, 'web/assets/theme-scenes.css'), 'utf8');
  assert.match(web, /@media \(min-width:1000px\)/);
  for (const style of STYLES) {
    if (style.sceneKind === 'gradient') {
      assert.equal(style.id, 'macos');
      const rule = desktop.match(/:root\[data-style='macos'\]\s*\{([^}]*)\}/)?.[1];
      assert.ok(rule);
      assert.match(rule, /--theme-scene-desktop:[\s\S]+gradient\(/);
      assert.doesNotMatch(rule, /url\(|animation|transition/);
      continue;
    }
    const path = `theme-scenes-hd/${style.id}.webp`;
    const data = readFileSync(join(root, 'src/renderer/assets', path));
    assert.equal(data.subarray(0,4).toString('ascii'), 'RIFF');
    assert.equal(data.subarray(8,12).toString('ascii'), 'WEBP');
    assert.deepEqual(readFileSync(join(root, 'web/assets', path)), data);
    assert.notDeepEqual(data, readFileSync(join(root, 'src/renderer/assets/theme-scenes', style.id + '.webp')), style.id + ' wallpaper is distinct from companion hero');
    assert.ok(desktop.includes(path));
    assert.ok(web.includes(path));
  }
  assert.match(readFileSync(join(root, 'src/renderer/main.tsx'), 'utf8'), /theme-scenes-desktop\.css/);
  assert.doesNotMatch(readFileSync(join(root, 'src/mobile/main.tsx'), 'utf8'), /theme-scenes-desktop\.css/);
});


test('all sixteen web theme previews and full wallpapers have distinct local image bytes', () => {
  const root=process.cwd(), css=readFileSync(join(root,'web/assets/theme-scenes.css'),'utf8');
  const expected={graphite:'classic',forest:'forest',midnight:'midnight',snow:'winter',aurora:'aurora',anime:'anime',sunset:'sunset',autumn:'autumn',light:'light',glass:'glass',neon:'neon',cyber:'cyber',matrix:'matrix',minimal:'minimal',gradient:'gradient',bubbles:'bubbles'};
  const regHashes=new Set<string>(),hdHashes=new Set<string>();let extraReg=0,extraHd=0;
  for(const [theme,scene] of Object.entries(expected)){
    assert.ok(css.includes(`html[data-theme=${theme}], .tc-theme[data-t=${theme}] { --tc-theme-scene:url('./theme-scenes/${scene}.webp'); }`));
    assert.ok(css.includes(`html[data-theme=${theme}] { --tc-theme-scene-hd: url('./theme-scenes-hd/${scene}.webp'); }`));
    const regular=readFileSync(join(root,'web/assets/theme-scenes',scene+'.webp')),high=readFileSync(join(root,'web/assets/theme-scenes-hd',scene+'.webp'));
    for(const [bytes,hashes] of [[regular,regHashes],[high,hdHashes]] as const){assert.equal(bytes.subarray(8,12).toString('ascii'),'WEBP');hashes.add(createHash('sha256').update(bytes).digest('hex'));}
    if(['forest','sunset','midnight','aurora','light'].includes(theme)){extraReg+=regular.length;extraHd+=high.length;assert.ok(regular.length<180_000);assert.ok(high.length<450_000);}
  }
  assert.equal(regHashes.size,16);assert.equal(hdHashes.size,16);assert.ok(extraReg<400_000);assert.ok(extraHd<900_000);
});
