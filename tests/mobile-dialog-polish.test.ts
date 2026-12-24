import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('permission modal is a solid themed surface even with translucent glass theme', () => {
  const css = readFileSync('src/mobile/permissions.css', 'utf8');
  assert.match(css, /--permissions-solid: #[0-9a-f]{6}/i);
  assert.match(css, /\.permissions-sheet\s*\{[^}]*background-color: var\(--permissions-solid\)/);
  assert.match(css, /\.permissions-sheet\s*\{[^}]*background-image: linear-gradient\(/);
  assert.match(css, /\.permissions-body\s*\{[^}]*overflow-y: auto/);
  assert.match(css, /\.permissions-footer\s*\{[^}]*flex: none/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /:root\[data-style='glass'\] \.permissions-sheet[\s\S]*?background-color: rgba\(55, 56, 74, \.88\)/);
  assert.match(css, /backdrop-filter: blur\(14px\)/);
  const component = readFileSync('src/mobile/PermissionChecklist.tsx', 'utf8');
  assert.match(component, /aria-modal="true"/);
  assert.match(component, /onClick=\{onClose\}>Не сейчас/);
  assert.match(component, /onClick=\{\(\) => void request\(key\)\}/);
});

test('chat plus preserves the live cinema access and keeps the cinema card out of the list', () => {
  const app = readFileSync('src/mobile/App.tsx', 'utf8');
  const menu = readFileSync('src/mobile/ChatActionsMenu.tsx', 'utf8');
  assert.match(app, /const canWatch = useCinemaAccess\(\)/);
  assert.match(app, /if \(canWatch\) setCinema\(true\)/);
  assert.match(app, /<ChatActionsMenu[^>]*canWatch=\{canWatch\}/);
  assert.match(app, /cinema && canWatch && <Cinema/);
  assert.doesNotMatch(app, /className="card cinema-entry-button"/);
  assert.match(menu, /canWatch \? \['friend', 'group', 'cinema'\] : \['friend', 'group'\]/);
  assert.match(menu, /role="menu"/);
  assert.match(menu, /timor-back/);
  assert.match(menu, /ArrowDown/);
  const css = readFileSync('src/mobile/chat-actions-menu.css', 'utf8');
  assert.match(css, /:root\[data-style='glass'\] \.chat-actions-panel[\s\S]*?background-color: rgba\(55, 56, 74, \.88\)/);
});
