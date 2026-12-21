import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseVideo } from '../src/shared/video';

test('кинозал: разбор ссылок', () => {
  assert.equal(parseVideo('https://youtu.be/dQw4w9WgXcQ')?.kind, 'youtube');
  assert.equal(parseVideo('https://rutube.ru/video/abc123/')?.kind, 'rutube');
  assert.equal(parseVideo('https://site.ru/a.mp4')?.kind, 'file');
  assert.equal(parseVideo('javascript:alert(1)'), null);
});

test('правила Firestore: строки не разорваны и скобки сходятся', () => {
  const code = readFileSync('firebase/firestore.rules', 'utf8')
    .split(/\r?\n/)
    .map((line) => line.replace(/'[^']*'|\/\/.*$/g, ''))
    .join('\n');
  assert.ok(!code.includes("'"), 'есть незакрытая строка');
  for (const [open, close] of ['()', '{}', '[]']) {
    assert.equal(code.split(open!).length, code.split(close!).length, open);
  }
});
