import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { LocalBuildManager } from '../src/main/localBuildManager';
import { auditArtifact } from '../src/main/localArchiveAudit';
import { localKey } from '../src/shared/localBuildTransfer';
import {
  configuredPeerTurn,
  relaySdp,
  parsePeerSignal,
  localPeerId,
} from '../src/shared/peerBuildSignal';
import type { BuildManifest } from '../src/shared/buildManifest';
import type { Instance } from '../src/shared/types';
const manifest: BuildManifest = {
  schema: 1,
  name: 'Test',
  mcVersion: '26.4',
  loader: 'fabric',
  loaderVersion: '0.17.2',
  files: [],
  unavailable: ['mods/own.jar'],
  managed: [],
  options: {},
};
async function setup() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'peer-native-test-')),
    src = path.join(root, 'src'),
    temp = path.join(root, 'temp');
  await fs.mkdir(path.join(src, 'mods'), { recursive: true });
  const file = path.join(src, 'mods', 'own.jar');
  const z = new AdmZip();
  z.addFile('org/example/Example.class', Buffer.from('test source'));
  const data = z.toBuffer();
  await fs.writeFile(file, data);
  const deps = {
    describe: async () => ({ root: src, manifest }),
    consent: async () => true,
    install: async (directory: string) => {
      assert.deepEqual(await fs.readFile(path.join(directory, 'mods', 'own.jar')), data);
      return { id: 'installed' } as Instance;
    },
  };
  return {
    root,
    src,
    temp,
    file,
    data,
    deps,
    cleanup: () => fs.rm(root, { recursive: true, force: true }),
  };
}
test('native approval requires every file, binds consent, validates and cleans received staging', async () => {
  const x = await setup();
  try {
    const sender = new LocalBuildManager({ ...x.deps, stagingRoot: path.join(x.temp, 'send') }),
      receiver = new LocalBuildManager({ ...x.deps, stagingRoot: path.join(x.temp, 'receive') });
    const preview = await sender.preview('id', false);
    const approval = {
      instanceId: 'id',
      from: 'a',
      to: 'b',
      recipientName: 'Friend',
      preview,
      approved: [localKey('mods', 'own.jar')],
    };
    await assert.rejects(sender.prepareSend({ ...approval, approved: [] }, false));
    const result = await sender.prepareSend(approval, false);
    await assert.rejects(
      receiver.approveReceive(
        result.offer,
        { ...result.expected, fingerprint: '0'.repeat(128) },
        'Friend',
      ),
    );
    await receiver.approveReceive(result.offer, result.expected, 'Friend');
    await assert.rejects(receiver.install(result.offer.id));
    for (;;) {
      const frame = await sender.next(result.offer.id);
      if (!frame) break;
      await receiver.frame(result.offer.id, frame);
    }
    await receiver.complete(result.offer.id);
    await sender.finishSend(result.offer.id);
    const instance = await receiver.install(result.offer.id);
    assert.equal(instance.id, 'installed');
    assert.deepEqual(await fs.readdir(path.join(x.temp, 'receive')), []);
  } finally {
    await x.cleanup();
  }
});
test('modified bytes cannot leave sender even in first chunk', async () => {
  const x = await setup();
  try {
    const sender = new LocalBuildManager({ ...x.deps, stagingRoot: x.temp });
    const preview = await sender.preview('id', false);
    const result = await sender.prepareSend(
      {
        instanceId: 'id',
        from: 'a',
        to: 'b',
        recipientName: 'Friend',
        preview,
        approved: [localKey('mods', 'own.jar')],
      },
      false,
    );
    const changed = Buffer.from(x.data);
    changed[32] ^= 1;
    await fs.writeFile(x.file, changed);
    await assert.rejects(sender.next(result.offer.id), /changed/);
  } finally {
    await x.cleanup();
  }
});
test('audit rejects private paths, nested archives and hardlinks', async () => {
  const x = await setup();
  try {
    for (const name of [
      'saves/level.dat',
      'logs/latest.log',
      'tokens.json',
      'META-INF/x.jar',
      '../secret.key',
    ]) {
      const z = new AdmZip();
      z.addFile(name, Buffer.from('test'));
      await fs.writeFile(x.file, z.toBuffer());
      await assert.rejects(auditArtifact(x.src, 'mods', 'own.jar'));
    }
    await fs.writeFile(x.file, x.data);
    await fs.link(x.file, x.file + '.copy');
    await assert.rejects(auditArtifact(x.src, 'mods', 'own.jar'));
  } finally {
    await x.cleanup();
  }
});
test('native refusal leaves no transfer capacity occupied', async () => {
  const x = await setup();
  try {
    const sender = new LocalBuildManager({
      ...x.deps,
      stagingRoot: x.temp,
      consent: async () => false,
    });
    const preview = await sender.preview('id', false);
    await assert.rejects(
      sender.prepareSend(
        {
          instanceId: 'id',
          from: 'a',
          to: 'b',
          recipientName: 'Friend',
          preview,
          approved: [localKey('mods', 'own.jar')],
        },
        false,
      ),
    );
    assert.deepEqual(await sender.preview('id', false), preview);
  } finally {
    await x.cleanup();
  }
});
test('TURN only, HostVDS exact address, signal expiry and sanitized related address', () => {
  const sdp = [
    'v=0',
    'o=- 123 2 IN IP4 127.0.0.1',
    's=-',
    't=0 0',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    'a=fingerprint:sha-256 ' + Array(32).fill('AB').join(':'),
    'a=candidate:1 1 udp 123 31.56.196.196 40000 typ relay raddr 192.168.0.1 rport 1234',
  ].join('\r\n');
  assert.ok(relaySdp(sdp)?.includes('raddr 0.0.0.0 rport 0'));
  assert.equal(relaySdp(sdp.replace('typ relay', 'typ host')), null);
  assert.equal(relaySdp(sdp.replace('31.56.196.196', '8.8.8.8')), null);
  assert.deepEqual(
    configuredPeerTurn([
      {
        urls: ['stun:evil.net', 'turn:31.56.196.196:3478', 'turn:evil.net:3478'],
        username: 'test',
        credential: 'test',
      },
    ])[0]?.urls,
    ['turn:31.56.196.196:3478'],
  );
  const now = Date.now(),
    s = {
      id: '12345678-1234-1234-1234-123456789012',
      from: 'a',
      to: 'b',
      friendId: localPeerId('a', 'b'),
      issuedAt: now,
      expiresAt: now + 1800000,
      bytes: 400,
      fingerprint: 'a'.repeat(128),
      state: 'offered',
      offerSdp: sdp,
    };
  assert.ok(parsePeerSignal(s));
  assert.equal(parsePeerSignal(s, now + 1800001), null);
  assert.equal(parsePeerSignal({ ...s, friendId: 'c_d' }), null);
});
