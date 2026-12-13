import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNewerVersion, markCommits } from '../src/main/commits';

test('коммиты: заголовок, описание и отметка установленного', () => {
  const make = (sha: string, message: string) => ({
    sha,
    html_url: 'u',
    commit: { message, author: null },
  });
  const list = markCommits([make('b', 'новое\n\nподробности'), make('a', 'старое')], 'a');
  assert.equal(list[0]?.title, 'новое');
  assert.equal(list[0]?.body, 'подробности');
  assert.deepEqual(
    list.map((c) => c.current),
    [false, true],
  );
});

test('версии сравниваются как числа', () => {
  assert.ok(isNewerVersion('1.4.10', '1.4.9'));
  assert.ok(!isNewerVersion('1.4.9', '1.4.9'));
});
