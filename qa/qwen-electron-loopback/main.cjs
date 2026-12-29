'use strict';
/* global require: readonly, module: readonly, process: readonly, Buffer: readonly, console: readonly, AbortSignal: readonly, AbortController: readonly */
// Standalone QA only; no launcher imports, model, accounts, or external requests.
/* eslint-disable @typescript-eslint/no-require-imports -- Packaged standalone QA entry point intentionally uses CommonJS. */
const assert = require('node:assert/strict');
const http = require('node:http');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const { realpathSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
/* eslint-enable @typescript-eslint/no-require-imports */
const markers = [];
const SIZE = 131073;
const OFFSET = 32769;
const SHA = '53d2815c2b9e85bc031f29520083feb606df97b57a5d3105569651177738ebea';
const payload = Buffer.from(Array.from({ length: SIZE }, (_, i) => (i * 31 + 17) & 255));
function mark(name) { markers.push(name); console.log('PASS ' + name); }
function identity(value) { return value == null || value.split(',').every(x => x.trim().toLowerCase() === 'identity'); }

async function consume(response) {
  assert.ok(identity(response.headers.get('content-encoding')));
  const reader = response.body.getReader();
  const hash = createHash('sha256');
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      assert.ok(length <= SIZE);
      hash.update(value);
    }
  } finally { reader.releaseLock(); }
  return { length, sha256: hash.digest('hex') };
}

async function runLoopback() {
  const requests = [];
  const failures = [];
  const server = http.createServer((req, res) => {
    requests.push(req.url);
    try {
      assert.equal(req.method, 'GET');
      assert.equal(req.socket.remoteAddress, '127.0.0.1');
      assert.equal(req.headers.cookie, undefined);
      assert.equal(req.headers.authorization, undefined);
      assert.ok(!req.headers['proxy-authorization']);
      assert.ok(identity(req.headers['accept-encoding']));
      assert.equal(req.headers['cache-control'], 'no-cache');
      if (req.url === '/redirect') {
        assert.equal(req.headers.range, undefined);
        res.writeHead(302, { Location: '/must-not-follow', 'Content-Length': 0 });
        res.end();
      } else if (req.url === '/full') {
        assert.equal(req.headers.range, undefined);
        res.writeHead(200, { 'Content-Length': SIZE, 'Content-Encoding': 'identity' });
        res.write(payload.subarray(0, 991));
        res.end(payload.subarray(991));
      } else if (req.url === '/range') {
        assert.equal(req.headers.range, 'bytes=' + OFFSET + '-');
        res.writeHead(206, { 'Content-Length': SIZE - OFFSET,
          'Content-Range': 'bytes ' + OFFSET + '-' + (SIZE - 1) + '/' + SIZE,
          'Content-Encoding': 'identity' });
        res.end(payload.subarray(OFFSET));
      } else if (req.url === '/abort') {
        assert.equal(req.headers.range, undefined);
        res.writeHead(200, { 'Content-Length': SIZE, 'Content-Encoding': 'identity' });
        res.write(payload.subarray(0, 1));
        // Intentionally keep the remaining body pending until the client aborts.
      } else {
        throw Error('unexpected path');
      }
    } catch (e) { failures.push(String(e)); res.destroy(); }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const get = (p, signal = AbortSignal.timeout(10000), range) => globalThis.fetch(base + p, {
      method: 'GET', redirect: 'manual', credentials: 'omit', signal,
      headers: { 'Accept-Encoding': 'identity', 'Cache-Control': 'no-cache',
        ...(range ? { Range: range } : {}) },
    });
    let r = await get('/redirect');
    assert.equal(r.status, 302);
    assert.equal(r.redirected, false);
    assert.equal(r.headers.get('location'), '/must-not-follow');
    await r.arrayBuffer();
    mark('MANUAL_REDIRECT');
    r = await get('/full');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-length'), String(SIZE));
    assert.deepEqual(await consume(r), { length: SIZE, sha256: SHA });
    mark('FULL_STREAM_SHA256');
    r = await get('/range', AbortSignal.timeout(10000), 'bytes=' + OFFSET + '-');
    assert.equal(r.status, 206);
    assert.equal(r.headers.get('content-range'), 'bytes ' + OFFSET + '-' + (SIZE - 1) + '/' + SIZE);
    assert.equal(r.headers.get('content-length'), String(SIZE - OFFSET));
    const hash = createHash('sha256').update(payload.subarray(0, OFFSET));
    const reader = r.body.getReader();
    let size = OFFSET;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        assert.ok(size <= SIZE);
        hash.update(value);
      }
    } finally { reader.releaseLock(); }
    assert.ok(identity(r.headers.get('content-encoding')));
    assert.equal(size, SIZE);
    assert.equal(hash.digest('hex'), SHA);
    mark('EXACT_RANGE_206');
    const controller = new AbortController();
    r = await get('/abort', AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]));
    const ar = r.body.getReader();
    try {
      assert.equal((await ar.read()).value.length, 1);
      const pending = ar.read();
      const rejected = assert.rejects(pending, e => e.name === 'AbortError');
      await delay(50);
      controller.abort();
      await rejected;
    } finally { ar.releaseLock(); }
    mark('ABORT_PENDING_READ');
    assert.deepEqual(failures, []);
    assert.deepEqual(requests, ['/redirect', '/full', '/range', '/abort']);
    mark('LOOPBACK_ONLY_NO_CREDENTIALS');
    return [...markers];
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

async function electronMain() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- only loaded inside real packaged Electron, never in the Node fixture
  const { app } = require('electron');
  let resultPath;
  try {
    assert.equal(process.platform, 'win32');
    assert.equal(process.arch, 'x64');
    assert.equal(process.versions.electron, '44.12.2');
    assert.equal(app.isPackaged, true);
    const stage = path.dirname(process.execPath);
    assert.match(path.basename(stage), /^timor-qwen-electron-qa-[a-f0-9]{32}$/);
    assert.equal(path.basename(process.execPath), 'TimorQwenLoopbackQA.exe');
    const real = realpathSync(stage);
    assert.equal(real.toLowerCase(), stage.toLowerCase());
    const profile = path.join(stage, 'isolated-user-data');
    const sessions = path.join(stage, 'isolated-session-data');
    // Both paths are new and owned by this disposable QA stage.
    mkdirSync(profile);
    mkdirSync(sessions);
    app.setPath('userData', profile);
    app.setPath('sessionData', sessions);
    resultPath = path.join(stage, 'qa-result.json');
    await app.whenReady();
    const passed = await runLoopback();
    await fs.writeFile(resultPath, JSON.stringify({
      status: 'PASS', electron: process.versions.electron,
      node: process.versions.node, platform: process.platform, arch: process.arch,
      packaged: app.isPackaged, markers: passed
    }) + '\n', { flag: 'wx' });
    app.exit(0);
  } catch (e) {
    console.error(String(e && e.stack || e));
    if (resultPath) await fs.writeFile(resultPath, JSON.stringify({ status: 'FAIL', markers, error: String(e) }) + '\n', {flag: 'wx'}).catch(() => {});
    app.exit(1);
  }
}
if (process.versions.electron) void electronMain();
else if (require.main === module) runLoopback().catch(e => { console.error(e); process.exitCode = 1; });
