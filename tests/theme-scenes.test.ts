import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { STYLES } from '../src/shared/styles';
import { parseMobileAppearance } from '../src/shared/mobileAppearance';

test('every desktop/mobile style has a local compressed scene and static preview', () => {
  const root = process.cwd();
  const css = readFileSync(join(root, 'src/renderer/styles/theme-scenes.css'), 'utf8');
  const webCss = readFileSync(join(root, 'web/assets/theme-scenes.css'), 'utf8');
  let total = 0;
  for (const style of STYLES) {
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
  assert.ok(css.includes("data-scene='off'"));
  assert.ok(webCss.includes("not([data-wall=image]):not([data-wall=none])"));
  assert.match(readFileSync(join(root, "web/assets/chat-tc2.js"), "utf8"), /k: 'scene', label: 'Рисованный фон темы'/);
  assert.equal(parseMobileAppearance({ scene: false }).scene, false);
  assert.equal(parseMobileAppearance({}).scene, true);
});
