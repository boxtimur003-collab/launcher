// qa/fixture-source.ts
var import_node_crypto = require("node:crypto");
var import_node_fs = require("node:fs");
var import_node_path = require("node:path");

// src/shared/vpnJsonProfile.ts
var bad = () => {
  throw Error("\u041D\u0435\u043F\u043E\u0434\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0435\u043C\u044B\u0439 JSON-\u043F\u0440\u043E\u0444\u0438\u043B\u044C.");
};
function jsonRecord(v, required, optional = []) {
  if (!v || typeof v !== "object" || Array.isArray(v) || Object.getPrototypeOf(v) !== null) return bad();
  const r = v;
  if (!required.every((k) => Object.hasOwn(r, k)) || Object.keys(r).some((k) => !required.includes(k) && !optional.includes(k))) return bad();
  return r;
}
function singleJsonProfile(raw) {
  if (raw.length === 0 || raw.length > 8192) return bad();
  let i = 0, nodes = 0;
  const skip = () => {
    while (i < raw.length && /[ \t\r\n]/.test(raw[i])) i++;
  };
  const quoted = () => {
    const token = /"(?:[^"\\]|\\.)*"/y;
    token.lastIndex = i;
    const m = token.exec(raw);
    if (!m) return bad();
    i = token.lastIndex;
    return JSON.parse(m[0]);
  };
  const value = (depth) => {
    skip();
    if (depth > 8 || ++nodes > 256) return bad();
    const c = raw[i];
    if (c === '"') return quoted();
    if (c === "{") {
      i++;
      skip();
      const r2 = /* @__PURE__ */ Object.create(null);
      if (raw[i] === "}") {
        i++;
        return r2;
      }
      for (; ; ) {
        skip();
        const k = quoted();
        if (Object.hasOwn(r2, k) || ["__proto__", "constructor", "prototype"].includes(k)) return bad();
        skip();
        if (raw[i++] !== ":") return bad();
        r2[k] = value(depth + 1);
        skip();
        const end = raw[i++];
        if (end === "}") return r2;
        if (end !== ",") return bad();
      }
    }
    if (c === "[") {
      i++;
      skip();
      const a = [];
      if (raw[i] === "]") {
        i++;
        return a;
      }
      for (; ; ) {
        a.push(value(depth + 1));
        skip();
        const end = raw[i++];
        if (end === "]") return a;
        if (end !== ",") return bad();
      }
    }
    const atom = /(?:true|false|null|0|[1-9][0-9]*)/y;
    atom.lastIndex = i;
    const m = atom.exec(raw);
    if (!m) return bad();
    i = atom.lastIndex;
    const result = JSON.parse(m[0]);
    if (typeof result === "number" && !Number.isSafeInteger(result)) return bad();
    return result;
  };
  let r = value(0);
  skip();
  if (i !== raw.length || !r || typeof r !== "object" || Array.isArray(r) || Object.getPrototypeOf(r) !== null) return bad();
  if (Object.hasOwn(r, "outbounds")) {
    const a = jsonRecord(r, ["outbounds"]).outbounds;
    if (!Array.isArray(a) || a.length !== 1) return bad();
    r = a[0];
  }
  if (!r || typeof r !== "object" || Array.isArray(r) || Object.getPrototypeOf(r) !== null) return bad();
  return r;
}
function isUnsupportedXhttpProfile(raw) {
  try {
    if (raw.trimStart().startsWith("{")) {
      const r = singleJsonProfile(raw);
      const t = r.transport, s = r.streamSettings;
      return !!t && typeof t === "object" && Object.hasOwn(t, "type") && t.type === "xhttp" || !!s && typeof s === "object" && Object.hasOwn(s, "network") && ["xhttp", "splithttp"].includes(String(s.network));
    }
    if (!raw.startsWith("vless://")) return false;
    const q = raw.split("#", 1)[0].split("?")[1];
    return !!q && new URLSearchParams(q).getAll("type").some((v) => v === "xhttp" || v === "splithttp");
  } catch {
    return false;
  }
}

