import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TURN_ADMIN_EMAIL,
  TURN_MAX_CREDENTIAL,
  TURN_MAX_URLS,
  TURN_MAX_URL_LENGTH,
  TURN_MAX_USERNAME,
  classifyProbe,
  isTurnAdmin,
  isTurnAdminEmail,
  parseTurnDoc,
  parseUrlLines,
  summarizeProbes,
  turnFingerprint,
  turnTransport,
  turnUrlProblem,
  validateTurnForm,
} from '../src/shared/turnConfig';
import { resolveTurn } from '../src/renderer/social/ice';

test('админ TURN: только почта создателя и только подтверждённая', () => {
  assert.equal(TURN_ADMIN_EMAIL, 'boxtimur003@gmail.com');
  assert.equal(isTurnAdminEmail('boxtimur003@gmail.com'), true);
  assert.equal(isTurnAdminEmail('  BoxTimur003@Gmail.com '), true);
  assert.equal(isTurnAdminEmail('boxtimur004@gmail.com'), false);
  assert.equal(isTurnAdminEmail('boxtimur003@gmail.com.evil.ru'), false);
  assert.equal(isTurnAdminEmail(null), false);
  assert.equal(isTurnAdminEmail(undefined), false);

  assert.equal(isTurnAdmin('boxtimur003@gmail.com', true), true);
  // без подтверждения почты права нет: иначе можно занять чужую почту обычной регистрацией
  assert.equal(isTurnAdmin('boxtimur003@gmail.com', false), false);
  assert.equal(isTurnAdmin('boxtimur003@gmail.com', null), false);
  assert.equal(isTurnAdmin('other@gmail.com', true), false);
  assert.equal(isTurnAdmin(null, true), false);
});

test('адрес TURN: принимаются только turn: и turns:, ошибки объясняются', () => {
  const good = [
    'turn:1.2.3.4',
    'turn:1.2.3.4:3478',
    'turn:1.2.3.4:3478?transport=udp',
    'turn:turn.example.com:443?transport=tcp',
    'turns:turn.example.com:5349?transport=tcp',
  ];
  for (const u of good) assert.equal(turnUrlProblem(u), null, u);

  assert.match(turnUrlProblem('stun:stun.l.google.com:19302') ?? '', /STUN/);
  assert.match(turnUrlProblem('http://example.com') ?? '', /turn:/);
  assert.match(turnUrlProblem('example.com:3478') ?? '', /turn:/);
  assert.match(turnUrlProblem('TURN:1.2.3.4') ?? '', /turn:/);
  assert.match(turnUrlProblem('turn:host:99999') ?? '', /порт/);
  assert.match(turnUrlProblem('turn:host:0') ?? '', /порт/);
  assert.notEqual(turnUrlProblem('turn:host with space:3478'), null);
  assert.notEqual(turnUrlProblem('turn:host/path'), null);
  assert.notEqual(turnUrlProblem('turn:host:3478?transport=sctp'), null);
  assert.notEqual(turnUrlProblem('turn:host:3478?x=1'), null);
  assert.notEqual(turnUrlProblem('turn:'), null);
  assert.notEqual(turnUrlProblem(`turn:${'a'.repeat(TURN_MAX_URL_LENGTH)}`), null);
});

test('адрес TURN: способ соединения определяется по адресу', () => {
  assert.equal(turnTransport('turn:h:3478'), 'udp');
  assert.equal(turnTransport('turn:h:3478?transport=udp'), 'udp');
  assert.equal(turnTransport('turn:h:443?transport=tcp'), 'tcp');
  assert.equal(turnTransport('turns:h:5349?transport=tcp'), 'tls');
});

test('адреса по строкам: пустые пропускаются, повторы убираются, регистр схемы исправляется', () => {
  const r = parseUrlLines(
    '  Turn:1.2.3.4:3478 \r\n\n turn:1.2.3.4:3478\nturns:h.example.com:5349?transport=tcp\n',
  );
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.urls, ['turn:1.2.3.4:3478', 'turns:h.example.com:5349?transport=tcp']);

  const bad = parseUrlLines('turn:1.2.3.4:3478\nstun:x:1\nоп очятка');
  assert.equal(bad.urls.length, 1);
  assert.equal(bad.errors.length, 2);
  assert.match(bad.errors[0]!, /^Строка 2:/);
  assert.match(bad.errors[1]!, /^Строка 3:/);

  assert.deepEqual(parseUrlLines('  \n ').errors, ['Впишите хотя бы один адрес сервера.']);

  const many = Array.from({ length: TURN_MAX_URLS + 1 }, (_, i) => `turn:h${i}:3478`).join('\n');
  assert.equal(parseUrlLines(many).errors.length, 1);
  assert.equal(parseUrlLines(many).urls.length, TURN_MAX_URLS + 1);
});

