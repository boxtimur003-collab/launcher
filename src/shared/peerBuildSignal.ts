/// <reference lib="dom" />
import {
  LOCAL_TRANSFER_MAX_AGE,
  LOCAL_TRANSFER_MAX_BYTES,
  type LocalTransferExpectation,
} from './localBuildTransfer';
export const PEER_RELAY_IPV4 = '31.56.196.196';
export type PeerSignal = LocalTransferExpectation & {
  friendId: string;
  issuedAt: number;
  expiresAt: number;
  state: 'offered' | 'connecting';
  offerSdp: string;
  answerSdp?: string;
};
export const localPeerId = (a: string, b: string) => [a, b].sort().join('_');
export function configuredPeerTurn(servers: RTCIceServer[]): RTCIceServer[] {
  return servers.flatMap((s) => {
    const urls = (Array.isArray(s.urls) ? s.urls : [s.urls]).filter(
      (url) =>
        /^turns?:(31\.56\.196\.196|31-56-196-196\.sslip\.io)(?::\d{1,5})?(?:\?transport=(?:udp|tcp))?$/.test(
          url,
        ) &&
        (!url.match(/:(\d{1,5})(?:\?|$)/) || Number(url.match(/:(\d{1,5})(?:\?|$)/)![1]) <= 65535),
    );
    return urls.length ? [{ urls, username: s.username, credential: s.credential }] : [];
  });
}
export function relaySdp(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 16000) return null;
  const lines = raw.trim().split(/\r?\n/);
  if (lines.length > 256) return null;
  let candidates = 0,
    media = 0,
    fingerprint = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('a=candidate:')) {
      const p = l.split(' ');
      if (
        p.length < 8 ||
        p[1] !== '1' ||
        !/^(UDP|TCP)$/i.test(p[2]) ||
        p[4] !== PEER_RELAY_IPV4 ||
        !/^\d+$/.test(p[5]) ||
        Number(p[5]) < 1 ||
        Number(p[5]) > 65535 ||
        p[6] !== 'typ' ||
        p[7] !== 'relay' ||
        p.length % 2
      )
        return null;
      for (let j = 8; j < p.length; j += 2) {
        if (
          ![
            'raddr',
            'rport',
            'tcptype',
            'generation',
            'network-id',
            'network-cost',
            'ufrag',
          ].includes(p[j])
        )
          return null;
        if (p[j] === 'raddr') p[j + 1] = '0.0.0.0';
        if (p[j] === 'rport') p[j + 1] = '0';
      }
      lines[i] = p.join(' ');
      candidates++;
    } else if (l.startsWith('m=')) {
      if (!/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel$/.test(l)) return null;
      media++;
    } else if (l.startsWith('c=') && !/^c=IN IP4 (0\.0\.0\.0|31\.56\.196\.196)$/.test(l))
      return null;
    else if (
      l.startsWith('o=') &&
      !/^o=- \d+ \d+ IN IP4 (127\.0\.0\.1|0\.0\.0\.0|31\.56\.196\.196)$/.test(l)
    )
      return null;
    else if (l.startsWith('a=remote-candidates') || l.startsWith('a=rtcp:')) return null;
    else if (/^a=fingerprint:sha-256 (?:[A-Fa-f0-9]{2}:){31}[A-Fa-f0-9]{2}$/.test(l))
      fingerprint = true;
  }
  return candidates && media === 1 && fingerprint ? lines.join('\r\n') + '\r\n' : null;
}
export function parsePeerSignal(raw: unknown, now = Date.now()): PeerSignal | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const keys = [
    'id',
    'from',
    'to',
    'friendId',
    'issuedAt',
    'expiresAt',
    'bytes',
    'fingerprint',
    'state',
    'offerSdp',
    ...(p.state === 'connecting' ? ['answerSdp'] : []),
  ];
  if (Object.keys(p).length !== keys.length || keys.some((k) => !Object.hasOwn(p, k))) return null;
  if (
    typeof p.id !== 'string' ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(p.id) ||
    typeof p.from !== 'string' ||
    typeof p.to !== 'string' ||
    ![p.from, p.to].every((v) => /^[A-Za-z0-9_-]{1,128}$/.test(v)) ||
    p.from === p.to ||
    p.friendId !== localPeerId(p.from, p.to) ||
    typeof p.issuedAt !== 'number' ||
    typeof p.expiresAt !== 'number' ||
    !Number.isSafeInteger(p.issuedAt) ||
    p.issuedAt > now + 15000 ||
    p.expiresAt !== p.issuedAt + LOCAL_TRANSFER_MAX_AGE ||
    p.expiresAt <= now ||
    typeof p.bytes !== 'number' ||
    !Number.isSafeInteger(p.bytes) ||
    p.bytes < 4 ||
    p.bytes > LOCAL_TRANSFER_MAX_BYTES ||
    typeof p.fingerprint !== 'string' ||
    !/^[a-f0-9]{128}$/.test(p.fingerprint) ||
    !['offered', 'connecting'].includes(String(p.state))
  )
    return null;
  const offer = relaySdp(p.offerSdp),
    answer = p.state === 'connecting' ? relaySdp(p.answerSdp) : null;
  if (!offer || (p.state === 'connecting' && !answer)) return null;
  return { ...p, offerSdp: offer, ...(answer ? { answerSdp: answer } : {}) } as PeerSignal;
}