// src/main/vpn/xrayXhttpDraft.ts
var XRAY_XHTTP_DRAFT_GATE = Object.freeze({
  backend: "xray",
  version: "26.12.22",
  enabled: false,
  approvedBinarySha256: null,
  trustedAccountLeaseAvailable: false
});
var fail = () => {
  throw Error("\u041D\u0435\u043F\u043E\u0434\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0435\u043C\u044B\u0439 XHTTP \u043F\u0440\u043E\u0444\u0438\u043B\u044C. \u041F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u043E.");
};
var modes = /* @__PURE__ */ new Set(["auto", "packet-up", "stream-up", "stream-one"]);
var uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
var clean = (s) => s.length > 0 && s.length <= 4096 && !/[\s\\\u200b-\u200f\u202a-\u202e\u2060-\u206f]/u.test(s) && !Array.from(s).some((c) => {
  const code = c.charCodeAt(0);
  return code < 32 || code >= 127 && code <= 159;
});
function text(v) {
  return typeof v === "string" && clean(v) ? v : fail();
}
function dns(v) {
  const host = text(v), lower = host.toLowerCase();
  if (host.length > 253 || !(/\.[a-z]{2,63}$/.test(lower) && lower.split(".").every((p) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p))) || /(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|onion|arpa)$/.test(lower)) return fail();
  return host;
}
function port(v) {
  if (typeof v !== "number" && typeof v !== "string") return fail();
  const s = String(v);
  return /^[1-9]\d{0,4}$/.test(s) && Number(s) <= 65535 ? Number(s) : fail();
}
function path(v) {
  const s = text(v);
  return s.length <= 512 && /^\/[A-Za-z0-9._~/-]*$/.test(s) && !s.includes("//") && !s.split("/").some((part) => part === "." || part === "..") ? s : fail();
}
function key(v) {
  if (typeof v !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(v)) return fail();
  const material2 = Buffer.from(v, "base64url");
  return material2.length === 32 && material2.toString("base64url") === v && material2.some((x) => x !== 0) ? v : fail();
}
function shortId(v) {
  return typeof v === "string" && /^(?:[a-f0-9]{2}){1,8}$/i.test(v) ? v : fail();
}
function mode(v) {
  return modes.has(v) ? v : fail();
}
function one(v) {
  return Array.isArray(v) && v.length === 1 ? v[0] : fail();
}
function alpn(v) {
  if (!Array.isArray(v) || v.length < 1 || v.length > 2) return fail();
  const values = [];
  for (const entry of v) {
    if (entry !== "h2" && entry !== "http/1.1" || values.includes(entry)) return fail();
    values.push(entry);
  }
  return Object.freeze(values);
}
function build(p) {
  if (typeof p.id !== "string" || !uuid.test(p.id) || p.encryption !== "none" || p.flow !== void 0 && p.flow !== "") return fail();
  const address = dns(p.address), serverName = dns(p.serverName);
  const xhttpSettings = Object.freeze({
    ...p.host === void 0 ? {} : { host: p.host === "" ? "" : dns(p.host) },
    path: path(p.path),
    mode: mode(p.mode)
  });
  const settings = Object.freeze({ address, port: port(p.port), id: p.id, encryption: "none" });
  let streamSettings;
  if (p.security === "reality") {
    if (p.fingerprint !== "chrome") return fail();
    const realitySettings = Object.freeze({
      serverName,
      fingerprint: "chrome",
      password: key(p.password),
      shortId: shortId(p.shortId),
      ...p.spiderX === void 0 ? {} : { spiderX: path(p.spiderX) }
    });
    streamSettings = Object.freeze({ network: "xhttp", security: "reality", xhttpSettings, realitySettings });
  } else {
    if (p.allowInsecure !== void 0 && p.allowInsecure !== false || p.fingerprint !== void 0 && p.fingerprint !== "chrome") return fail();
    const tlsSettings = Object.freeze({
      serverName,
      allowInsecure: false,
      ...p.fingerprint === void 0 ? {} : { fingerprint: "chrome" },
      ...p.alpn === void 0 ? {} : { alpn: alpn(p.alpn) }
    });
    streamSettings = Object.freeze({ network: "xhttp", security: "tls", xhttpSettings, tlsSettings });
  }
  return Object.freeze({ backend: "xray", status: "offline-only-disabled", outbound: Object.freeze({
    protocol: "vless",
    settings,
    streamSettings
  }) });
}
function fromJson(raw) {
  const p = jsonRecord(singleJsonProfile(raw), ["protocol", "settings", "streamSettings"]);
  if (p.protocol !== "vless") return fail();
  let address, portValue, id2, encryption, flow;
  if (p.settings && typeof p.settings === "object" && Object.hasOwn(p.settings, "vnext")) {
    const settings = jsonRecord(p.settings, ["vnext"]);
    const next = jsonRecord(one(settings.vnext), ["address", "port", "users"]);
    const user = jsonRecord(one(next.users), ["id", "encryption"], ["flow"]);
    ({ address, port: portValue } = next);
    ({ id: id2, encryption, flow } = user);
  } else {
    const settings = jsonRecord(p.settings, ["address", "port", "id", "encryption"], ["flow"]);
    ({ address, port: portValue, id: id2, encryption, flow } = settings);
  }
  if (typeof portValue !== "number") return fail();
  const stream = jsonRecord(p.streamSettings, ["network", "security"], ["xhttpSettings", "splithttpSettings", "realitySettings", "tlsSettings"]);
  if (stream.network !== "xhttp" && stream.network !== "splithttp" || stream.xhttpSettings === void 0 === (stream.splithttpSettings === void 0)) return fail();
  const x = jsonRecord(stream.xhttpSettings ?? stream.splithttpSettings, ["path", "mode"], ["host"]);
  const common = { address, port: portValue, id: id2, encryption, flow, host: x.host, path: x.path, mode: x.mode };
  if (stream.security === "reality" && stream.tlsSettings === void 0) {
    const r = jsonRecord(stream.realitySettings, ["serverName", "fingerprint", "shortId"], ["password", "publicKey", "spiderX"]);
    if (r.password === void 0 === (r.publicKey === void 0)) return fail();
    return build({
      ...common,
      security: "reality",
      serverName: r.serverName,
      fingerprint: r.fingerprint,
      password: r.password ?? r.publicKey,
      shortId: r.shortId,
      spiderX: r.spiderX
    });
  }
  if (stream.security === "tls" && stream.realitySettings === void 0) {
    const t = jsonRecord(stream.tlsSettings, ["serverName"], ["allowInsecure", "fingerprint", "alpn"]);
    return build({
      ...common,
      security: "tls",
      serverName: t.serverName,
      fingerprint: t.fingerprint,
      allowInsecure: t.allowInsecure,
      alpn: t.alpn
    });
  }
  return fail();
}
function fromUri(raw) {
  if (!clean(raw) || /%(?![\da-f]{2})/i.test(raw)) return fail();
  const m = /^vless:\/\/([^@/?#]+)@([^:/?#@]+):([0-9]+)\/?\?([^#]+)(?:#([^#]*))?$/.exec(raw);
  if (!m) return fail();
  if (m[5] !== void 0 && m[5] !== "") {
    const label = decodeURIComponent(m[5]);
    if (label.length > 256 || Array.from(label).some((c) => {
      const n = c.charCodeAt(0);
      return n < 32 || n >= 127 && n <= 159 || n >= 8234 && n <= 8238 || n >= 8294 && n <= 8297;
    })) return fail();
  }
  const allowed = /* @__PURE__ */ new Set(["type", "security", "encryption", "flow", "sni", "fp", "pbk", "sid", "spx", "host", "path", "mode", "alpn"]);
  const q = /* @__PURE__ */ new Map();
  for (const segment of m[4].split("&")) {
    const match = /^([A-Za-z]+)=([^=]*)$/.exec(segment);
    if (!match || !allowed.has(match[1]) || q.has(match[1]) || match[2].includes("+")) return fail();
    const value = decodeURIComponent(match[2]);
    if (value !== "" && !clean(value)) return fail();
    q.set(match[1], value);
  }
  if (q.get("type") !== "xhttp" && q.get("type") !== "splithttp") return fail();
  const common = {
    address: m[2],
    port: m[3],
    id: m[1],
    encryption: q.get("encryption"),
    flow: q.get("flow"),
    serverName: q.get("sni"),
    host: q.get("host"),
    path: q.get("path"),
    mode: q.get("mode")
  };
  if (q.get("security") === "reality" && !q.has("alpn")) {
    return build({
      ...common,
      security: "reality",
      fingerprint: q.get("fp"),
      password: q.get("pbk"),
      shortId: q.get("sid"),
      spiderX: q.get("spx")
    });
  }
  if (q.get("security") === "tls" && !q.has("pbk") && !q.has("sid") && !q.has("spx")) {
    return build({
      ...common,
      security: "tls",
      fingerprint: q.get("fp"),
      alpn: q.has("alpn") ? q.get("alpn").split(",") : void 0
    });
  }
  return fail();
}
function generateXrayXhttpOutboundDraft(raw) {
  try {
    if (typeof raw !== "string" || raw.length === 0 || raw.length > 8192 || !isUnsupportedXhttpProfile(raw)) return fail();
    return raw.trimStart().startsWith("{") ? fromJson(raw) : fromUri(raw);
  } catch {
    return fail();
  }
}

// qa/fixture-source.ts
var dir = process.argv[2];
if (process.argv.length !== 3 || !dir) throw Error("owned fixture directory required");
var { publicKey } = (0, import_node_crypto.generateKeyPairSync)("x25519");
var material = publicKey.export({ format: "jwk" }).x;
if (typeof material !== "string") throw Error("fixture key generation failed");
var id = (0, import_node_crypto.randomUUID)();
var shortId2 = (0, import_node_crypto.randomBytes)(8).toString("hex");
var modes2 = ["auto", "packet-up", "stream-up", "stream-one"];
for (const mode2 of modes2) {
  const supplied = JSON.stringify({
    protocol: "vless",
    settings: { address: "endpoint.example.com", port: 443, id, encryption: "none" },
    streamSettings: { network: "xhttp", security: "reality", xhttpSettings: { host: "host.example.org", path: "/fixture/", mode: mode2 }, realitySettings: { serverName: "identity.example.net", fingerprint: "chrome", password: material, shortId: shortId2 } }
  });
  const result = generateXrayXhttpOutboundDraft(supplied);
  if (result.status !== "offline-only-disabled") throw Error("draft unexpectedly active");
  const fixture = { log: { loglevel: "none" }, inbounds: [], outbounds: [result.outbound] };
  (0, import_node_fs.writeFileSync)((0, import_node_path.join)(dir, mode2 + ".json"), JSON.stringify(fixture), { flag: "wx", mode: 384 });
  if (mode2 === "auto") {
    const bad2 = { ...fixture, outbounds: [{ ...result.outbound, streamSettings: { ...result.outbound.streamSettings, xhttpSettings: { ...result.outbound.streamSettings.xhttpSettings, mode: "not-a-mode" } } }] };
    (0, import_node_fs.writeFileSync)((0, import_node_path.join)(dir, "negative.json"), JSON.stringify(bad2), { flag: "wx", mode: 384 });
  }
}
for (const mode2 of modes2) {
  const supplied = JSON.stringify({
    protocol: "vless",
    settings: { address: "endpoint.example.com", port: 443, id, encryption: "none" },
    streamSettings: {
      network: "xhttp",
      security: "tls",
      xhttpSettings: { host: "host.example.org", path: "/fixture/", mode: mode2 },
      tlsSettings: { serverName: "identity.example.net", allowInsecure: false, fingerprint: "chrome", alpn: ["h2", "http/1.1"] }
    }
  });
  const result = generateXrayXhttpOutboundDraft(supplied);
  if (result.status !== "offline-only-disabled" || result.outbound.streamSettings.security !== "tls") throw Error("wrong disabled draft");
  const fixture = { log: { loglevel: "none" }, inbounds: [], outbounds: [result.outbound] };
  (0, import_node_fs.writeFileSync)((0, import_node_path.join)(dir, "tls-" + mode2 + ".json"), JSON.stringify(fixture), { flag: "wx", mode: 384 });
  if (mode2 === "auto") {
    const bad2 = { ...fixture, outbounds: [{ ...result.outbound, streamSettings: { ...result.outbound.streamSettings, tlsSettings: { ...result.outbound.streamSettings.tlsSettings, allowInsecure: true } } }] };
    (0, import_node_fs.writeFileSync)((0, import_node_path.join)(dir, "tls-negative.json"), JSON.stringify(bad2), { flag: "wx", mode: 384 });
  }
}
