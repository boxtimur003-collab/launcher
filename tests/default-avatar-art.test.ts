import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaultUserAvatarSrc, defaultGroupAvatarSrc, avatarSrc, avatarViewSrc, groupIconSrc } from '../src/renderer/social/avatars';
import * as web from '../web/assets/default-avatar-art.mjs';

test('new defaults are local illustrated WebP files, both platforms assign the same stable artwork', () => {
  const users = new Set<string>(), groups = new Set<string>();
  for (let i=0;i<256;i++) {
    const id = 'fixture-id-' + i;
    const user = defaultUserAvatarSrc(id), group = defaultGroupAvatarSrc(id);
    assert.equal(user, web.defaultUserAvatarSrc(id));
    assert.equal(group, web.defaultGroupAvatarSrc(id));
    assert.equal(avatarViewSrc('', id), user);
    assert.equal(groupIconSrc(id), group);
    users.add(user); groups.add(group);
  }
  assert.equal(users.size, 8);
  assert.equal(groups.size, 4);
  for (const src of [...users, ...groups]) {
    assert.match(src, /^data:image\/webp;base64,/);
    const bytes=Buffer.from(src.split(',')[1]!, 'base64');
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    assert.ok(bytes.length < 7000);
  }
  assert.equal([...users].some(src=>groups.has(src)), false);
});
test('existing chosen presets, uploaded photos, and server group icons are never replaced', () => {
  const photo='data:image/png;base64,AAAA';
  assert.equal(avatarViewSrc(photo,'u'), photo);
  assert.equal(avatarViewSrc('pk:cat:49','u'), avatarSrc('pk:cat:49'));
  assert.equal(avatarViewSrc('bad value','u'),defaultUserAvatarSrc('u'));
  assert.equal(groupIconSrc('g',photo),photo);
  const remote='https://example.test/known-group.png';
  assert.equal(groupIconSrc('g',remote),remote);
  assert.equal(groupIconSrc('g',''),defaultGroupAvatarSrc('g'));
});
test('APK regular text reserves last-line metadata and rendered media uses the shared sizing rules', () => {
  const css = readFileSync('src/mobile/chatMenu.css', 'utf8');
  assert.match(css, /\.text-message \.bubble-text::after\s*\{[^}]*width: var\(--message-tail\)/);
  assert.match(css, /\.text-message \.bubble-meta\s*\{[^}]*position: absolute; right: 10px; bottom: 7px/);
  const chat = readFileSync('src/renderer/components/chatBits.tsx','utf8');
  assert.match(chat,/textMessage \? ' text-message'/);
  assert.match(chat,/circleMedia \? ' circle-media'/);
  const styles=readFileSync('src/renderer/styles/chat-composer.css','utf8');
  assert.match(styles,/\.att-circle-box\s*\{[^}]*aspect-ratio: 1/);
  assert.match(styles,/textarea::placeholder[^}]*opacity: 1/);
});