test('форма TURN: корректные данные дают конфиг, ошибки не содержат пароль', () => {
  const ok = validateTurnForm({
    urlsText: 'turn:1.2.3.4:3478?transport=udp\nturn:1.2.3.4:443?transport=tcp',
    username: ' timor_ab12 ',
    credential: 'S3cretPassw0rdS3cretPassw0rd ',
  });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.config, {
    urls: ['turn:1.2.3.4:3478?transport=udp', 'turn:1.2.3.4:443?transport=tcp'],
    username: 'timor_ab12',
    credential: 'S3cretPassw0rdS3cretPassw0rd',
  });

  const secret = 'pass with spaces';
  const bad = validateTurnForm({ urlsText: 'oops', username: '', credential: secret });
  assert.equal(bad.ok, false);
  assert.equal(bad.config, null);
  assert.ok(bad.errors.length >= 3);
  assert.ok(bad.errors.every((e) => !e.includes(secret)));

  const long = validateTurnForm({
    urlsText: 'turn:h:3478',
    username: 'u'.repeat(TURN_MAX_USERNAME + 1),
    credential: 'p'.repeat(TURN_MAX_CREDENTIAL + 1),
  });
  assert.equal(long.errors.length, 2);
  assert.equal(
    validateTurnForm({ urlsText: 'turn:h', username: 'u', credential: 'a\nb' }).ok,
    false,
  );
});

test('отпечаток формы меняется вместе с данными (результат проверки не «переезжает»)', () => {
  const a = { urls: ['turn:h:3478'], username: 'u', credential: 'p' };
  assert.equal(turnFingerprint(a), turnFingerprint({ ...a, urls: [...a.urls] }));
  assert.notEqual(turnFingerprint(a), turnFingerprint({ ...a, credential: 'q' }));
  assert.notEqual(turnFingerprint(a), turnFingerprint({ ...a, urls: ['turn:h:3479'] }));
});

test('документ config/turn: неверная форма отбрасывается, время читается', () => {
  assert.equal(parseTurnDoc(null), null);
  assert.equal(parseTurnDoc('x'), null);
  assert.equal(parseTurnDoc({ urls: 'turn:h', username: 'u', credential: 'p' }), null);
  assert.equal(parseTurnDoc({ urls: ['turn:h'], username: 1, credential: 'p' }), null);
  const d = parseTurnDoc({
    urls: ['turn:h:3478', 5, null],
    username: 'u',
    credential: 'p',
    updatedAt: { toMillis: () => 1234 },
    updatedBy: 'uid1',
  });
  assert.deepEqual(d, {
    urls: ['turn:h:3478'],
    username: 'u',
    credential: 'p',
    updatedAt: 1234,
    updatedBy: 'uid1',
  });
  assert.equal(parseTurnDoc({ urls: [], username: 'u', credential: 'p' })?.updatedAt, null);
});

test('какие TURN действуют: настройка из базы важнее запасной, при ошибке — запасная', () => {
  const fallback = [{ urls: ['turn:fallback:3478'], username: 'f', credential: 'f' }];
  const cloud = { urls: ['turn:cloud:3478', 'oops'], username: 'u', credential: 'p' };

  const fromCloud = resolveTurn(cloud, fallback);
  assert.equal(fromCloud.source, 'cloud');
  // прежний валидатор: опечатка в одной записи не ломает остальные
  assert.deepEqual(fromCloud.servers, [
    { urls: ['turn:cloud:3478'], username: 'u', credential: 'p' },
  ]);

  for (const broken of [
    null,
    undefined,
    'мусор',
    { urls: ['oops'], username: 'u', credential: 'p' },
    { urls: ['turn:h'], username: '', credential: 'p' },
    { urls: ['turn:h'], username: 'u' },
  ]) {
    const r = resolveTurn(broken, fallback);
    assert.equal(r.source, 'fallback');
    assert.deepEqual(r.servers, fallback);
  }
  // запасной список пуст и документа нет: только STUN, как раньше
  assert.deepEqual(resolveTurn(null, []).servers, []);
});

test('проверка TURN: понятный результат по каждому адресу', () => {
  const none = { errors: [], timedOut: false, relay: 0 };
  const udp = 'turn:h:3478?transport=udp';
  assert.equal(classifyProbe({ ...none, url: udp, relay: 1 }).status, 'ok');
  assert.equal(
    classifyProbe({ ...none, url: udp, errors: [{ code: 401, text: 'Unauthorized' }] }).status,
    'auth',
  );
  // неверный пароль важнее «не отвечает», даже если рядом есть ошибка 701
  assert.equal(
    classifyProbe({
      ...none,
      url: udp,
      errors: [
        { code: 701, text: '' },
        { code: 401, text: '' },
      ],
    }).status,
    'auth',
  );
  const timeout = classifyProbe({ ...none, url: udp, timedOut: true });
  assert.equal(timeout.status, 'unreachable');
  assert.match(timeout.message, /UDP/);
  assert.match(
    classifyProbe({ ...none, url: 'turn:h:443?transport=tcp', timedOut: true }).message,
    /TCP/,
  );
  const tls = classifyProbe({ ...none, url: 'turns:h:5349?transport=tcp', timedOut: true });
  assert.match(tls.message, /TLS/);
  assert.match(tls.message, /сертификат/);
  assert.equal(
    classifyProbe({ ...none, url: udp, errors: [{ code: 701, text: '' }] }).status,
    'unreachable',
  );
  assert.equal(classifyProbe({ ...none, url: udp }).status, 'unreachable');
  assert.match(
    classifyProbe({ ...none, url: udp, errors: [{ code: 486, text: '' }] }).message,
    /486/,
  );
  assert.match(
    classifyProbe({ ...none, url: udp, errors: [{ code: 403, text: '' }] }).message,
    /403/,
  );
  assert.match(
    classifyProbe({ ...none, url: udp, errors: [{ code: 0, text: '' }] }).message,
    /Браузер/,
  );
  assert.equal(
    classifyProbe({ ...none, url: udp, errors: [{ code: 500, text: '' }] }).status,
    'error',
  );
});

