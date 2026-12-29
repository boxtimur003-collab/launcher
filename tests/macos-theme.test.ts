import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STYLES, isStyleName, styleFx } from '../src/shared/styles';
import { parseMobileAppearance, DEFAULT_APPEARANCE } from '../src/shared/mobileAppearance';
import { pickaxeMaterial } from '../src/shared/pickaxeMaterial';

test('macOS is a selectable static launcher style and preserves other appearance preferences', () => {
  const macos = STYLES.filter(style => style.id === 'macos');
  assert.equal(macos.length, 1);
  assert.equal(macos[0].label, 'macOS');
  assert.equal(macos[0].sceneKind, 'gradient');
  assert.equal(isStyleName('macos'), true);
  assert.equal(styleFx('macos'), null);
  assert.equal(pickaxeMaterial('macos'), 'iron');
  assert.deepEqual(parseMobileAppearance({ style: 'macos', theme: 'light', accent: 'amber', motion: false, scene: false }),
    { style: 'macos', theme: 'light', accent: 'amber', motion: false, scene: false });
  assert.equal(DEFAULT_APPEARANCE.style, 'classic');
  assert.equal(isStyleName('macOS'), false, 'display name is not an implicit style ID');
});

test('macOS chrome is scoped to the style and native shell, mobile does not import desktop scenes', () => {
  const css = readFileSync('src/renderer/styles/macos-theme.css', 'utf8');
  assert.match(css, /:root\[data-style='macos'\] \.app > \.body > \.sidebar \{ display: contents; \}/);
  assert.match(css, /:root\[data-style='macos'\] \.sidebar nav \{[\s\S]+grid-row: 3;/);
  assert.match(css, /:root\[data-style='macos'\] \.app:has\(> \.shell\):has\(\.screen\) > nav \{ display: none; \}/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /prefers-reduced-transparency: reduce/);
  const mobile = readFileSync('src/mobile/main.tsx', 'utf8');
  assert.match(mobile, /macos-theme\.css/);
  assert.doesNotMatch(mobile, /theme-scenes-desktop\.css/);
  assert.match(readFileSync('src/renderer/main.tsx', 'utf8'), /macos-theme\.css/);
});

test('macOS dock selects with a tile-only spring and a static indicator when motion is reduced', () => {
  const css = readFileSync('src/renderer/styles/macos-theme.css', 'utf8');
  assert.match(css, /:root\[data-style='macos'\] \.sidebar \.nav-item\.active > :is\(svg,img\) \{[^}]+animation: macos-dock-select 420ms ease-out;/);
  assert.match(css, /:root\[data-style='macos'\] \.app:has\(> \.shell\) > nav button\.on > span \{[^}]+animation: macos-dock-select 420ms ease-out;/);
  assert.match(css, /@keyframes macos-dock-select \{[\s\S]+42% \{ transform: translateY\(-3px\) scale\(1\.12\); \}/);
  assert.match(css, /@media \(hover: hover\) and \(pointer: fine\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]+?transform: none !important;/);
  assert.match(css, /:root\[data-style='macos'\]\[data-motion='off'\]/);
  assert.match(css, /\.nav-item\.active::after \{[^}]+height: 3px;/);
  assert.match(css, /nav button\.on::after \{[^}]+height: 3px;/);
  assert.match(css, /\.nav-item:focus-visible \{[^}]+outline: 2px solid var\(--accent\);/);
  assert.match(css, /nav button:focus-visible \{[^}]+outline: 2px solid var\(--accent\);/);
  assert.match(readFileSync('src/mobile/App.tsx','utf8'), /aria-current=\{tab === id \? 'page' : undefined\}/);
});
