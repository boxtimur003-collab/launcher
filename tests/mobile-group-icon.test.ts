import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { avatarSrc, defaultAvatar, groupIconSrc } from '../src/renderer/social/avatars';

test('Android: список групп передаёт серверный значок, как и экран группы', () => {
  const app = readFileSync('src/mobile/App.tsx', 'utf8');
  assert.match(app, /icon:\s*<GroupTile\s+id=\{g\.id\}\s+icon=\{g\.icon\}/);
  assert.match(app, /lead=\{<GroupTile\s+id=\{group\.id\}\s+icon=\{group\.icon\}/);
  assert.match(readFileSync('src/renderer/components/Avatar.tsx', 'utf8'), /src=\{groupIconSrc\(props\.id, props\.icon\)\}/);
});

test('Android: общий значок группы сохраняет фото и предсказуемый резервный аватар', () => {
  const id = 'minecraft-server';
  for (const icon of ['data:image/png;base64,AAAA', 'https://example.test/minecraft.png']) {
    assert.equal(groupIconSrc(id, icon), icon);
  }
  const fallback = avatarSrc(defaultAvatar(`group:${id}`));
  assert.equal(groupIconSrc(id), fallback);
  assert.equal(groupIconSrc(id, ''), fallback);
});