test('итог проверки: все / часть / ни один', () => {
  const line = (status: 'ok' | 'auth' | 'unreachable' | 'error') => ({
    url: 'u',
    status,
    message: '',
  });
  assert.equal(summarizeProbes([line('ok'), line('ok')]), 'ok');
  assert.equal(summarizeProbes([line('ok'), line('unreachable')]), 'partial');
  assert.equal(summarizeProbes([line('auth'), line('error')]), 'fail');
  assert.equal(summarizeProbes([]), 'fail');
});

// ---------- правила Firestore не должны разойтись с кодом клиента ----------

const rules = readFileSync('firebase/firestore.rules', 'utf8');
// проверяем сами правила, а не комментарии к ним
const code = rules.replace(/\/\/.*$/gm, '');

test('правила Firestore: админ, подтверждение почты и запрет на остальные config/*', () => {
  assert.ok(code.includes(`'${TURN_ADMIN_EMAIL}'`), 'в правилах другая почта создателя');
  assert.match(code, /request\.auth\.token\.email_verified == true/);
  assert.match(code, /match \/config\/turn \{/);
  // общего правила на config/{что-угодно} быть не должно: остальные документы закрыты по умолчанию
  assert.doesNotMatch(code, /match \/config\/\{/);
  assert.match(code, /allow read: if gate\(\) && \(signedIn\(\)\s*\);/);
  assert.match(
    rules,
    /allow create, update: if gate\(\) && \(isTurnAdmin\(\) && validTurnDoc\(request\.resource\.data\)\s*\);/,
  );
  assert.match(code, /allow delete: if gate\(\) && \(isTurnAdmin\(\)\s*\);/);
});

test('правила Firestore: форма документа и лимиты совпадают с клиентом', () => {
  const fields = "['urls', 'username', 'credential', 'updatedAt', 'updatedBy']";
  assert.ok(code.includes(`hasOnly(${fields})`));
  assert.ok(code.includes(`hasAll(${fields})`));
  assert.ok(code.includes(`d.urls.size() >= 1 && d.urls.size() <= ${TURN_MAX_URLS}`));
  assert.ok(code.includes(`urls[i].size() <= ${TURN_MAX_URL_LENGTH}`));
  assert.ok(code.includes(`d.username.size() <= ${TURN_MAX_USERNAME}`));
  assert.ok(code.includes(`d.credential.size() <= ${TURN_MAX_CREDENTIAL}`));
  assert.match(code, /d\.updatedAt == request\.time/);
  assert.match(code, /d\.updatedBy == request\.auth\.uid/);
  // каждый из шести адресов проверяется отдельно: циклов в правилах нет
  for (let i = 0; i < TURN_MAX_URLS; i++) assert.ok(code.includes(`turnUrlOk(d.urls, ${i})`));
  assert.ok(!code.includes(`turnUrlOk(d.urls, ${TURN_MAX_URLS})`));
});

test('правила Firestore: регулярное выражение адреса принимает то же, что клиент', () => {
  const m = /urls\[i\]\.matches\('([^']+)'\)/.exec(rules);
  assert.ok(m, 'в правилах не найдено выражение для адреса');
  const re = new RegExp(m[1]!);
  const urls = [
    'turn:1.2.3.4',
    'turn:1.2.3.4:3478',
    'turn:1.2.3.4:3478?transport=udp',
    'turn:turn.example.com:443?transport=tcp',
    'turns:turn.example.com:5349?transport=tcp',
    'stun:stun.l.google.com:19302',
    'http://x.ru',
    'turn:host with space',
    'turn:host/path',
    'turn:host:3478?transport=sctp',
    'turn:host:3478?x=1',
    'turn:',
    'TURN:1.2.3.4',
    'turn:host:123456',
    '',
  ];
  for (const u of urls) {
    // порт 1..65535 правила проверить не могут, это делает только клиент: берём адреса с допустимым портом
    const client = turnUrlProblem(u) === null;
    assert.equal(re.test(u), client, `разошлись на «${u}»`);
  }
});
