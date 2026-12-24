import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendshipId, toFriendship } from '../src/renderer/social/model';

test('дружба: общий ID и направление заявки', () => {
  assert.equal(friendshipId('b', 'a'), friendshipId('a', 'b'));
  const data = { users: ['a', 'b'], from: 'a', status: 'pending', names: { a: 'A', b: 'B' } };
  assert.equal(toFriendship('a_b', data, 'a').state, 'outgoing');
  assert.equal(toFriendship('a_b', data, 'b').state, 'incoming');
  assert.equal(toFriendship('a_b', data, 'b').name, 'A');
});

import {
  cleanMessage,
  isUnread,
  sortMessages,
  MAX_MESSAGE,
  type ChatMessage,
} from '../src/renderer/social/model';

const msg = (id: string, from: string, at: number): ChatMessage => ({
  id,
  from,
  text: id,
  at,
  pending: false,
});

test('чат: текст обрезается и пустой не отправляется', () => {
  assert.equal(cleanMessage('   '), '');
  assert.equal(cleanMessage('  привет '), 'привет');
  assert.equal(cleanMessage('a'.repeat(MAX_MESSAGE + 50)).length, MAX_MESSAGE);
});

test('чат: непрочитанным считается только новое сообщение друга', () => {
  assert.equal(isUnread(undefined, 'me', 0), false);
  assert.equal(isUnread(msg('1', 'friend', 100), 'me', 50), true);
  assert.equal(isUnread(msg('1', 'friend', 100), 'me', 100), false);
  assert.equal(isUnread(msg('1', 'me', 100), 'me', 0), false);
});

test('чат: порядок сообщений по времени', () => {
  const sorted = sortMessages([msg('c', 'a', 30), msg('b', 'a', 10), msg('a', 'a', 10)]);
  assert.deepEqual(
    sorted.map((m) => m.id),
    ['a', 'b', 'c'],
  );
});

import {
  cleanName,
  isInitiator,
  parseChannels,
  parseMessages,
  parseVoice,
} from '../src/renderer/social/model';

test('голос: предложение отправляет тот, кто вошёл позже, ровно один из двоих', () => {
  assert.equal(isInitiator(200, 'b', 100, 'a'), true);
  assert.equal(isInitiator(100, 'a', 200, 'b'), false);
  // одинаковое время — решает ID, но тоже ровно один
  assert.notEqual(isInitiator(100, 'a', 100, 'b'), isInitiator(100, 'b', 100, 'a'));
});

test('группы: названия чистятся', () => {
  assert.equal(cleanName('  мои   друзья ', 32), 'мои друзья');
  assert.equal(cleanName('x'.repeat(50), 32).length, 32);
});

test('группы: каналы, голос и сообщения читаются из базы', () => {
  assert.deepEqual(
    parseChannels({
      b: { name: 'Голос', type: 'voice' },
      a: { name: 'общий', type: 'text' },
      c: { name: 'x', type: 'bad' },
    }),
    [
      { id: 'a', name: 'общий', type: 'text' },
      { id: 'b', name: 'Голос', type: 'voice' },
    ],
  );
  assert.deepEqual(parseChannels(null), []);
  const v = parseVoice({ c1: { u2: { name: 'B', at: 20 }, u1: { name: 'A', at: 10 } }, c2: null });
  assert.deepEqual(
    v['c1']!.map((m) => m.uid),
    ['u1', 'u2'],
  );
  assert.equal(v['c2'], undefined);
  const m = parseMessages({
    '-b': { from: 'u', text: 'два', at: 2 },
    '-a': { from: 'u', text: 'раз', at: 1 },
  });
  assert.deepEqual(
    m.map((x) => x.text),
    ['раз', 'два'],
  );
});

import { normalizeDevices, resolveDevice } from '../src/renderer/social/model';

test('устройства: дубли и «default» убираются, подписи подставляются', () => {
  const list = [
    { deviceId: 'default', label: 'Default', kind: 'audioinput' },
    { deviceId: 'a', label: 'USB Mic', kind: 'audioinput' },
    { deviceId: 'a', label: 'USB Mic', kind: 'audioinput' },
    { deviceId: 'b', label: '', kind: 'audioinput' },
    { deviceId: 'c', label: 'Колонки', kind: 'audiooutput' },
    { deviceId: '', label: '', kind: 'audioinput' },
  ];
  const mics = normalizeDevices(list, 'audioinput');
  assert.deepEqual(
    mics.map((m) => m.label),
    ['USB Mic', 'Микрофон 2'],
  );
  assert.equal(normalizeDevices(list, 'audiooutput').length, 1);
  assert.equal(resolveDevice('a', mics), 'a');
  assert.equal(resolveDevice('gone', mics), '');
});

import {
  AVATAR_CATEGORIES,
  AVATARS_PER_CATEGORY,
  PRESET_AVATARS_PER_CATEGORY,
  presetAvatarMatches,
  MAX_CUSTOM_AVATAR,
  avatarId,
  avatarSrc,
  avatarSvg,
  cleanAbout,
  defaultAvatar,
  isValidAvatar,
  nameColor,
  parseAvatarId,
} from '../src/renderer/social/avatars';
import { plural } from '../src/renderer/social/model';

