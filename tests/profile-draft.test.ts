import { test } from 'node:test';
import assert from 'node:assert/strict';
import { profileDraftView, profileDraftPatch, setProfileDraftField, normalizeProfilePatch } from '../src/renderer/social/profileDraft';
const empty = { avatar: '', about: '' };
const loaded = { avatar: 'pk:dog:2', about: 'Существующее описание' };

test('untouched profile fields follow late snapshots and never become a write', () => {
  assert.deepEqual(profileDraftView(empty, {}), empty);
  assert.deepEqual(profileDraftView(loaded, {}), loaded);
  assert.deepEqual(profileDraftPatch(loaded, {}), {});
});
test('editing one field preserves the other even after a later snapshot', () => {
  const about = setProfileDraftField({}, empty, 'about', '  Новое описание  ');
  assert.deepEqual(profileDraftView(loaded, about), { avatar: loaded.avatar, about: '  Новое описание  ' });
  assert.deepEqual(profileDraftPatch(loaded, about), { about: 'Новое описание' });
  const avatar = setProfileDraftField({}, loaded, 'avatar', 'pk:fox:3');
  const remote = { ...loaded, about: 'Из другого устройства' };
  assert.deepEqual(profileDraftPatch(remote, avatar), { avatar: 'pk:fox:3' });
  assert.deepEqual(profileDraftView(remote, avatar), { avatar: 'pk:fox:3', about: remote.about });
});
test('explicit clear is retained while reverting a changed field discards override', () => {
  let patch = setProfileDraftField({}, loaded, 'avatar', '');
  patch = setProfileDraftField(patch, loaded, 'about', '');
  assert.deepEqual(profileDraftPatch(loaded, patch), { avatar: '', about: '' });
  patch = setProfileDraftField(patch, loaded, 'avatar', loaded.avatar);
  assert.deepEqual(profileDraftPatch(loaded, patch), { about: '' });
});
test('only explicitly present, valid fields are written to updateDoc', () => {
  assert.deepEqual(normalizeProfilePatch({}), {});
  assert.deepEqual(normalizeProfilePatch({ about: '  новая   строка  ' }), { about: 'новая строка' });
  assert.deepEqual(normalizeProfilePatch({ avatar: '' }), { avatar: '' });
  assert.deepEqual(normalizeProfilePatch({ avatar: 'pk:cat:1', about: '' }), { avatar: 'pk:cat:1', about: '' });
  assert.throws(() => normalizeProfilePatch({ avatar: 'https://example.invalid/avatar' }), /аватар/);
  assert.deepEqual(normalizeProfilePatch({ about: 'ok', name: 'not writable' } as { about: string }), { about: 'ok' });
});
