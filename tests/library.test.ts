import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSections,
  compareVersions,
  matchesQuery,
  moveGroup,
  sortInstances,
} from '../src/renderer/lib/library';
import type { Instance } from '../src/shared/types';

const mk = (p: Partial<Instance> & { id: string }): Instance => ({
  name: p.id,
  mcVersion: '1.20.1',
  loader: 'fabric',
  loaderVersion: '0.15.0',
  versionId: null,
  installed: true,
  javaPath: '',
  ramMb: null,
  createdAt: 0,
  lastPlayed: null,
  source: 'manual',
  group: null,
  ...p,
});

test('compareVersions: числовое сравнение релизов', () => {
  assert.ok(compareVersions('1.20.4', '1.9.4') > 0);
  assert.ok(compareVersions('1.8', '1.8.9') < 0);
  assert.equal(compareVersions('1.20', '1.20.0'), 0);
  assert.ok(compareVersions('24w14a', '1.20.4') < 0);
});

test('sortInstances: имя с числами, версия, дата', () => {
  const l = [mk({ id: 'Pack 10' }), mk({ id: 'pack 2' }), mk({ id: 'Alpha' })];
  assert.deepEqual(
    sortInstances(l, 'name', 'asc').map((i) => i.id),
    ['Alpha', 'pack 2', 'Pack 10'],
  );
  const v = [
    mk({ id: 'a', mcVersion: '1.9.4' }),
    mk({ id: 'b', mcVersion: '1.20.1' }),
    mk({ id: 'c', mcVersion: '1.12.2' }),
  ];
  assert.deepEqual(
    sortInstances(v, 'version', 'desc').map((i) => i.id),
    ['b', 'c', 'a'],
  );
  const d = [mk({ id: 'x', lastPlayed: 5 }), mk({ id: 'y', lastPlayed: 9 }), mk({ id: 'z' })];
  assert.deepEqual(
    sortInstances(d, 'lastPlayed', 'desc').map((i) => i.id),
    ['y', 'x', 'z'],
  );
});

test('matchesQuery: по названию, версии, загрузчику, группе', () => {
  const i = mk({ id: 'Tech', mcVersion: '1.19.2', loader: 'forge', group: 'Друзья' });
  assert.ok(matchesQuery(i, 'tech'));
  assert.ok(matchesQuery(i, '1.19 forge'));
  assert.ok(matchesQuery(i, 'друзья'));
  assert.ok(!matchesQuery(i, 'fabric'));
});

test('buildSections: порядок групп, пустые группы, поиск', () => {
  const list = [
    mk({ id: 'alpha', group: 'B' }),
    mk({ id: 'beta', group: 'A' }),
    mk({ id: 'gamma' }),
    mk({ id: 'delta', group: 'Ghost' }),
  ];
  const s = buildSections(list, ['A', 'B', 'Empty'], '', 'name', 'asc');
  assert.deepEqual(
    s.map((x) => x.name),
    ['A', 'B', 'Empty', 'Ghost', null],
  );
  const q = buildSections(list, ['A', 'B', 'Empty'], 'gamma', 'name', 'asc');
  assert.deepEqual(
    q.map((x) => x.name),
    [null],
  );
});

test('moveGroup: вниз и вверх', () => {
  assert.deepEqual(moveGroup(['A', 'B', 'C'], 'A', 'C'), ['B', 'C', 'A']);
  assert.deepEqual(moveGroup(['A', 'B', 'C'], 'C', 'A'), ['C', 'A', 'B']);
  assert.deepEqual(moveGroup(['A', 'B'], 'A', 'A'), ['A', 'B']);
});