test('аватары: ровно 500 штук, все разные и корректные', () => {
  const seen = new Set<string>();
  for (const c of AVATAR_CATEGORIES) {
    for (let n = 0; n < AVATARS_PER_CATEGORY; n++) {
      const svg = avatarSvg(c.id, n);
      assert.match(svg, /^<svg [^>]*viewBox="0 0 16 16"/);
      assert.ok(svg.endsWith('</svg>'));
      seen.add(svg);
    }
  }
  assert.equal(AVATAR_CATEGORIES.length * AVATARS_PER_CATEGORY, 500);
  assert.equal(seen.size, 500);
});

test('иллюстрированные аватары: уникальный набор и сохранение старых ID', () => {
  const seen = new Set<string>();
  for (const c of AVATAR_CATEGORIES) {
    for (let n = 0; n < PRESET_AVATARS_PER_CATEGORY; n++) {
      const url = avatarSrc(avatarId(c.id, n));
      assert.match(url, /^data:image\/webp;base64,/);
      assert.equal(seen.has(url), false);
      seen.add(url);
    }
    for (let n = 0; n < AVATARS_PER_CATEGORY; n++) {
      const old = avatarId(c.id,n);
      assert.equal(avatarSrc(old), avatarSrc(avatarId(c.id,n % PRESET_AVATARS_PER_CATEGORY)));
      assert.equal(presetAvatarMatches(old,c.id,n % PRESET_AVATARS_PER_CATEGORY), true);
    }
  }
  assert.equal(seen.size, 80);
  const own = 'data:image/webp;base64,AAAA';
  assert.equal(avatarSrc(own),own);
  assert.equal(presetAvatarMatches(own,'cat',0),false);
});

test('аватары: проверка значения профиля', () => {
  assert.equal(isValidAvatar(''), true);
  assert.equal(isValidAvatar(avatarId('cat', 49)), true);
  assert.equal(isValidAvatar('pk:cat:50'), false);
  assert.equal(isValidAvatar('pk:nope:1'), false);
  assert.equal(isValidAvatar('data:image/webp;base64,AAAA'), true);
  assert.equal(isValidAvatar('data:image/svg+xml;base64,AAAA'), false);
  assert.equal(isValidAvatar('https://evil.example/x.png'), false);
  assert.equal(isValidAvatar(`data:image/png;base64,${'A'.repeat(MAX_CUSTOM_AVATAR)}`), false);
  assert.deepEqual(parseAvatarId('pk:fox:7'), { cat: 'fox', n: 7 });
  assert.equal(avatarSrc('pk:bear:3').startsWith('data:image/webp;base64,'), true);
  assert.equal(avatarSrc('мусор'), '');
});

test('аватары: по умолчанию стабильный и допустимый, «о себе» чистится', () => {
  assert.equal(defaultAvatar('abc'), defaultAvatar('abc'));
  assert.equal(isValidAvatar(defaultAvatar('abc')), true);
  assert.equal(nameColor('u1'), nameColor('u1'));
  assert.equal(cleanAbout('  строю   замки \n '), 'строю замки');
  assert.equal(cleanAbout('я'.repeat(200)).length, 80);
});

test('склонение: участник, участника, участников', () => {
  const f: [string, string, string] = ['участник', 'участника', 'участников'];
  assert.deepEqual(
    [1, 2, 5, 11, 12, 21, 22, 25, 111].map((n) => plural(n, f)),
    [
      'участник',
      'участника',
      'участников',
      'участников',
      'участников',
      'участник',
      'участника',
      'участников',
      'участников',
    ],
  );
});

import { buildIceServers, explainFailure, hasTurn, validTurn } from '../src/renderer/social/ice';

test('TURN: пустой список = только STUN, ошибочные записи отбрасываются', () => {
  assert.equal(buildIceServers([]).length, 1);
  assert.equal(hasTurn([]), false);
  const good = { urls: ['turn:h:80', 'turns:h:443?transport=tcp'], username: 'u', credential: 'p' };
  const bad = [
    { urls: ['http://h'], username: 'u', credential: 'p' },
    { urls: ['turn:h:80'], username: '', credential: 'p' },
    { urls: ['turn:h:80', 'oops'], username: 'u', credential: 'p' },
  ];
  assert.deepEqual(
    validTurn([good, ...bad]).map((t) => t.urls),
    [good.urls, ['turn:h:80']],
  );
  assert.equal(buildIceServers([good]).length, 2);
});

test('звонки: причина «нет связи» понятна', () => {
  assert.match(explainFailure({ host: 2, srflx: 0, relay: 0 }, false), /блокирует.*TURN/);
  assert.match(explainFailure({ host: 2, srflx: 1, relay: 0 }, false), /строгий роутер/);
  assert.match(explainFailure({ host: 2, srflx: 1, relay: 0 }, true), /не отвечает/);
  assert.match(explainFailure({ host: 2, srflx: 1, relay: 2 }, true), /даже через сервер/);
});
