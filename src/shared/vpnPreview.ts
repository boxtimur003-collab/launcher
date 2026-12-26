import {singleJsonProfile} from './vpnJsonProfile';
/** Offline shape recognition only; never returns any input-derived string or connection config. */
export type PreviewProtocol = 'VLESS' | 'VMess' | 'Trojan' | 'Shadowsocks' | 'Hysteria' | 'Hysteria2' | 'Подписка';
export type VpnPreviewResult = { ok: true; protocol: PreviewProtocol } | { ok: false };
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const METHODS = new Set(['aes-128-gcm', 'aes-256-gcm', 'chacha20-ietf-poly1305']);
const clean = (s: string): boolean => s.length > 0 && !/[\s\\\u200b-\u200f\u202a-\u202e\u2060-\u206f]/u.test(s) && !Array.from(s).some(c => c.charCodeAt(0) < 32 || (c.charCodeAt(0) >= 127 && c.charCodeAt(0) <= 159));
function port(value: unknown): boolean {
  if (typeof value !== 'string' && typeof value !== 'number') return false;
  const s = String(value);
  return /^[1-9]\d{0,4}$/.test(s) && Number(s) <= 65535;
}
// MVP intentionally accepts DNS names only; cannot establish DNS publicness without network resolution.
function dnsName(raw: string): boolean {
  const h = raw.toLowerCase();
  return h.length <= 253 && /\.[a-z]{2,63}$/.test(h) &&
    h.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) &&
    !/(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|onion|arpa)$/.test(h);
}
function decode(s: string): string {
  const v = decodeURIComponent(s);
  if (!clean(v) || v.length > 4096) throw new Error('Invalid');
  return v;
}
function base64(raw: string): string {
  if (!/^[a-z0-9+/_-]+={0,2}$/i.test(raw)) throw new Error('Invalid');
  const s = raw.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (s.length % 4 === 1 || (raw.includes('=') && raw.length % 4 !== 0)) throw new Error('Invalid');
  const bytes = atob(s.padEnd(Math.ceil(s.length / 4) * 4, '='));
  if (btoa(bytes).replace(/=+$/, '') !== s) throw new Error('Invalid');
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes, c => c.charCodeAt(0)));
}
const fail = (): VpnPreviewResult => ({ok:false});
const pass = (protocol: PreviewProtocol): VpnPreviewResult => ({ok:true, protocol});
export function inspectVpnLink(raw: string): VpnPreviewResult {
  try {
    if(raw.length<=8192&&raw.trimStart().startsWith('{')){
      const p=singleJsonProfile(raw);
      if(p.type==='vless'||p.protocol==='vless')return pass('VLESS');
      if(p.type==='hysteria')return pass('Hysteria');
      if(p.type==='hysteria2'||p.protocol==='hysteria')return pass('Hysteria2');
      return fail();
    }
    if (raw.length > 8192 || !clean(raw) || /%(?![\da-f]{2})/i.test(raw) || /%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(raw)) return fail();
    // Read shape, not semantics. No real network, DNS, access or import.
    if (raw.startsWith('https://')) {
      const match = /^https:\/\/([^/?#]+)(?:[/?][^#]*)?$/.exec(raw);
      const host = match?.[1].split(':');
      if (!host || host.length > 2 || !dnsName(host[0]) || (host.length === 2 && !port(host[1]))) return fail();
      const url = new URL(raw);
      return !url.username && !url.password && !url.hash && url.hostname === host[0].toLowerCase() ? pass('Подписка') : fail();
    }
    if (raw.startsWith('vmess://')) {
      const v: unknown = JSON.parse(base64(raw.slice(8)));
      if (!v || typeof v !== 'object' || Array.isArray(v)) return fail();
      const obj = v as Record<string, unknown>;
      return typeof obj.add === 'string' && dnsName(obj.add) && port(obj.port) &&
        typeof obj.id === 'string' && UUID.test(obj.id) ? pass('VMess') : fail();
    }
    const match = /^(vless|trojan|ss):\/\/([^@/?#]+)@([^:/?#@]+):([0-9]+)(\/?(?:\?[^#]*)?(?:#.*)?)$/.exec(raw);
    if (!match || !dnsName(match[3]) || !port(match[4])) return fail();
    if (match[1] === 'vless') return UUID.test(match[2]) ? pass('VLESS') : fail();
    if (match[1] === 'trojan') return decode(match[2]) && !match[2].includes(':') ? pass('Trojan') : fail();
    if (match[5].includes('?')) return fail(); // Plugins and extensions intentionally unsupported.
    const decoded = decode(match[2]);
    const user = decoded.includes(':') ? decoded : base64(decoded);
    const i = user.indexOf(':');
    return i > 0 && METHODS.has(user.slice(0, i)) && clean(user.slice(i+1)) ? pass('Shadowsocks') : fail();
  } catch {
    return fail();
  }
}
