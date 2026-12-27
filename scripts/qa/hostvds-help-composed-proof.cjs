var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// functions/help-firebase-public-self-draft.cjs
var require_help_firebase_public_self_draft = __commonJS({
  "functions/help-firebase-public-self-draft.cjs"(exports2, module2) {
    "use strict";
    var { X509Certificate, verify: verifySignature, constants, createHash: createHash2 } = require("node:crypto");
    var FIREBASE_PUBLIC_SELF_READY2 = false;
    var PROJECT2 = "launcher-timor";
    var DEMO_PROJECT = "demo-own-guidance-dual-self";
    var CERT_URL2 = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
    var LOOKUP_URL2 = "https://identitytoolkit.googleapis.com/v1/accounts:lookup";
    var deny = () => Error("Firebase self proof unavailable");
    var MAX_TOKEN = 8192;
    var MAX_CERT_BODY = 65536;
    var MAX_LOOKUP_BODY = 32768;
    var MAX_CACHE_MS = 36e5;
    var MIN_REFRESH_MS = 1e4;
    var uid = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v) && v !== "timor-worker-v1" && !/^__.*__$/.test(v);
    var kid = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);
    var n = (v) => Number.isSafeInteger(v) && v > 0 && v <= Math.floor(Number.MAX_SAFE_INTEGER / 1e3);
    var own = (x, k) => x && Object.hasOwn(x, k) ? x[k] : void 0;
    var exact2 = (x, k) => !!x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).sort().join(",") === k.slice().sort().join(",");
    var obj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
    var subjectOK = (v) => typeof v === "string" && v.length > 0 && v.length <= 512 && !/[\x00-\x1f\x7f]/.test(v);
    var hash = (v) => createHash2("sha256").update(v, "utf8").digest("hex");
    function strictJSON(text) {
      if (typeof text !== "string") throw deny();
      let i = 0;
      const ws = () => {
        while (/[ \t\r\n]/.test(text[i] ?? "")) i++;
      };
      const string = () => {
        const m = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
        m.lastIndex = i;
        const r = m.exec(text);
        if (!r) throw deny();
        i = m.lastIndex;
        return JSON.parse(r[0]);
      };
      function val(depth) {
        if (depth > 24) throw deny();
        ws();
        const c = text[i];
        if (c === '"') return string();
        if (c === "{") {
          i++;
          const o = /* @__PURE__ */ Object.create(null);
          ws();
          if (text[i] === "}") {
            i++;
            return o;
          }
          for (; ; ) {
            ws();
            const k = string();
            if (Object.hasOwn(o, k)) throw deny();
            ws();
            if (text[i++] !== ":") throw deny();
            o[k] = val(depth + 1);
            ws();
            const end = text[i++];
            if (end === "}") return o;
            if (end !== ",") throw deny();
          }
        }
        if (c === "[") {
          i++;
          const a = [];
          ws();
          if (text[i] === "]") {
            i++;
            return a;
          }
          for (; ; ) {
            a.push(val(depth + 1));
            ws();
            const end = text[i++];
            if (end === "]") return a;
            if (end !== ",") throw deny();
          }
        }
        const m = /(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/y;
        m.lastIndex = i;
        const r = m.exec(text);
        if (!r) throw deny();
        i = m.lastIndex;
        const v = JSON.parse(r[0]);
        if (typeof v === "number" && !Number.isFinite(v)) throw deny();
        return v;
      }
      const result = val(0);
      ws();
      if (i !== text.length) throw deny();
      return result;
    }
    var utf8 = (b) => new TextDecoder("utf-8", { fatal: true }).decode(b);
    function base64url(s) {
      if (typeof s !== "string" || !s.length || !/^[A-Za-z0-9_-]+$/.test(s)) throw deny();
      const b = Buffer.from(s, "base64url");
      if (b.toString("base64url") !== s) throw deny();
      return b;
    }
    function abortable(p, signal) {
      if (signal.aborted) return Promise.reject(deny());
      return new Promise((resolve, reject) => {
        const abort = () => reject(deny());
        signal.addEventListener("abort", abort, { once: true });
        Promise.resolve(p).then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
      });
    }
    async function responseJSON(response2, url, limit, signal) {
      if (!response2 || response2.status !== 200 || response2.redirected || response2.url !== url || !/^application\/json(?:;|$)/i.test(response2.headers.get("content-type") ?? "")) throw deny();
      const length = response2.headers.get("content-length");
      if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) throw deny();
      const reader = response2.body?.getReader();
      if (!reader) throw deny();
      let count = 0;
      const chunks = [];
      try {
        for (; ; ) {
          const { done, value } = await abortable(reader.read(), signal);
          if (done) break;
          count += value.length;
          if (count > limit) throw deny();
          chunks.push(value);
        }
      } finally {
        void reader.cancel().catch(() => {
        });
        try {
          reader.releaseLock();
        } catch {
        }
      }
      return strictJSON(utf8(Buffer.concat(chunks)));
    }
    function expiry(headers, now) {
      const header = headers.get("cache-control") ?? "", parts = header.split(",").map((x) => x.trim().toLowerCase()), ages = parts.filter((x) => x.startsWith("max-age="));
      if (ages.length !== 1 || !/^max-age=\d{1,9}$/.test(ages[0]) || parts.includes("no-store") || parts.includes("no-cache")) throw deny();
      const age = headers.get("age") ?? "0";
      if (!/^\d{1,9}$/.test(age)) throw deny();
      const remain = Number(ages[0].slice(8)) - Number(age);
      if (remain <= 0) throw deny();
      return now + Math.min(remain * 1e3, MAX_CACHE_MS);
    }
    function certificate(pem, now) {
      if (typeof pem !== "string" || pem.length > 8192 || !/^-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----\r?\n?$/.test(pem)) throw deny();
      const c = new X509Certificate(pem), from = Date.parse(c.validFrom), to = Date.parse(c.validTo), key = c.publicKey, bits = key.asymmetricKeyDetails?.modulusLength;
      if (!Number.isFinite(from) || !Number.isFinite(to) || from > now || to <= now || key.asymmetricKeyType !== "rsa" || !Number.isSafeInteger(bits) || bits < 2048 || bits > 4096) throw deny();
      return { key, from, to, bits };
    }
    function createCore({ project, fetchImpl, apiKey, clock, readSelfMarkers, readSelfFriendship, ownerPin }) {
      if (![PROJECT2, DEMO_PROJECT].includes(project) || typeof fetchImpl !== "function" || typeof clock !== "function" || typeof readSelfMarkers !== "function" || typeof readSelfFriendship !== "function" || !uid(ownerPin?.uid) || typeof ownerPin.googleSubjectSha256 !== "string" || !/^[a-f0-9]{64}$/.test(ownerPin.googleSubjectSha256) || typeof apiKey !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(apiKey)) throw deny();
      const pinned = Object.freeze({ ...ownerPin }), lookup = LOOKUP_URL2 + "?key=" + encodeURIComponent(apiKey);
      let cache = null, inflight = null, lastAttempt = -Infinity, highWater = 0;
      function now() {
        const t = clock();
        if (!n(t) || t < highWater) throw deny();
        highWater = t;
        return t;
      }
      async function refresh() {
        if (inflight) return inflight;
        const started = now();
        if (started - lastAttempt < MIN_REFRESH_MS) throw deny();
        lastAttempt = started;
        const job = (async () => {
          try {
            const signal = AbortSignal.timeout(3e3), response2 = await abortable(fetchImpl(CERT_URL2, { method: "GET", redirect: "error", credentials: "omit", cache: "no-store", headers: { Accept: "application/json" }, signal }), signal);
            const body = await responseJSON(response2, CERT_URL2, MAX_CERT_BODY, signal), at = now(), until = expiry(response2.headers, started);
            if (!obj(body) || !Object.keys(body).length || Object.keys(body).length > 16 || until <= at) throw deny();
            const keys = /* @__PURE__ */ new Map();
            for (const [id3, pem] of Object.entries(body)) {
              if (!kid(id3)) throw deny();
              keys.set(id3, certificate(pem, at));
            }
            cache = { until, keys };
            return cache;
          } catch {
            cache = null;
            throw deny();
          }
        })();
        inflight = job;
        try {
          return await job;
        } finally {
          if (inflight === job) inflight = null;
        }
      }
      async function keyFor(id3, signal) {
        let at = now(), c = cache;
        if (inflight) c = await abortable(inflight, signal);
        else if (!c || c.until <= at || !c.keys.has(id3)) c = await abortable(refresh(), signal);
        at = now();
        const k = c?.keys.get(id3);
        if (!k || c.until <= at || k.from > at || k.to <= at) throw deny();
        return k;
      }
      function claimShape(t, at) {
        const sub = own(t, "sub"), auth = own(t, "auth_time"), iat = own(t, "iat"), exp = own(t, "exp"), fb = own(t, "firebase"), provider = own(fb, "sign_in_provider");
        const email = own(t, "email");
        if (!obj(t) || !uid(sub) || own(t, "aud") !== project || own(t, "iss") !== "https://securetoken.google.com/" + project || own(t, "uid") !== void 0 && t.uid !== sub || own(t, "user_id") !== void 0 && t.user_id !== sub || own(t, "email_verified") !== true || typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email) || own(t, "timorWorker") !== void 0 && t.timorWorker !== false || !obj(fb) || own(fb, "tenant") !== void 0 || !["google.com", "password"].includes(provider) || !n(auth) || !n(iat) || !n(exp) || own(t, "nbf") !== void 0 && (!n(t.nbf) || t.nbf * 1e3 > at) || auth > iat || iat * 1e3 > at || at - auth * 1e3 >= 9e5 || exp <= iat || exp - iat > 3600 || exp * 1e3 <= at) throw deny();
        const google = own(own(fb, "identities"), "google.com");
        if (provider === "google.com" && (!Array.isArray(google) || google.length !== 1 || !subjectOK(google[0]))) throw deny();
        return { uid: sub, email, authTime: auth, iat, exp, provider, google: provider === "google.com" ? google[0] : null };
      }
      async function signed(token, signal) {
        if (typeof token !== "string" || token.length > MAX_TOKEN || signal.aborted) throw deny();
        const parts = token.split(".");
        if (parts.length !== 3) throw deny();
        const h = strictJSON(utf8(base64url(parts[0]))), t = strictJSON(utf8(base64url(parts[1]))), signature = base64url(parts[2]);
        if (!(exact2(h, ["alg", "kid"]) || exact2(h, ["alg", "kid", "typ"]) && h.typ === "JWT") || h.alg !== "RS256" || !kid(h.kid)) throw deny();
        claimShape(t, now());
        const k = await keyFor(h.kid, signal);
        if (signature.length !== k.bits / 8 || !verifySignature("RSA-SHA256", Buffer.from(parts[0] + "." + parts[1]), { key: k.key, padding: constants.RSA_PKCS1_PADDING }, signature) || signal.aborted) throw deny();
        return claimShape(t, now());
      }
      return async function verifySelf(token, scope, externalSignal) {
        try {
          if (!exact2(scope, ["request", "generation", "hostUid", "hostDevice", "helperUid", "helperDevice", "target"]) || !["request", "generation", "hostUid", "hostDevice", "helperUid", "helperDevice"].every((k) => uid(scope[k])) || scope.target !== "launcher-window" || scope.hostUid === scope.helperUid || scope.helperUid !== pinned.uid) throw deny();
          const signal = AbortSignal.any([externalSignal ?? new AbortController().signal, AbortSignal.timeout(3e3)]), t = await signed(token, signal);
          if (![scope.hostUid, scope.helperUid].includes(t.uid)) throw deny();
          const role = t.uid === pinned.uid ? "helper" : "host";
          if (role === "helper" && (t.provider !== "google.com" || hash(t.google) !== pinned.googleSubjectSha256)) throw deny();
          const response2 = await abortable(fetchImpl(lookup, { method: "POST", redirect: "error", credentials: "omit", cache: "no-store", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ idToken: token }), signal }), signal);
          const body = await responseJSON(response2, lookup, MAX_LOOKUP_BODY, signal), u = Array.isArray(body?.users) && body.users.length === 1 ? body.users[0] : null;
          if (!obj(u) || u.localId !== t.uid || u.email !== t.email || u.emailVerified !== true || u.disabled !== false || typeof u.validSince !== "string" || !/^\d{1,13}$/.test(u.validSince) || !n(Number(u.validSince)) || t.authTime < Number(u.validSince) || !Array.isArray(u.providerUserInfo) || typeof u.customAttributes !== "string" || u.customAttributes.length > 2048) throw deny();
          const claims = strictJSON(u.customAttributes);
          if (!obj(claims) || own(claims, "timorWorker") !== void 0 && claims.timorWorker !== false) throw deny();
          const providers = u.providerUserInfo.filter((x) => obj(x) && x.providerId === t.provider);
          if (providers.length !== 1 || t.provider === "google.com" && providers[0].rawId !== t.google) throw deny();
          const markers = await abortable(readSelfMarkers({ uid: t.uid, token, signal }), signal);
          if (!exact2(markers, ["firestore", "rtdb"]) || markers.firestore !== false || markers.rtdb !== false) throw deny();
          const friendship = await abortable(readSelfFriendship({ uid: t.uid, scope, token, signal }), signal);
          if (!exact2(friendship, ["accepted", "gateOpen"]) || friendship.accepted !== true || friendship.gateOpen !== true || signal.aborted || t.exp * 1e3 <= now() || now() - t.authTime * 1e3 >= 9e5) throw deny();
          return Object.freeze({ uid: t.uid, role, authTime: t.authTime, exp: t.exp, verified: true });
        } catch {
          throw deny();
        }
      };
    }
    function createFixtureFirebasePublicSelf2({ project, fetchImpl, clock = () => Date.now(), readSelfMarkers, readSelfFriendship, ownerPin }) {
      if (![DEMO_PROJECT, PROJECT2].includes(project) || typeof fetchImpl !== "function" || fetchImpl === globalThis.fetch) throw deny();
      return createCore({ project, fetchImpl, clock, readSelfMarkers, readSelfFriendship, ownerPin, apiKey: "fixture-public-api-key" });
    }
    function createProductionFirebasePublicSelf() {
      throw deny();
    }
    module2.exports = { FIREBASE_PUBLIC_SELF_READY: FIREBASE_PUBLIC_SELF_READY2, PROJECT: PROJECT2, CERT_URL: CERT_URL2, LOOKUP_URL: LOOKUP_URL2, createFixtureFirebasePublicSelf: createFixtureFirebasePublicSelf2, createProductionFirebasePublicSelf };
  }
});

// functions/help-broker.cjs
var require_help_broker = __commonJS({
  "functions/help-broker.cjs"(exports2, module2) {
    "use strict";
    var { randomBytes, createPublicKey, verify } = require("node:crypto");
    var DOMAIN2 = "timor-help-broker/v1";
    var TARGET = "launcher-window";
    var DEVICE_TTL = 30 * 60 * 1e3;
    var BEAT = 5e3;
    var REQUEST = 3e4;
    var SESSION = 10 * 60 * 1e3;
    var CHALLENGE = 3e4;
    var RETAIN = 60 * 60 * 1e3;
    var SURFACE_TTL = 1800;
    var id3 = (s) => typeof s === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(s);
    var nonce = () => randomBytes(16).toString("hex");
    var plain = (x) => !!x && typeof x === "object" && !Array.isArray(x) && [Object.prototype, null].includes(Object.getPrototypeOf(x));
    var exact2 = (x, keys) => plain(x) && Object.keys(x).sort().join(",") === keys.slice().sort().join(",");
    var b642 = (x, n) => typeof x === "string" && x.length < 200 && /^[A-Za-z0-9_-]+$/.test(x) && Buffer.from(x, "base64url").length === n && Buffer.from(x, "base64url").toString("base64url") === x;
    function publicJwk(x) {
      return exact2(x, ["kty", "crv", "x", "y"]) && x.kty === "EC" && x.crv === "P-256" && b642(x.x, 32) && b642(x.y, 32) ? { kty: "EC", crv: "P-256", x: x.x, y: x.y } : null;
    }
    function canonical3(x) {
      if (x === null || typeof x === "boolean" || typeof x === "string" || Number.isSafeInteger(x)) return JSON.stringify(x);
      if (Array.isArray(x)) return "[" + x.map(canonical3).join(",") + "]";
      if (!plain(x)) throw Error("invalid canonical data");
      return "{" + Object.keys(x).sort().map((k) => JSON.stringify(k) + ":" + canonical3(x[k])).join(",") + "}";
    }
    function signedBytes(x) {
      return Buffer.from(canonical3(x), "utf8");
    }
    function verifyProof(jwk, body, sig) {
      try {
        return !!publicJwk(jwk) && b642(sig, 64) && verify("sha256", signedBytes(body), { key: createPublicKey({ key: jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"));
      } catch {
        return false;
      }
    }
    var registration = (uid, challenge, challengeNonce, key) => [DOMAIN2, "register", uid, challenge, challengeNonce, key];
    var command = (uid, device, generation, seq, at, op, payload) => [DOMAIN2, "command", uid, device, generation, seq, at, op, payload];
    var fail = (code = "permission-denied") => {
      const e = Error("Help request rejected");
      e.code = code;
      throw e;
    };
    var fresh = (t, now, ttl = BEAT) => Number.isSafeInteger(t) && t <= now && now - t < ttl;
    var deviceAlive = (d, now) => d && !d.revoked && Number.isSafeInteger(d.expiresAt) && d.expiresAt > now && fresh(d.lastBeat, now);
    var sessionAlive = (s, now) => s && ["requested", "helper-accepted", "active", "paused"].includes(s.phase) && Number.isSafeInteger(s.expiresAt) && s.expiresAt > now && (!["active", "paused"].includes(s.phase) || fresh(s.hostHeartbeat, now) && fresh(s.helperHeartbeat, now));
    var scopeOf = (s) => ({ request: s.request, generation: s.generation, hostUid: s.hostUid, hostDevice: s.hostDevice, helperUid: s.helperUid, helperDevice: s.helperDevice, target: TARGET });
    var snapshot = (s) => ({ scope: scopeOf(s), phase: s.phase, expiresAt: s.expiresAt, hostHeartbeat: s.hostHeartbeat, helperHeartbeat: s.helperHeartbeat, ...s.reason ? { reason: s.reason } : {} });
    var OPS = /* @__PURE__ */ new Set(["touch", "availability", "request", "current", "read", "accept", "consent", "heartbeat", "pause", "resume", "stop", "action", "deviceClose"]);
    var TILES = /* @__PURE__ */ new Set(["launcher", "minecraft", "java", "connection"]);
    var surfaceValid = (x) => exact2(x, ["selected", "marker"]) && [x.selected, x.marker].every((t) => t === null || TILES.has(t));
    var scopePayload2 = (p) => exact2(p, ["request", "generation"]) && id3(p.request) && id3(p.generation);
    var actionValid = (p) => exact2(p, ["request", "generation", "tile", "operation"]) && id3(p.request) && id3(p.generation) && TILES.has(p.tile) && ["highlight", "choose"].includes(p.operation);
    var payloadValid = (op, p) => ["touch", "availability", "current", "deviceClose"].includes(op) ? exact2(p, []) : op === "request" ? exact2(p, ["ownerUid"]) && id3(p.ownerUid) : op === "action" ? actionValid(p) : op === "heartbeat" ? scopePayload2(p) || exact2(p, ["request", "generation", "surface"]) && id3(p.request) && id3(p.generation) && surfaceValid(p.surface) : scopePayload2(p);
    function createHelpBroker({ auth, firestore, serverTimestamp, pinnedOwnerUid, enabled = false, clock = () => Date.now(), peerGuard = null, requireTrustedPeer = false }) {
      if (!id3(pinnedOwnerUid) || !auth || !firestore || typeof serverTimestamp !== "function" || requireTrustedPeer && typeof peerGuard !== "function") throw Error("trusted broker configuration required");
      const peerCurrent = async (device, uid) => {
        if (!device || device.uid !== uid || !Number.isSafeInteger(device.authTime) || device.authTime <= 0) return false;
        if (!peerGuard) return !requireTrustedPeer;
        try {
          return await peerGuard({ uid, authTime: device.authTime }) === true;
        } catch {
          return false;
        }
      };
      const doc = (c, k) => firestore.doc(`${c}/${k}`), devices = (k) => doc("helpBrokerDevices", k), sessions = (k) => doc("helpBrokerSessions", k), rates = (k) => doc("helpBrokerRate", k), challenges = (k) => doc("helpBrokerChallenges", k), ownerLease = doc("helpBrokerOwner", "current");
      const get = async (tx, ref) => {
        const s = await tx.get(ref);
        return s.exists ? s.data() : null;
      };
      async function principal(req) {
        if (!enabled) fail("failed-precondition");
        const bearer = req?.rawRequest?.headers?.authorization;
        if (typeof bearer !== "string" || bearer.length > 8192 || !bearer.startsWith("Bearer ")) fail("unauthenticated");
        const token = await auth.verifyIdToken(bearer.slice(7), true).catch(() => null);
        if (!token || !id3(token.uid) || req.auth?.uid !== token.uid || token.email_verified !== true || !Number.isSafeInteger(token.auth_time) || token.auth_time <= 0 || token.auth_time * 1e3 > clock() || !Number.isSafeInteger(token.exp) || token.exp * 1e3 <= clock()) fail("unauthenticated");
        return { uid: token.uid, authTime: token.auth_time };
      }
      async function gate(tx, uid) {
        const deleted = await get(tx, doc("deletedAccounts", uid)), pin = await get(tx, doc("gate", "main"));
        if (deleted) fail();
        if (pin?.on === true && uid !== pinnedOwnerUid) {
          const ok = await get(tx, doc("gateOk", uid));
          if (!ok || ok.pin !== pin.pin) fail();
        }
      }
      async function friendship(tx, a, b) {
        const key = [a, b].sort().join("_"), f = await get(tx, doc("friendships", key));
        if (!f || f.status !== "accepted" || !Array.isArray(f.users) || f.users.length !== 2 || f.users[0] !== [a, b].sort()[0] || f.users[1] !== [a, b].sort()[1]) fail();
        return key;
      }
      async function issue(req, p) {
        const key = publicJwk(req.data.publicKey);
        if (!exact2(req.data, ["action", "publicKey"]) || !key) fail("invalid-argument");
        const challenge = nonce(), value = nonce();
        let expiresAt = 0;
        await firestore.runTransaction(async (tx) => {
          const now = clock();
          expiresAt = now + CHALLENGE;
          await gate(tx, p.uid);
          const rate = await get(tx, rates(p.uid));
          if (rate && fresh(rate.registrationAt, now, 1e4)) fail("resource-exhausted");
          tx.set(rates(p.uid), { registrationAt: now, purgeAfter: Math.max(rate?.purgeAfter ?? 0, now + RETAIN) }, { merge: true });
          tx.create(challenges(challenge), { uid: p.uid, authTime: p.authTime, key, value, expiresAt, purgeAfter: expiresAt + 5 * 60 * 1e3 });
        });
        return { challenge, nonce: value, expiresAt };
      }
      async function register(req, p) {
        const x = req.data;
        if (!exact2(x, ["action", "challenge", "signature"]) || !id3(x.challenge) || !b642(x.signature, 64)) fail("invalid-argument");
        const device = nonce(), generation = nonce();
        let expiresAt = 0;
        await firestore.runTransaction(async (tx) => {
          const now = clock();
          expiresAt = now + DEVICE_TTL;
          await gate(tx, p.uid);
          const c = await get(tx, challenges(x.challenge));
          if (!c || c.uid !== p.uid || c.authTime !== p.authTime || c.expiresAt <= now || !verifyProof(c.key, registration(p.uid, x.challenge, c.value, c.key), x.signature)) fail();
          tx.delete(challenges(x.challenge));
          tx.create(devices(device), { uid: p.uid, authTime: p.authTime, key: c.key, generation, seq: 0, lastBeat: now, expiresAt, purgeAfter: expiresAt + RETAIN, revoked: false, activeRequest: null });
        });
        return { device, generation, expiresAt, ownerUid: pinnedOwnerUid };
      }
      async function signed(req, p) {
        const x = req.data;
        if (!exact2(x, ["action", "op", "device", "generation", "seq", "at", "payload", "signature"]) || !OPS.has(x.op) || !id3(x.device) || !id3(x.generation) || !Number.isSafeInteger(x.seq) || x.seq < 1 || !Number.isSafeInteger(x.at) || !payloadValid(x.op, x.payload) || !b642(x.signature, 64)) fail("invalid-argument");
        const started = clock();
        if (Math.abs(started - x.at) > 1e4 || canonical3(x.payload).length > 1024) fail("invalid-argument");
        return firestore.runTransaction(async (tx) => {
          const now = clock();
          if (now < started || Math.abs(now - x.at) > 1e4) fail("invalid-argument");
          const dr = devices(x.device);
          await gate(tx, p.uid);
          const d = await get(tx, dr);
          if (!d || d.revoked || d.uid !== p.uid || d.authTime !== p.authTime || d.generation !== x.generation || d.expiresAt <= now || x.seq !== d.seq + 1 || !verifyProof(d.key, command(p.uid, x.device, x.generation, x.seq, x.at, x.op, x.payload), x.signature)) fail();
          if (fresh(d.lastCommandAt, now, 20)) fail("resource-exhausted");
          const patch = { seq: x.seq, lastBeat: now, lastCommandAt: now };
          const reply = (out = {}) => {
            if (p.uid === pinnedOwnerUid && ["current", "heartbeat"].includes(x.op)) tx.set(ownerLease, { uid: p.uid, device: x.device, generation: d.generation, expiresAt: now + BEAT, purgeAfter: now + BEAT + 10 * 60 * 1e3 });
            tx.update(dr, patch);
            return out;
          };
          if (x.op === "touch" || x.op === "availability" || x.op === "deviceClose") {
            if (!exact2(x.payload, [])) fail("invalid-argument");
            if (x.op === "availability") {
              if (p.uid !== pinnedOwnerUid) fail();
              tx.set(ownerLease, { uid: p.uid, device: x.device, generation: d.generation, expiresAt: now + BEAT, purgeAfter: now + BEAT + 10 * 60 * 1e3 });
            }
            if (x.op === "deviceClose") {
              patch.revoked = true;
              patch.activeRequest = null;
              patch.expiresAt = now;
              patch.purgeAfter = now + RETAIN;
              if (d.activeRequest) {
                const s2 = await get(tx, sessions(d.activeRequest));
                if (s2 && [s2.hostDevice, s2.helperDevice].includes(x.device)) tx.update(sessions(d.activeRequest), { phase: "ended", reason: "device closed", expiresAt: now, purgeAfter: now + RETAIN, pendingAction: null, surface: null });
              }
            }
            return reply({ ok: true });
          }
          if (x.op === "request") {
            if (!exact2(x.payload, ["ownerUid"]) || x.payload.ownerUid !== pinnedOwnerUid || p.uid === pinnedOwnerUid) fail();
            const lease = await get(tx, ownerLease);
            if (!lease || lease.uid !== pinnedOwnerUid || lease.expiresAt <= now) fail("unavailable");
            const owner = await get(tx, devices(lease.device));
            if (!deviceAlive(owner, now) || owner.uid !== pinnedOwnerUid || owner.generation !== lease.generation || !await peerCurrent(owner, pinnedOwnerUid)) fail("unavailable");
            await gate(tx, pinnedOwnerUid);
            const chat = await friendship(tx, p.uid, pinnedOwnerUid), rate = await get(tx, rates(p.uid));
            const prior = d.activeRequest ? await get(tx, sessions(d.activeRequest)) : null, other = owner.activeRequest ? await get(tx, sessions(owner.activeRequest)) : null;
            if (sessionAlive(prior, now) || sessionAlive(other, now) || rate && fresh(rate.requestAt, now, 3e4)) fail("resource-exhausted");
            const request2 = nonce(), generation = nonce(), s2 = { request: request2, generation, hostUid: p.uid, hostDevice: x.device, hostDeviceGeneration: d.generation, helperUid: pinnedOwnerUid, helperDevice: lease.device, helperDeviceGeneration: owner.generation, target: TARGET, phase: "requested", createdAt: now, expiresAt: now + REQUEST, purgeAfter: now + REQUEST + RETAIN, hostHeartbeat: now, helperHeartbeat: now, actionSeq: 0, pendingAction: null, surface: null, surfaceSeq: 0 };
            tx.create(sessions(request2), s2);
            patch.activeRequest = request2;
            tx.update(devices(lease.device), { activeRequest: request2 });
            tx.set(rates(p.uid), { requestAt: now, purgeAfter: Math.max(rate?.purgeAfter ?? 0, now + RETAIN) }, { merge: true });
            tx.create(firestore.doc(`chats/${chat}/messages/help-${request2}`), { from: p.uid, text: "\u0417\u0430\u043F\u0440\u0430\u0448\u0438\u0432\u0430\u0435\u0442 \u0443 \u0432\u0430\u0441 \u043F\u043E\u043C\u043E\u0449\u044C \u0432 \u043E\u043A\u043D\u0435 \u043B\u0430\u0443\u043D\u0447\u0435\u0440\u0430. \u041E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u0440\u0430\u0437\u0434\u0435\u043B \u043F\u043E\u043C\u043E\u0449\u0438; \u0434\u043E\u0441\u0442\u0443\u043F \u043F\u043E\u043A\u0430 \u043D\u0435 \u043F\u0440\u0435\u0434\u043E\u0441\u0442\u0430\u0432\u043B\u0435\u043D.", at: serverTimestamp() });
            return reply(snapshot(s2));
          }
          if (x.op === "current" && !exact2(x.payload, [])) fail("invalid-argument");
          if (x.op !== "current" && !payloadValid(x.op, x.payload)) fail("invalid-argument");
          const request = x.op === "current" ? d.activeRequest : x.payload.request;
          if (!request) {
            if (x.op === "current") return reply({ none: true });
            fail();
          }
          const sr = sessions(request), s = await get(tx, sr);
          if (!s || x.op !== "current" && s.generation !== x.payload.generation || s.target !== TARGET || s.helperUid !== pinnedOwnerUid || d.activeRequest !== s.request) fail();
          const host = p.uid === s.hostUid && x.device === s.hostDevice && d.generation === s.hostDeviceGeneration, helper = p.uid === s.helperUid && x.device === s.helperDevice && d.generation === s.helperDeviceGeneration;
          if (!host && !helper) fail();
          const otherDevice = await get(tx, devices(host ? s.helperDevice : s.hostDevice));
          const otherUid = host ? s.helperUid : s.hostUid, otherGeneration = host ? s.helperDeviceGeneration : s.hostDeviceGeneration;
          if (x.op === "stop") {
            tx.update(sr, { phase: "ended", reason: "stopped", expiresAt: now, purgeAfter: now + RETAIN, pendingAction: null, surface: null });
            patch.activeRequest = null;
            return reply({ ok: true });
          }
          let peerAllowed = false;
          try {
            await gate(tx, otherUid);
            await friendship(tx, s.hostUid, s.helperUid);
            peerAllowed = await peerCurrent(otherDevice, otherUid);
          } catch {
          }
          if (!peerAllowed || !sessionAlive(s, now) || !deviceAlive(otherDevice, now) || otherDevice.uid !== otherUid || otherDevice.generation !== otherGeneration || otherDevice.activeRequest !== s.request) {
            tx.update(sr, { phase: "ended", reason: "expired", expiresAt: now, purgeAfter: now + RETAIN, pendingAction: null, surface: null });
            patch.activeRequest = null;
            return reply({ ended: true });
          }
          let next = { ...s };
          switch (x.op) {
            case "current":
            case "read":
              break;
            case "accept":
              if (!helper || s.phase !== "requested") fail();
              next.phase = "helper-accepted";
              next.expiresAt = now + REQUEST;
              next.helperHeartbeat = now;
              break;
            case "consent":
              if (!host || s.phase !== "helper-accepted") fail();
              next.phase = "active";
              next.expiresAt = now + SESSION;
              next.hostHeartbeat = now;
              next.helperHeartbeat = otherDevice.lastBeat;
              break;
            case "heartbeat":
              if (!["requested", "helper-accepted", "active", "paused"].includes(s.phase)) fail();
              next[host ? "hostHeartbeat" : "helperHeartbeat"] = now;
              if (Object.hasOwn(x.payload, "surface")) {
                if (!host || s.phase !== "active" || !surfaceValid(x.payload.surface)) fail();
                next.surfaceSeq = (Number.isSafeInteger(s.surfaceSeq) ? s.surfaceSeq : 0) + 1;
                next.surface = { sequence: next.surfaceSeq, selected: x.payload.surface.selected, marker: x.payload.surface.marker, at: now, expiresAt: now + SURFACE_TTL };
              }
              break;
            case "pause":
              if (!host || s.phase !== "active") fail();
              next.phase = "paused";
              next.pendingAction = null;
              next.surface = null;
              next.hostHeartbeat = now;
              break;
            case "resume":
              if (!host || s.phase !== "paused") fail();
              next.phase = "active";
              next.pendingAction = null;
              next.surface = null;
              next.hostHeartbeat = now;
              break;
            case "action":
              if (!helper || s.phase !== "active" || fresh(s.lastActionAt, now, 250)) fail();
              next.lastActionAt = now;
              next.actionSeq = s.actionSeq + 1;
              next.pendingAction = { sequence: next.actionSeq, tile: x.payload.tile, operation: x.payload.operation, at: now, expiresAt: now + 1e3 };
              break;
            default:
              fail();
          }
          const a = next.pendingAction;
          const action = host && next.phase === "active" && exact2(a, ["sequence", "tile", "operation", "at", "expiresAt"]) && Number.isSafeInteger(a.sequence) && a.sequence > 0 && TILES.has(a.tile) && ["highlight", "choose"].includes(a.operation) && Number.isSafeInteger(a.at) && a.at <= now && Number.isSafeInteger(a.expiresAt) && a.expiresAt > now && a.expiresAt <= a.at + 1e3 ? { sequence: a.sequence, tile: a.tile, operation: a.operation, at: a.at, expiresAt: a.expiresAt, scope: scopeOf(next) } : null;
          if (action || a && (!Number.isSafeInteger(a.expiresAt) || a.expiresAt <= now)) next.pendingAction = null;
          next.purgeAfter = next.expiresAt + RETAIN;
          const v = next.surface;
          if (v && (!exact2(v, ["sequence", "selected", "marker", "at", "expiresAt"]) || !surfaceValid({ selected: v.selected, marker: v.marker }) || !Number.isSafeInteger(v.sequence) || v.sequence < 1 || !Number.isSafeInteger(v.at) || v.at > now || !Number.isSafeInteger(v.expiresAt) || v.expiresAt <= now || v.expiresAt > v.at + SURFACE_TTL || next.phase !== "active")) next.surface = null;
          const surface = helper && next.phase === "active" && next.surface ? { sequence: next.surface.sequence, selected: next.surface.selected, marker: next.surface.marker, at: next.surface.at, expiresAt: next.surface.expiresAt, scope: scopeOf(next) } : null;
          tx.set(sr, next);
          return reply({ ...snapshot(next), ...action ? { action } : {}, ...surface ? { surface } : {} });
        });
      }
      return async function handle(request) {
        const p = await principal(request);
        if (!plain(request.data)) fail("invalid-argument");
        if (request.data.action === "issueDevice") return issue(request, p);
        if (request.data.action === "registerDevice") return register(request, p);
        if (request.data.action === "command") return signed(request, p);
        fail("invalid-argument");
      };
    }
    module2.exports = { createHelpBroker, canonical: canonical3, publicJwk, verifyProof, registration, command };
  }
});

// functions/help-private-ledger-draft.cjs
var require_help_private_ledger_draft = __commonJS({
  "functions/help-private-ledger-draft.cjs"(exports2, module2) {
    "use strict";
    var fs2 = require("node:fs");
    var path2 = require("node:path");
    var os2 = require("node:os");
    var { DatabaseSync } = require("node:sqlite");
    var { createHash: createHash2, randomBytes } = require("node:crypto");
    var { canonical: canonical3, publicJwk, verifyProof, command, registration } = require_help_broker();
    var PRIVATE_HELP_LEDGER_READY2 = false;
    var deny = () => Error("Private help ledger unavailable");
    var exact2 = (x, keys) => !!x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).sort().join(",") === keys.slice().sort().join(",");
    var hex = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
    var uid = (x) => typeof x === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(x) && x !== "timor-worker-v1" && !/^__.*__$/.test(x);
    var n = (x) => Number.isSafeInteger(x) && x > 0;
    var seq = (x) => Number.isSafeInteger(x) && x >= 0;
    var hash = (x) => createHash2("sha256").update(x, "utf8").digest("hex");
    var PIN = ["v", "ownerUid", "googleSubjectSha256", "createdAt"];
    var SCOPE = ["request", "generation", "hostUid", "hostDevice", "helperUid", "helperDevice", "target"];
    var phase = ["requested", "helper-accepted", "active", "paused"];
    var tiles = ["launcher", "minecraft", "java", "connection"];
    var tile = (x) => x === null || tiles.includes(x);
    var surfaceShape = (x) => exact2(x, ["sequence", "selected", "marker", "at", "expiresAt"]) && n(x.sequence) && tile(x.selected) && tile(x.marker) && n(x.at) && n(x.expiresAt) && x.expiresAt > x.at && x.expiresAt <= x.at + 1800;
    var pinValid = (x) => exact2(x, PIN) && x.v === 1 && uid(x.ownerUid) && hex(x.googleSubjectSha256) && n(x.createdAt);
    var sameScope = (a, b) => exact2(a, SCOPE) && exact2(b, SCOPE) && SCOPE.every((k) => a[k] === b[k]);
    var CS = ["purpose", "actor", "key", "nonceHash", "expiresAt"];
    var ACTOR = ["verified", "uid", "role", "authTime", "googleSubjectSha256"];
    var actorShape = (a) => exact2(a, ACTOR) && a.verified === true && uid(a.uid) && n(a.authTime) && (a.role === "helper" && hex(a.googleSubjectSha256) || a.role === "host" && a.googleSubjectSha256 === null);
    var DS = ["uid", "role", "authTime", "generation", "key", "seq", "lastBeat", "expiresAt"];
    var stateValid = (x) => {
      if (!exact2(x, ["v", "revision", "boot", "counter", "lastTime", "pin", "devices", "session", "challenges"]) || x.v !== 4 || !seq(x.revision) || !seq(x.boot) || !seq(x.counter) || !n(x.lastTime) || x.pin !== null && (!pinValid(x.pin) || x.pin.createdAt > x.lastTime) || !x.devices || typeof x.devices !== "object" || Array.isArray(x.devices) || Object.keys(x.devices).length > 32) return false;
      const pin = x.pin;
      if (!x.challenges || typeof x.challenges !== "object" || Array.isArray(x.challenges) || Object.keys(x.challenges).length > 16) return false;
      for (const [id3, c] of Object.entries(x.challenges)) {
        if (!idValid(id3, "c", x) || !exact2(c, CS) || !["enroll", "device"].includes(c.purpose) || !actorShape(c.actor) || !publicJwk(c.key) || !hex(c.nonceHash) || !n(c.expiresAt) || c.actor.authTime * 1e3 > x.lastTime || c.expiresAt > c.actor.authTime * 1e3 + (c.purpose === "enroll" ? 3e5 : 9e5)) return false;
        if (c.purpose === "enroll" && (pin !== null || c.actor.role !== "helper") || c.purpose === "device" && (!pin || (c.actor.role === "helper" ? c.actor.uid !== pin.ownerUid || c.actor.googleSubjectSha256 !== pin.googleSubjectSha256 : c.actor.uid === pin.ownerUid))) return false;
      }
      for (const [id3, d] of Object.entries(x.devices)) {
        if (!idValid(id3, "d", x) || !exact2(d, DS) || !uid(d.uid) || !["helper", "host"].includes(d.role) || !pin || d.role === "helper" !== (d.uid === pin.ownerUid) || !n(d.authTime) || d.authTime * 1e3 > x.lastTime || !idValid(d.generation, "g", x) || !publicJwk(d.key) || !seq(d.seq) || !n(d.lastBeat) || d.lastBeat > x.lastTime || !n(d.expiresAt) || d.expiresAt > d.authTime * 1e3 + 9e5) return false;
      }
      const s = x.session;
      if (s === null) return true;
      if (!exact2(s, ["scope", "phase", "expiresAt", "actionSeq", "lastActionAt", "surfaceSeq", "surface"]) || !seq(s.surfaceSeq) || !seq(s.actionSeq) || !seq(s.lastActionAt) || s.lastActionAt > x.lastTime || !exact2(s.scope, SCOPE) || !phase.includes(s.phase) || !n(s.expiresAt)) return false;
      if (s.surface !== null && (!surfaceShape(s.surface) || s.surface.sequence > s.surfaceSeq || s.surface.at > x.lastTime || s.phase !== "active")) return false;
      const r = s.scope, h = x.devices[r.hostDevice], o = x.devices[r.helperDevice];
      return !!pin && r.target === "launcher-window" && idValid(r.request, "r", x) && idValid(r.generation, "s", x) && h?.role === "host" && o?.role === "helper" && h.uid === r.hostUid && o.uid === r.helperUid && r.helperUid === pin.ownerUid && s.expiresAt <= Math.min(h.expiresAt, o.expiresAt);
    };
    function idValid(v, prefix, s) {
      if (typeof v !== "string") return false;
      const m = new RegExp("^" + prefix + "-([1-9][0-9]{0,15})-[a-f0-9]{16}$").exec(v);
      return !!m && n(Number(m[1])) && Number(m[1]) <= s.counter;
    }
    function nextId(s, p) {
      if (!n(s.counter + 1)) throw deny();
      return p + "-" + ++s.counter + "-" + randomBytes(8).toString("hex");
    }
    function privatePath(directory) {
      const tmp = fs2.realpathSync(os2.tmpdir()), dir = fs2.realpathSync(directory), st = fs2.lstatSync(directory);
      if (path2.dirname(dir) !== tmp || !path2.basename(dir).startsWith("timor-help-ledger-demo-") || st.isSymbolicLink() || !st.isDirectory() || st.mode % 512 !== 448 || st.uid !== process.getuid()) throw deny();
      return path2.join(dir, "ledger.sqlite");
    }
    function checkedFile(file) {
      const st = fs2.lstatSync(file);
      if (!st.isFile() || st.isSymbolicLink() || st.mode % 512 !== 384 || st.uid !== process.getuid() || st.nlink !== 1) throw deny();
    }
    function createDemoPrivateLedger2({ directory, initialize = false, clock = () => Date.now() }) {
      if (process.platform !== "linux" || typeof clock !== "function") throw deny();
      const file = privatePath(directory);
      if (initialize) {
        const fd = fs2.openSync(file, "wx", 384);
        fs2.closeSync(fd);
      }
      checkedFile(file);
      let db;
      try {
        let load = function() {
          const row = read.get();
          if (!row || !seq(row.revision) || typeof row.body !== "string" || row.body.length > 131072 || row.digest !== hash(row.body)) throw deny();
          const s = JSON.parse(row.body);
          if (!stateValid(s) || s.revision !== row.revision || canonical3(s) !== row.body) throw deny();
          return s;
        }, tx = function(expected, fn, { start = false, readOnly = false } = {}) {
          if (closed) throw deny();
          try {
            checkedFile(file);
            db.exec("BEGIN IMMEDIATE");
            const s = load(), now = clock();
            if (!n(now) || now < s.lastTime || !start && (boot === null || s.boot !== boot) || expected !== void 0 && expected !== s.revision) throw deny();
            if (start) {
              if (!n(s.boot + 1)) throw deny();
              s.boot++;
              s.devices = {};
              s.session = null;
              s.challenges = {};
            }
            for (const [k, c] of Object.entries(s.challenges)) if (c.expiresAt <= now) delete s.challenges[k];
            for (const [k, d] of Object.entries(s.devices)) if (d.expiresAt <= now) delete s.devices[k];
            if (s.session) {
              const x = s.session, r = x.scope, h = s.devices[r.hostDevice], o = s.devices[r.helperDevice];
              if (!h || !o || x.expiresAt <= now || ["active", "paused"].includes(x.phase) && (now - h.lastBeat >= 5e3 || now - o.lastBeat >= 5e3)) s.session = null;
              else if (x.surface && x.surface.expiresAt <= now) x.surface = null;
            }
            let result, rejected = false;
            const clean = structuredClone(s);
            try {
              result = fn(s, now);
            } catch {
              rejected = true;
              Object.assign(s, clean);
            }
            if (!readOnly && !rejected || canonical3(s) !== canonical3(load()) || now !== s.lastTime) {
              const old = s.revision;
              if (!n(old + 1)) throw deny();
              s.revision++;
              s.lastTime = now;
              if (!stateValid(s)) throw deny();
              const body = canonical3(s);
              if (write.run(s.revision, body, hash(body), old).changes !== 1) throw deny();
            }
            db.exec("COMMIT");
            if (rejected) throw deny();
            if (start) boot = s.boot;
            return { revision: s.revision, result };
          } catch {
            try {
              db.exec("ROLLBACK");
            } catch {
            }
            throw deny();
          }
        }, signed = function(s, now, a, x) {
          if (!matches(a, s.pin, now) || !exact2(x, ["action", "op", "device", "generation", "seq", "at", "payload", "signature"]) || x.action !== "command" || !Object.hasOwn(s.devices, x.device) || !n(x.seq) || !n(x.at) || Math.abs(now - x.at) > 1e4) throw deny();
          const d = s.devices[x.device];
          if (d.uid !== a.uid || d.role !== a.role || d.authTime !== a.authTime || d.generation !== x.generation || x.seq !== d.seq + 1 || !verifyProof(d.key, command(a.uid, x.device, x.generation, x.seq, x.at, x.op, x.payload), x.signature)) throw deny();
          d.seq = x.seq;
          d.lastBeat = now;
          return d;
        }, checkPairCommand = function(s, now, scope, a, x) {
          if (!s.session || s.session.phase !== "active" || !sameScope(s.session.scope, scope)) throw deny();
          const role = a?.role, helper = role === "helper", expectedDevice = helper ? scope.helperDevice : scope.hostDevice, p = x?.payload;
          if (!["helper", "host"].includes(role) || x?.device !== expectedDevice || a.uid !== (helper ? scope.helperUid : scope.hostUid) || p?.request !== scope.request || p?.generation !== scope.generation) throw deny();
          if (helper) {
            if (x.op !== "action" || !exact2(p, ["request", "generation", "tile", "operation"]) || !tiles.includes(p.tile) || !["highlight", "choose"].includes(p.operation) || s.session.lastActionAt !== 0 && now - s.session.lastActionAt < 250) throw deny();
          } else if (x.op !== "heartbeat" || !(exact2(p, ["request", "generation"]) || exact2(p, ["request", "generation", "surface"]) && exact2(p.surface, ["selected", "marker"]) && [p.surface.selected, p.surface.marker].every((t) => t === null || tiles.includes(t)))) throw deny();
          signed(s, now, a, x);
          if (!helper && Object.hasOwn(p, "surface")) setSurface(s, now, p.surface);
        }, setSurface = function(s, now, p) {
          const q = s.session;
          if (!q || q.phase !== "active" || !exact2(p, ["selected", "marker"]) || !tile(p.selected) || !tile(p.marker) || !n(q.surfaceSeq + 1)) throw deny();
          q.surfaceSeq++;
          q.surface = { sequence: q.surfaceSeq, selected: p.selected, marker: p.marker, at: now, expiresAt: Math.min(now + 1800, q.expiresAt) };
          if (!surfaceShape(q.surface)) throw deny();
        }, publicSnapshot = function(s, role, now) {
          const q = s.session, r = q.scope;
          return { scope: structuredClone(r), phase: q.phase, expiresAt: q.expiresAt, hostHeartbeat: s.devices[r.hostDevice].lastBeat, helperHeartbeat: s.devices[r.helperDevice].lastBeat, ...role === "helper" && q.phase === "active" && q.surface && q.surface.expiresAt > now ? { surface: { ...q.surface, scope: structuredClone(r) } } : {} };
        }, applyCommand = function(s, now, a, x) {
          const d = signed(s, now, a, x), r = s.session?.scope, p = x.payload;
          if (x.op === "current") {
            if (!exact2(p, [])) throw deny();
            if (!r || x.device !== (d.role === "host" ? r.hostDevice : r.helperDevice)) return { none: true };
            return publicSnapshot(s, d.role, now);
          }
          if (x.op === "request") {
            if (d.role !== "host" || s.session || !exact2(p, ["ownerUid"]) || p.ownerUid !== s.pin.ownerUid) throw deny();
            const helpers = Object.entries(s.devices).filter(([, v]) => v.role === "helper" && now - v.lastBeat < 5e3);
            if (helpers.length !== 1) throw deny();
            const [helperDevice, o] = helpers[0];
            s.session = { scope: { request: nextId(s, "r"), generation: nextId(s, "s"), hostUid: d.uid, hostDevice: x.device, helperUid: o.uid, helperDevice, target: "launcher-window" }, phase: "requested", expiresAt: Math.min(now + 3e4, d.expiresAt, o.expiresAt), actionSeq: 0, lastActionAt: 0, surfaceSeq: 0, surface: null };
          } else if (x.op === "deviceClose") {
            if (!exact2(p, [])) throw deny();
            if (r && [r.hostDevice, r.helperDevice].includes(x.device)) s.session = null;
            delete s.devices[x.device];
          } else {
            if (!r || !(exact2(p, ["request", "generation"]) || x.op === "heartbeat" && exact2(p, ["request", "generation", "surface"])) || p.request !== r.request || p.generation !== r.generation || x.device !== (d.role === "host" ? r.hostDevice : r.helperDevice)) throw deny();
            const q = s.session;
            if (x.op === "stop") s.session = null;
            else if (x.op === "accept" && d.role === "helper" && q.phase === "requested") {
              q.phase = "helper-accepted";
              q.expiresAt = Math.min(now + 3e4, s.devices[r.hostDevice].expiresAt, s.devices[r.helperDevice].expiresAt);
            } else if (x.op === "consent" && d.role === "host" && q.phase === "helper-accepted" && now - s.devices[r.helperDevice].lastBeat < 5e3) {
              q.phase = "active";
              q.expiresAt = Math.min(now + 6e5, s.devices[r.hostDevice].expiresAt, s.devices[r.helperDevice].expiresAt);
            } else if (x.op === "pause" && d.role === "host" && q.phase === "active") {
              q.phase = "paused";
              q.surface = null;
            } else if (x.op === "resume" && d.role === "host" && q.phase === "paused") {
              q.phase = "active";
              q.surface = null;
            } else if (x.op === "heartbeat" && ["active", "paused"].includes(q.phase)) {
              if (Object.hasOwn(p, "surface")) {
                if (d.role !== "host") throw deny();
                setSurface(s, now, p.surface);
              }
            } else throw deny();
          }
          return s.session ? publicSnapshot(s, d.role, now) : null;
        };
        db = new DatabaseSync(file, { enableForeignKeyConstraints: true, enableDoubleQuotedStringLiterals: false });
        db.exec("PRAGMA busy_timeout=1000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;");
        if (initialize) {
          const t = clock();
          if (!n(t)) throw deny();
          const s = { v: 4, revision: 0, boot: 0, counter: 0, lastTime: t, pin: null, devices: {}, session: null, challenges: {} }, body = canonical3(s);
          db.exec("BEGIN IMMEDIATE; CREATE TABLE ledger (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, body TEXT NOT NULL, digest TEXT NOT NULL) STRICT;");
          db.prepare("INSERT INTO ledger VALUES(1,?,?,?)").run(0, body, hash(body));
          db.exec("COMMIT;");
        }
        if (db.prepare("PRAGMA quick_check").get()?.quick_check !== "ok") throw deny();
        const read = db.prepare("SELECT revision,body,digest FROM ledger WHERE id=1"), write = db.prepare("UPDATE ledger SET revision=?,body=?,digest=? WHERE id=1 AND revision=?");
        load();
        let boot = null, closed = false;
        const matches = (a, p, now) => actorShape(a) && a.authTime * 1e3 <= now && now - a.authTime * 1e3 < 9e5 && p !== null && (a.role === "helper" ? a.uid === p.ownerUid && a.googleSubjectSha256 === p.googleSubjectSha256 : a.role === "host" && a.uid !== p.ownerUid && a.googleSubjectSha256 === null);
        const api = {
          // Explicit restart is a fencing operation; it retires all prior consent and devices.
          start: () => tx(void 0, (s) => ({ boot: s.boot, pin: s.pin }), { start: true }),
          attach: (expectedBoot) => {
            if (boot !== null || !n(expectedBoot)) throw deny();
            boot = expectedBoot;
            try {
              return tx(void 0, (s) => ({ boot: s.boot }), { readOnly: true });
            } catch {
              boot = null;
              throw deny();
            }
          },
          snapshot: () => tx(void 0, (s) => structuredClone(s), { readOnly: true }),
          // The trusted service must already verify the self actor for this operation.
          // First enrollment authority is external; no client-supplied receipt or UID.
          issueChallenge: (rev, purpose, a, key) => tx(rev, (s, now) => {
            const k = publicJwk(key), enroll = purpose === "enroll";
            if (!["enroll", "device"].includes(purpose) || !k || !actorShape(a) || a.authTime * 1e3 > now || Object.keys(s.challenges).length >= 16) throw deny();
            if (enroll ? s.pin !== null || a.role !== "helper" || now - a.authTime * 1e3 >= 3e5 : !matches(a, s.pin, now)) throw deny();
            if (Object.values(s.challenges).some((c) => c.purpose === purpose && c.actor.uid === a.uid)) throw deny();
            const challenge = nextId(s, "c"), nonce = randomBytes(32).toString("hex"), expiresAt = Math.min(now + 3e4, a.authTime * 1e3 + (enroll ? 3e5 : 9e5));
            s.challenges[challenge] = { purpose, actor: { ...a }, key: k, nonceHash: hash(nonce), expiresAt };
            return { challenge, nonce, expiresAt };
          }),
          consumeChallenge: (rev, purpose, a, input) => tx(rev, (s, now) => {
            if (!["enroll", "device"].includes(purpose) || !actorShape(a) || !exact2(input, ["challenge", "nonce", "signature"]) || !hex(input.nonce) || !Object.hasOwn(s.challenges, input.challenge)) throw deny();
            const c = s.challenges[input.challenge], enroll = purpose === "enroll";
            if (c.purpose !== purpose || canonical3(c.actor) !== canonical3(a) || hash(input.nonce) !== c.nonceHash || c.expiresAt <= now || a.authTime * 1e3 > now) throw deny();
            if (enroll ? s.pin !== null || a.role !== "helper" || now - a.authTime * 1e3 >= 3e5 : !matches(a, s.pin, now)) throw deny();
            const message = enroll ? ["timor-help-private-enrollment/v1", a.uid, a.authTime, a.googleSubjectSha256, input.challenge, input.nonce, c.key] : registration(a.uid, input.challenge, input.nonce, c.key);
            if (!verifyProof(c.key, message, input.signature)) throw deny();
            delete s.challenges[input.challenge];
            if (enroll) {
              s.pin = { v: 1, ownerUid: a.uid, googleSubjectSha256: a.googleSubjectSha256, createdAt: now };
              for (const [id3, ch] of Object.entries(s.challenges)) if (ch.purpose === "enroll") delete s.challenges[id3];
              return { created: true };
            }
            if (Object.keys(s.devices).length >= 32) throw deny();
            const device = nextId(s, "d"), generation = nextId(s, "g"), expiresAt = Math.min(now + 30 * 60 * 1e3, a.authTime * 1e3 + 9e5);
            s.devices[device] = { uid: a.uid, role: a.role, authTime: a.authTime, generation, key: c.key, seq: 0, lastBeat: now, expiresAt };
            return { device, generation, expiresAt };
          }),
          command: (rev, a, x) => tx(rev, (s, now) => applyCommand(s, now, a, x)),
          // No session can be resurrected. A valid signed heartbeat after terminal
          // retirement receives only ended, so the existing client can clear its UI.
          terminalHeartbeat: (rev, a, x) => tx(rev, (s, now) => {
            const p = x?.payload;
            if (s.session || x?.op !== "heartbeat" || !idValid(p?.request, "r", s) || !idValid(p?.generation, "s", s) || !(exact2(p, ["request", "generation"]) || a?.role === "host" && exact2(p, ["request", "generation", "surface"]) && exact2(p.surface, ["selected", "marker"]) && tile(p.surface.selected) && tile(p.surface.marker))) throw deny();
            signed(s, now, a, x);
            return { ended: true };
          }),
          preflightSetup: (stage, a, x) => tx(void 0, (s, now) => {
            if (!["request", "accept", "consent", "current"].includes(stage) || x.op !== stage) throw deny();
            applyCommand(structuredClone(s), now, a, x);
            return true;
          }, { readOnly: true }),
          setupPair: (rev, stage, own, ownSigned, peer, peerSigned) => tx(rev, (s, now) => {
            if (!["request", "accept", "consent"].includes(stage) || ownSigned.op !== stage || peerSigned.op !== "current" || own.role === peer.role || own.uid === peer.uid) throw deny();
            const before2 = s.session?.scope;
            if (stage === "request") {
              if (before2 || own.role !== "host" || peer.role !== "helper") throw deny();
              const helpers = Object.entries(s.devices).filter(([, v]) => v.role === "helper" && now - v.lastBeat < 5e3);
              if (helpers.length !== 1 || helpers[0][0] !== peerSigned.device) throw deny();
            } else if (!before2 || ownSigned.device !== (own.role === "host" ? before2.hostDevice : before2.helperDevice) || peerSigned.device !== (peer.role === "host" ? before2.hostDevice : before2.helperDevice)) throw deny();
            applyCommand(s, now, peer, peerSigned);
            const result = applyCommand(s, now, own, ownSigned);
            if (!result || !s.session) throw deny();
            return { own: result, peer: publicSnapshot(s, peer.role, now) };
          }),
          // Admission validates the actual signed command on a clone: no reservation,
          // sequence consumption or hint exists until the paired transaction.
          preflightPair: (scope, a, x) => tx(void 0, (s, now) => {
            checkPairCommand(structuredClone(s), now, scope, a, x);
            return true;
          }, { readOnly: true }),
          // Exactly one transaction consumes both sequence numbers. No pending marker
          // remains in durable state and no owner response contains the marker.
          pairHint: (rev, scope, owner, ownerSigned, host, hostSigned) => tx(rev, (s, now) => {
            if (owner?.role !== "helper" || host?.role !== "host") throw deny();
            checkPairCommand(s, now, scope, owner, ownerSigned);
            checkPairCommand(s, now, scope, host, hostSigned);
            const q = s.session;
            if (!n(q.actionSeq + 1)) throw deny();
            q.actionSeq++;
            q.lastActionAt = now;
            const action = { sequence: q.actionSeq, tile: ownerSigned.payload.tile, operation: ownerSigned.payload.operation, at: now, expiresAt: Math.min(now + 1e3, q.expiresAt), scope: structuredClone(scope) };
            if (action.expiresAt <= now) throw deny();
            return { owner: publicSnapshot(s, "helper", now), host: { ...publicSnapshot(s, "host", now), action } };
          }),
          // Exact scope only. Never resurrect an expired/stopped generation.
          retire: (scope) => tx(void 0, (s) => {
            if (s.session && sameScope(s.session.scope, scope)) {
              s.session = null;
              return true;
            }
            return false;
          }),
          readCurrent: (scope) => tx(void 0, (s) => s.session && sameScope(s.session.scope, scope) ? structuredClone(s.session) : null, { readOnly: true }).result,
          cleanup: () => tx(void 0, () => true),
          close: () => {
            if (!closed) {
              closed = true;
              db.close();
            }
          }
        };
        return Object.freeze(api);
      } catch {
        try {
          db?.close();
        } catch {
        }
        throw deny();
      }
    }
    function createProductionPrivateLedger() {
      throw deny();
    }
    module2.exports = { PRIVATE_HELP_LEDGER_READY: PRIVATE_HELP_LEDGER_READY2, createDemoPrivateLedger: createDemoPrivateLedger2, createProductionPrivateLedger };
  }
});

// functions/help-dual-self-rendezvous-draft.cjs
var require_help_dual_self_rendezvous_draft = __commonJS({
  "functions/help-dual-self-rendezvous-draft.cjs"(exports2, module2) {
    "use strict";
    var { performance: monotonic } = require("node:perf_hooks");
    var DUAL_SELF_RENDEZVOUS_READY = false;
    var WAIT_MS = 900;
    var MAX_PENDING = 16;
    var MAX_RETIRED = 128;
    var denied = () => Error("Dual self rendezvous denied");
    function abortable(value, signal) {
      if (signal.aborted) return Promise.reject(denied());
      return new Promise((resolve, reject) => {
        const abort = () => reject(denied());
        signal.addEventListener("abort", abort, { once: true });
        Promise.resolve(value).then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
      });
    }
    var fields2 = ["request", "generation", "hostUid", "hostDevice", "helperUid", "helperDevice", "target"];
    var valid = (s) => s && Object.keys(s).sort().join(",") === fields2.slice().sort().join(",") && fields2.every((k) => typeof s[k] === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(s[k])) && s.target === "launcher-window" && s.hostUid !== s.helperUid;
    var same = (a, b) => valid(a) && valid(b) && fields2.every((k) => a[k] === b[k]);
    var key = (s) => s.request + ":" + s.generation;
    function createDemoRendezvous({ project, readCurrent, commit, retire }) {
      if (project !== "demo-own-guidance-dual-self" || process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9199" || [readCurrent, commit, retire].some((x) => typeof x !== "function")) throw denied();
      const pending = /* @__PURE__ */ new Map(), retired = /* @__PURE__ */ new Set();
      let exhausted = false;
      const markRetired = (k) => {
        if (!retired.has(k) && retired.size >= MAX_RETIRED) exhausted = true;
        else retired.add(k);
      };
      const current2 = async (scope) => {
        const s = await readCurrent(scope);
        if (!s || s.phase !== "active" || !same(scope, s.scope)) throw denied();
        return s;
      };
      function cleanup(entry) {
        if (pending.get(entry.key) === entry) pending.delete(entry.key);
        clearTimeout(entry.timer);
        entry.ownerSignal?.removeEventListener("abort", entry.cancel);
        entry.hostSignal?.removeEventListener("abort", entry.cancel);
        entry.owner = null;
        entry.host = null;
      }
      function finish(entry, err, result) {
        if (entry.done) return;
        entry.done = true;
        const owner = entry.owner, host = entry.host;
        cleanup(entry);
        entry.controller.abort();
        if (err) {
          owner?.reject(err);
          host?.reject(err);
        } else {
          owner?.resolve(result.owner);
          host?.resolve(result.host);
        }
      }
      async function cancel(entry) {
        if (entry.done) return;
        markRetired(entry.key);
        finish(entry, denied());
        try {
          await retire(entry.scope);
        } catch {
        }
      }
      async function pair(entry) {
        if (entry.running || entry.done || !entry.owner || !entry.host) return;
        entry.running = true;
        const a = entry.owner, b = entry.host, signal = entry.controller.signal;
        const assertCurrent = () => {
          if (entry.done || signal.aborted || monotonic.now() >= entry.deadline || retired.has(entry.key) || exhausted) throw denied();
        };
        const verifyBoth = async () => {
          assertCurrent();
          const [owner, host] = await abortable(Promise.all([a.verify(signal), b.verify(signal)]), signal);
          assertCurrent();
          if (!owner?.verified || !host?.verified || owner.role !== "helper" || host.role !== "host" || owner.uid !== entry.scope.helperUid || host.uid !== entry.scope.hostUid) throw denied();
          return { owner, host };
        };
        try {
          await abortable(current2(entry.scope), signal);
          const first = await verifyBoth();
          assertCurrent();
          const result = await abortable(commit({ scope: entry.scope, owner: a, host: b, first, verifyBoth, assertCurrent, signal }), signal);
          assertCurrent();
          await abortable(current2(entry.scope), signal);
          assertCurrent();
          finish(entry, null, result);
        } catch {
          await cancel(entry);
        }
      }
      function offer({ scope, device, verify, execute, signal }) {
        if (!valid(scope) || device !== scope.helperDevice || typeof verify !== "function" || typeof execute !== "function" || signal?.aborted || pending.has(key(scope)) || retired.has(key(scope)) || exhausted || pending.size >= MAX_PENDING) return Promise.reject(denied());
        return new Promise((resolve, reject) => {
          const k = key(scope), entry = { key: k, scope: Object.freeze({ ...scope }), controller: new AbortController(), deadline: monotonic.now() + WAIT_MS, owner: { verify, execute, resolve, reject }, host: null, ownerSignal: signal, hostSignal: null, done: false, running: false, timer: null, cancel: null };
          entry.cancel = () => {
            void cancel(entry);
          };
          entry.timer = setTimeout(entry.cancel, WAIT_MS);
          pending.set(k, entry);
          signal?.addEventListener("abort", entry.cancel, { once: true });
        });
      }
      function join({ scope, device, verify, execute, signal }) {
        const entry = valid(scope) && pending.get(key(scope));
        if (!entry || entry.done || entry.host || !same(scope, entry.scope) || device !== scope.hostDevice || typeof verify !== "function" || typeof execute !== "function" || signal?.aborted) return Promise.reject(denied());
        return new Promise((resolve, reject) => {
          entry.host = { verify, execute, resolve, reject };
          entry.hostSignal = signal;
          signal?.addEventListener("abort", entry.cancel, { once: true });
          void pair(entry);
        });
      }
      return Object.freeze({ offer, join, waiting: (scope) => valid(scope) && pending.has(key(scope)), async stop(scope) {
        if (!valid(scope)) return;
        const entry = pending.get(key(scope));
        markRetired(key(scope));
        if (entry) await cancel(entry);
        else await retire(scope);
      }, pendingCount: () => pending.size });
    }
    function createProductionRendezvous() {
      if (!DUAL_SELF_RENDEZVOUS_READY) throw denied();
      throw denied();
    }
    module2.exports = { DUAL_SELF_RENDEZVOUS_READY, WAIT_MS, MAX_PENDING, MAX_RETIRED, createDemoRendezvous, createProductionRendezvous };
  }
});

// functions/help-private-pair-service-draft.cjs
var require_help_private_pair_service_draft = __commonJS({
  "functions/help-private-pair-service-draft.cjs"(exports2, module2) {
    "use strict";
    var { createDemoRendezvous } = require_help_dual_self_rendezvous_draft();
    var PRIVATE_HELP_PAIR_READY = false;
    var deny = () => Error("Private help pair unavailable");
    function createDemoPrivatePairService({ project, store, verifySelf, clock = () => Date.now() }) {
      if (project !== "demo-own-guidance-dual-self" || process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9199" || !store || typeof verifySelf !== "function" || typeof clock !== "function") throw deny();
      const pin = store.snapshot().result.pin;
      if (!pin) throw deny();
      function actor(proof) {
        if (!proof || proof.verified !== true || !Number.isSafeInteger(proof.exp) || proof.exp * 1e3 <= clock() || !["host", "helper"].includes(proof.role) || proof.role === "helper" && proof.uid !== pin.ownerUid || proof.role === "host" && proof.uid === pin.ownerUid) throw deny();
        return { verified: true, uid: proof.uid, role: proof.role, authTime: proof.authTime, googleSubjectSha256: proof.role === "helper" ? pin.googleSubjectSha256 : null };
      }
      const rendezvous = createDemoRendezvous({ project, readCurrent: (scope) => store.readCurrent(scope), retire: (scope) => store.retire(scope), commit: async ({ scope, owner, host, verifyBoth, assertCurrent }) => {
        const dataOwner = await owner.execute(), dataHost = await host.execute();
        const proof = await verifyBoth();
        assertCurrent();
        const out = store.pairHint(store.snapshot().revision, scope, actor(proof.owner), dataOwner, actor(proof.host), dataHost).result;
        await verifyBoth();
        assertCurrent();
        if (out.host.action.expiresAt <= clock()) throw deny();
        return out;
      } });
      async function enter(role, scope, token, data, signal) {
        if (signal?.aborted) throw deny();
        scope = structuredClone(scope);
        const frozen = structuredClone(data), verify = (s) => verifySelf(token, scope, s);
        const own = await verify(AbortSignal.any([signal ?? new AbortController().signal, AbortSignal.timeout(300)]));
        if (own.role !== role) throw deny();
        store.preflightPair(scope, actor(own), frozen);
        const entry = { scope, device: frozen.device, verify, execute: () => frozen, signal };
        return role === "helper" ? rendezvous.offer(entry) : rendezvous.join(entry);
      }
      return Object.freeze({
        offer: (scope, token, data, signal) => enter("helper", scope, token, data, signal),
        join: (scope, token, data, signal) => enter("host", scope, token, data, signal),
        waiting: (scope) => rendezvous.waiting(scope),
        pendingCount: () => rendezvous.pendingCount(),
        async stop(scope, token, data, signal) {
          scope = structuredClone(scope);
          data = structuredClone(data);
          const own = await verifySelf(token, scope, AbortSignal.any([signal ?? new AbortController().signal, AbortSignal.timeout(300)]));
          if (data?.op !== "stop" || data?.device !== (own.role === "host" ? scope.hostDevice : scope.helperDevice) || data?.payload?.request !== scope.request || data?.payload?.generation !== scope.generation) throw deny();
          store.command(store.snapshot().revision, actor(own), data);
          await rendezvous.stop(scope);
          return { ok: true };
        }
      });
    }
    function createProductionPrivatePairService() {
      throw deny();
    }
    module2.exports = { PRIVATE_HELP_PAIR_READY, createDemoPrivatePairService, createProductionPrivatePairService };
  }
});

// functions/help-private-wire-draft.cjs
var require_help_private_wire_draft = __commonJS({
  "functions/help-private-wire-draft.cjs"(exports2, module2) {
    "use strict";
    var { createDemoPrivatePairService } = require_help_private_pair_service_draft();
    var PRIVATE_HELP_WIRE_READY2 = false;
    var deny = () => Error("Private help wire unavailable");
    var exact2 = (x, k) => !!x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).sort().join(",") === k.slice().sort().join(",");
    var same = (a, b) => a && b && ["request", "generation", "hostUid", "hostDevice", "helperUid", "helperDevice", "target"].every((k) => a[k] === b[k]);
    function createDemoPrivateWire2({ project, store, verifySelf, syntheticHostUid, clock = () => Date.now() }) {
      if (project !== "demo-own-guidance-dual-self" || process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9199" || typeof verifySelf !== "function" || typeof syntheticHostUid !== "string" || !/^wire-host-[0-9]+$/.test(syntheticHostUid)) throw deny();
      const pin = store.snapshot().result.pin;
      if (!pin || !/^wire-owner-[0-9]+$/.test(pin.ownerUid) || pin.ownerUid === syntheticHostUid) throw deny();
      const candidate = { request: "prospective", generation: "prospective", hostUid: syntheticHostUid, hostDevice: "prospective-host", helperUid: pin.ownerUid, helperDevice: "prospective-helper", target: "launcher-window" };
      const rev = () => store.snapshot().revision;
      const scopeNow = () => store.snapshot().result.session?.scope ?? candidate;
      const pair = createDemoPrivatePairService({ project, store, verifySelf, clock });
      let pending = null;
      function actor(p) {
        if (!p || p.verified !== true || !Number.isSafeInteger(p.exp) || p.exp * 1e3 <= clock() || p.role === "helper" && p.uid !== pin.ownerUid || p.role === "host" && p.uid !== syntheticHostUid || !["helper", "host"].includes(p.role)) throw deny();
        return { verified: true, uid: p.uid, role: p.role, authTime: p.authTime, googleSubjectSha256: p.role === "helper" ? pin.googleSubjectSha256 : null };
      }
      function finish(entry, err, result) {
        if (entry.done) return;
        entry.done = true;
        if (pending === entry) pending = null;
        clearTimeout(entry.timer);
        entry.controller.abort();
        entry.signal?.removeEventListener("abort", entry.cancel);
        entry.peerSignal?.removeEventListener("abort", entry.cancel);
        if (err) {
          entry.reject(err);
          entry.peerReject?.(err);
        } else {
          entry.resolve(result.own);
          entry.peerResolve?.(result.peer);
        }
      }
      function cancel(entry) {
        if (entry.done) return;
        const s = entry.committedScope ?? (entry.stage === "request" ? null : entry.scope);
        if (s) try {
          store.retire(s);
        } catch {
        }
        finish(entry, deny());
      }
      async function setup(entry, other) {
        const assertCurrent = () => {
          if (entry.done || entry.controller.signal.aborted || performance.now() >= entry.deadline) throw deny();
        };
        const verified = async (scope) => {
          assertCurrent();
          const [a, b] = await Promise.all([entry.verify(scope, entry.controller.signal), other.verify(scope, entry.controller.signal)]);
          assertCurrent();
          return [actor(a), actor(b)];
        };
        try {
          const [a, b] = await verified(entry.scope);
          assertCurrent();
          const out = store.setupPair(rev(), entry.stage, a, entry.data, b, other.data).result;
          entry.committedScope = out.own.scope;
          await verified(out.own.scope);
          assertCurrent();
          const live = store.readCurrent(out.own.scope);
          if (!live || live.phase !== out.own.phase) throw deny();
          finish(entry, null, out);
        } catch {
          cancel(entry);
        }
      }
      function offer(stage, scope, data, proof, verify, signal) {
        if (pending || signal?.aborted) throw deny();
        store.preflightSetup(stage, actor(proof), data);
        return new Promise((resolve, reject) => {
          const e = { stage, scope, data, role: proof.role, verify, signal, resolve, reject, deadline: performance.now() + 900, controller: new AbortController(), done: false, peerResolve: null, peerReject: null, peerSignal: null, committedScope: null, cancel: null, timer: null };
          e.cancel = () => cancel(e);
          e.timer = setTimeout(e.cancel, 900);
          pending = e;
          signal?.addEventListener("abort", e.cancel, { once: true });
        });
      }
      function join(entry, scope, data, proof, verify, signal) {
        if (entry.done || entry.peerResolve || entry.role === proof.role || !same(scope, entry.scope) || signal?.aborted) throw deny();
        store.preflightSetup("current", actor(proof), data);
        return new Promise((resolve, reject) => {
          entry.peerResolve = resolve;
          entry.peerReject = reject;
          entry.peerSignal = signal;
          signal?.addEventListener("abort", entry.cancel, { once: true });
          void setup(entry, { data, verify });
        });
      }
      async function call(token, envelope, signal) {
        try {
          if (!exact2(envelope, ["protocol", "data"]) || envelope.protocol !== "private-ledger-v1" || !envelope.data || typeof envelope.data !== "object" || Array.isArray(envelope.data) || Buffer.byteLength(JSON.stringify(envelope)) > 4096 || signal?.aborted) throw deny();
          const data = structuredClone(envelope.data), scope = scopeNow(), verify = (s, sg) => verifySelf(token, s, sg);
          const proof = await verify(scope, AbortSignal.any([signal ?? new AbortController().signal, AbortSignal.timeout(300)])), a = actor(proof);
          if (data.action === "issueDevice") {
            if (!exact2(data, ["action", "publicKey"])) throw deny();
            return store.issueChallenge(rev(), "device", a, data.publicKey).result;
          }
          if (data.action === "registerDevice") {
            if (!exact2(data, ["action", "challenge", "nonce", "signature"])) throw deny();
            const { challenge, nonce, signature } = data, result2 = store.consumeChallenge(rev(), "device", a, { challenge, nonce, signature }).result;
            return { ...result2, ownerUid: pin.ownerUid };
          }
          if (data.action !== "command") throw deny();
          if (["request", "accept", "consent"].includes(data.op)) return await offer(data.op, scope, data, proof, verify, signal);
          if (data.op === "current" && pending && pending.role !== proof.role) return await join(pending, scope, data, proof, verify, signal);
          if (data.op === "action") return await pair.offer(scope, token, data, signal);
          if (data.op === "heartbeat" && same(scope, candidate)) return store.terminalHeartbeat(rev(), a, data).result;
          if (data.op === "heartbeat" && a.role === "host" && pair.waiting(scope)) return await pair.join(scope, token, data, signal);
          if (data.op === "stop") {
            const result2 = await pair.stop(scope, token, data, signal);
            if (pending) cancel(pending);
            return result2;
          }
          if (!["current", "heartbeat", "pause", "resume"].includes(data.op)) throw deny();
          const result = store.command(rev(), a, data).result;
          return result ?? { ended: true };
        } catch {
          throw deny();
        }
      }
      return Object.freeze({ call, waitingSetup: () => pending?.stage ?? null, waitingHint: () => pair.waiting(scopeNow()) });
    }
    function createProductionPrivateWire() {
      throw deny();
    }
    module2.exports = { PRIVATE_HELP_WIRE_READY: PRIVATE_HELP_WIRE_READY2, createDemoPrivateWire: createDemoPrivateWire2, createProductionPrivateWire };
  }
});

// scripts/qa/help-signed-composed-service.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));
var import_node_fs = __toESM(require("node:fs"));
var import_node_path = __toESM(require("node:path"));
var import_node_os = __toESM(require("node:os"));
var import_node_child_process = require("node:child_process");
var import_node_crypto = require("node:crypto");

// src/renderer/social/helpConsent.ts
var HELP_WINDOW_SCOPE = "launcher-window";
var HELP_REQUEST_TTL_MS = 3e4;
var HELP_SESSION_TTL_MS = 10 * 60 * 1e3;
var HELP_HEARTBEAT_TTL_MS = 5e3;
var HELP_TILES = ["launcher", "minecraft", "java", "connection"];
var id = (s) => typeof s === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(s);
var fields = ["request", "generation", "hostUid", "hostDevice", "helperUid", "helperDevice", "target"];
function validHelpScope(x) {
  if (!x || typeof x !== "object" || Object.keys(x).length !== fields.length) return false;
  const s = x;
  return fields.every((k) => Object.hasOwn(s, k) && id(s[k])) && s.hostUid !== s.helperUid && s.target === HELP_WINDOW_SCOPE;
}
function sameHelpScope(a, b) {
  return validHelpScope(b) && fields.every((k) => a[k] === b[k]);
}
function helpRole(identity2, scope) {
  if (!identity2?.verified || !validHelpScope(scope) || scope.helperUid !== identity2.ownerUid) return null;
  if (identity2.uid === scope.hostUid && identity2.device === scope.hostDevice) return "host";
  if (identity2.uid === scope.helperUid && identity2.device === scope.helperDevice && identity2.uid === identity2.ownerUid) return "helper";
  return null;
}
function currentHelpSnapshot(identity2, s, now) {
  if (!helpRole(identity2, s?.scope) || !["requested", "helper-accepted", "active", "paused", "ended"].includes(s.phase) || !Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(s.expiresAt) || s.expiresAt <= now) return false;
  const pending = s.phase === "requested" || s.phase === "helper-accepted";
  if (s.expiresAt - now > (pending ? HELP_REQUEST_TTL_MS : HELP_SESSION_TTL_MS)) return false;
  if (s.phase === "active" || s.phase === "paused") return [s.hostHeartbeat, s.helperHeartbeat].every((t) => Number.isSafeInteger(t) && t >= 0 && t <= now && now - t < HELP_HEARTBEAT_TTL_MS);
  return true;
}
function currentHelpSurface(identity2, s, view, now) {
  if (!view || typeof view !== "object" || Object.keys(view).sort().join(",") !== ["scope", "sequence", "selected", "marker", "at", "expiresAt"].sort().join(",")) return false;
  const v = view;
  return s.phase === "active" && helpRole(identity2, s.scope) === "helper" && currentHelpSnapshot(identity2, s, now) && sameHelpScope(s.scope, v.scope) && Number.isSafeInteger(v.sequence) && v.sequence > 0 && [v.selected, v.marker].every((t) => t === null || HELP_TILES.includes(t)) && Number.isSafeInteger(v.at) && Number.isSafeInteger(v.expiresAt) && v.at <= now && v.expiresAt > now && v.expiresAt <= v.at + 1800;
}
function currentHelpAction(scope, action, lastSequence, now) {
  if (!action || typeof action !== "object" || Array.isArray(action) || ![Object.prototype, null].includes(Object.getPrototypeOf(action)) || Object.keys(action).sort().join(",") !== ["scope", "sequence", "tile", "operation", "at", "expiresAt"].sort().join(",")) return false;
  const a = action;
  return validHelpScope(scope) && sameHelpScope(scope, a.scope) && HELP_TILES.includes(a.tile) && ["highlight", "choose"].includes(a.operation) && Number.isSafeInteger(lastSequence) && lastSequence >= 0 && Number.isSafeInteger(a.sequence) && a.sequence > lastSequence && Number.isSafeInteger(now) && now >= 0 && Number.isSafeInteger(a.at) && a.at >= 0 && a.at <= now && Number.isSafeInteger(a.expiresAt) && a.expiresAt > now && a.expiresAt - a.at <= 1e3;
}
function helpSurfaceAfterAction(action) {
  return action.operation === "choose" ? { selected: action.tile, marker: null } : { selected: null, marker: action.tile };
}
var HelpLocalGate = class {
  constructor(scope) {
    this.scope = scope;
    if (!validHelpScope(scope)) throw Error("invalid help scope");
  }
  scope;
  stopped = false;
  paused = false;
  granted = false;
  /** Called only after a trusted native broker has separately confirmed the local human gesture. */
  acceptBrokerGrant(scope) {
    if (this.stopped || this.granted || !sameHelpScope(this.scope, scope)) return false;
    this.granted = true;
    return true;
  }
  remoteMayAct(scope) {
    return this.granted && !this.stopped && !this.paused && sameHelpScope(this.scope, scope);
  }
  localInput() {
    if (this.granted && !this.stopped) this.paused = true;
  }
  localResume(scope) {
    if (this.stopped || !this.granted || !this.paused || !sameHelpScope(this.scope, scope)) return false;
    this.paused = false;
    return true;
  }
  stop() {
    this.stopped = true;
    this.paused = true;
    this.granted = false;
  }
  state() {
    return this.stopped ? "ended" : !this.granted ? "waiting" : this.paused ? "paused" : "active";
  }
};

// src/renderer/social/helpGuidance.ts
var DOMAIN = "timor-help-broker/v1";
var empty = () => ({ selected: null, marker: null });
var id2 = (s) => typeof s === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(s);
var exact = (x, keys) => !!x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).sort().join(",") === keys.slice().sort().join(",");
function canonical(x) {
  if (x === null || typeof x === "boolean" || typeof x === "string" || Number.isSafeInteger(x))
    return JSON.stringify(x);
  if (Array.isArray(x)) return "[" + x.map(canonical).join(",") + "]";
  if (!x || typeof x !== "object" || ![Object.prototype, null].includes(Object.getPrototypeOf(x)))
    throw Error("invalid guidance data");
  const r = x;
  return "{" + Object.keys(r).sort().map((k) => JSON.stringify(k) + ":" + canonical(r[k])).join(",") + "}";
}
var b64 = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
var scopePayload = (s) => ({ request: s.request, generation: s.generation });
var GuidanceClient = class _GuidanceClient {
  constructor(lease, auth, rpc) {
    this.lease = lease;
    this.auth = auth;
    this.rpc = rpc;
    this.identityValue = { uid: auth.uid, ownerUid: "", device: "", verified: false };
  }
  lease;
  auth;
  rpc;
  closed = false;
  key = null;
  seq = 0;
  expiresAt = 0;
  identityValue;
  deviceGeneration = "";
  queue = Promise.resolve();
  completed = -Infinity;
  off = null;
  snapshot = null;
  gate = null;
  surface = empty();
  remoteSurface = null;
  remoteSequence = 0;
  sequence = 0;
  retired = /* @__PURE__ */ new Set();
  epoch = 0;
  pending = false;
  pollInFlight = null;
  waitingHint = false;
  message = "";
  timer = null;
  listeners = /* @__PURE__ */ new Set();
  static connect(lease, rpc) {
    return _GuidanceClient.connectWithWire(lease, rpc, false);
  }
  /** Explicit dormant private-ledger dialect; never falls back to the old wire. */
  static connectPrivateLedger(lease, rpc) {
    return _GuidanceClient.connectWithWire(
      lease,
      (data) => rpc({ protocol: "private-ledger-v1", data }),
      true
    );
  }
  static async connectWithWire(lease, rpc, privateLedger) {
    const first = lease.current();
    if (!first || !id2(first.uid) || !id2(first.epoch)) throw Error("no guidance account");
    const c = new _GuidanceClient(lease, { ...first }, rpc);
    c.off = lease.subscribe(() => {
      if (!c.sameAuth()) c.close();
    });
    try {
      const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, [
        "sign",
        "verify"
      ]);
      c.key = keys.privateKey;
      const { kty, crv, x, y } = await crypto.subtle.exportKey("jwk", keys.publicKey);
      const publicKey = { kty, crv, x, y };
      c.assertAuth();
      const challenge = await rpc({ action: "issueDevice", publicKey });
      c.assertAuth();
      if (!exact(challenge, ["challenge", "nonce", "expiresAt"]) || !id2(challenge.challenge) || !id2(challenge.nonce) || !Number.isSafeInteger(challenge.expiresAt) || Number(challenge.expiresAt) <= Date.now() || Number(challenge.expiresAt) > Date.now() + 3e4)
        throw Error("invalid challenge");
      const signature = await c.sign([
        DOMAIN,
        "register",
        first.uid,
        challenge.challenge,
        challenge.nonce,
        publicKey
      ]);
      const registration = await rpc({
        action: "registerDevice",
        challenge: challenge.challenge,
        ...privateLedger ? { nonce: challenge.nonce } : {},
        signature
      });
      c.assertAuth();
      if (!exact(registration, ["device", "generation", "expiresAt", "ownerUid"]) || !id2(registration.device) || !id2(registration.generation) || !id2(registration.ownerUid) || !Number.isSafeInteger(registration.expiresAt) || Number(registration.expiresAt) <= Date.now() || Number(registration.expiresAt) > Date.now() + 18e5)
        throw Error("invalid device");
      c.identityValue = {
        uid: first.uid,
        ownerUid: registration.ownerUid,
        device: registration.device,
        verified: true
      };
      c.deviceGeneration = registration.generation;
      c.expiresAt = Number(registration.expiresAt);
      return c;
    } catch (e) {
      c.close();
      throw e;
    }
  }
  sameAuth() {
    try {
      const a = this.lease.current();
      return !this.closed && !!a && a.uid === this.auth.uid && a.epoch === this.auth.epoch;
    } catch {
      return false;
    }
  }
  assertAuth() {
    if (!this.sameAuth()) throw Error("guidance account changed");
  }
  async sign(data) {
    this.assertAuth();
    if (!this.key) throw Error("guidance key closed");
    const sig = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      this.key,
      new TextEncoder().encode(canonical(data))
    );
    this.assertAuth();
    return b64(sig);
  }
  identity() {
    return {
      ...this.identityValue,
      verified: this.sameAuth() && this.identityValue.verified && this.expiresAt > Date.now()
    };
  }
  view() {
    const identity2 = this.identity(), snapshot = this.snapshot && currentHelpSnapshot(identity2, this.snapshot, Date.now()) ? this.snapshot : null;
    return {
      identity: identity2,
      snapshot,
      local: snapshot ? this.gate?.state() ?? "waiting" : "ended",
      surface: snapshot && this.gate?.remoteMayAct(snapshot.scope) ? { ...this.surface } : empty(),
      remoteSurface: snapshot && currentHelpSurface(identity2, snapshot, this.remoteSurface, Date.now()) ? this.remoteSurface : null,
      pending: this.pending || this.waitingHint,
      message: this.message
    };
  }
  subscribe(cb) {
    this.listeners.add(cb);
    cb(this.view());
    return () => {
      this.listeners.delete(cb);
    };
  }
  emit() {
    const v = this.view();
    for (const cb of this.listeners) {
      try {
        cb(v);
      } catch {
      }
    }
  }
  async command(op, payload) {
    const job = this.queue.then(async () => {
      this.assertAuth();
      if (!this.identity().verified) throw Error("guidance device expired");
      const wait2 = Math.ceil(35 - (performance.now() - this.completed));
      if (wait2 > 0) await new Promise((r2) => setTimeout(r2, wait2));
      this.assertAuth();
      const at = Date.now(), seq = ++this.seq;
      const signature = await this.sign([
        DOMAIN,
        "command",
        this.auth.uid,
        this.identityValue.device,
        this.deviceGeneration,
        seq,
        at,
        op,
        payload
      ]);
      const r = await this.rpc({
        action: "command",
        op,
        device: this.identityValue.device,
        generation: this.deviceGeneration,
        seq,
        at,
        payload,
        signature
      });
      this.completed = performance.now();
      this.assertAuth();
      if (!r || typeof r !== "object" || Array.isArray(r))
        throw Error("invalid guidance response");
      return r;
    }).catch((e) => {
      this.close();
      throw e;
    });
    this.queue = job.catch(() => void 0);
    return job;
  }
  checked(r) {
    const s = r;
    return s.scope && currentHelpSnapshot(this.identity(), s, Date.now()) && !this.retired.has(s.scope.generation) ? s : null;
  }
  exact(scope, phase, role) {
    return !!this.snapshot && sameHelpScope(scope, this.snapshot.scope) && this.snapshot.phase === phase && helpRole(this.identity(), scope) === role && currentHelpSnapshot(this.identity(), this.snapshot, Date.now()) && !this.retired.has(scope.generation);
  }
  set(s, r) {
    const old = this.snapshot;
    if (s && !old) this.message = "";
    if (!s && old && !this.message) this.message = "\u041F\u043E\u043C\u043E\u0449\u044C \u0437\u0430\u0432\u0435\u0440\u0448\u0435\u043D\u0430 \u0438\u043B\u0438 \u0441\u0432\u044F\u0437\u044C \u043F\u043E\u0442\u0435\u0440\u044F\u043D\u0430.";
    if (old && (!s || !sameHelpScope(old.scope, s.scope))) {
      this.gate?.stop();
      this.retired.add(old.scope.generation);
      this.gate = null;
      this.surface = empty();
      this.remoteSurface = null;
      this.sequence = 0;
      this.remoteSequence = 0;
    }
    this.snapshot = s;
    if (s && helpRole(this.identity(), s.scope) === "host" && !this.gate)
      this.gate = new HelpLocalGate(s.scope);
    if (s && helpRole(this.identity(), s.scope) === "helper" && currentHelpSurface(this.identity(), s, r?.surface, Date.now()) && r.surface.sequence > this.remoteSequence) {
      this.remoteSurface = r.surface;
      this.remoteSequence = r.surface.sequence;
    }
    if (!s || s.phase !== "active") this.remoteSurface = null;
    this.emit();
  }
  async run(op, payload, apply) {
    if (this.pending || !this.identity().verified) throw Error("guidance busy");
    const epoch = this.epoch;
    this.pending = true;
    this.emit();
    try {
      const r = await this.command(op, payload);
      if (epoch === this.epoch && !this.closed) apply(r);
    } finally {
      if (epoch === this.epoch) {
        this.pending = false;
        this.emit();
      }
    }
  }
  async poll() {
    if (this.closed) return;
    const s = this.snapshot;
    if (s && !currentHelpSnapshot(this.identity(), s, Date.now())) {
      this.stop("\u0421\u0440\u043E\u043A \u043F\u043E\u043C\u043E\u0449\u0438 \u0438\u0441\u0442\u0451\u043A \u0438\u043B\u0438 \u0441\u0432\u044F\u0437\u044C \u043F\u043E\u0442\u0435\u0440\u044F\u043D\u0430.");
      return;
    }
    if (this.pending || this.waitingHint) return;
    const active = s && ["active", "paused"].includes(s.phase), host = !!s && helpRole(this.identity(), s.scope) === "host";
    if (active && host && (!this.gate || this.gate.state() === "waiting" || this.gate.state() === "ended")) {
      this.stop();
      return;
    }
    const work = this.run(
      active ? "heartbeat" : "current",
      active && s ? host && s.phase === "active" ? { ...scopePayload(s.scope), surface: { ...this.surface } } : scopePayload(s.scope) : {},
      (r) => {
        const next = this.checked(r);
        if (active && (!next || !s || !sameHelpScope(s.scope, next.scope) || host && next.phase !== s.phase)) {
          this.stop();
          return;
        }
        if (next && helpRole(this.identity(), next.scope) === "host" && ["active", "paused"].includes(next.phase) && (!this.gate || this.gate.state() === "waiting" || this.gate.state() === "ended")) {
          this.set(next);
          this.stop();
          return;
        }
        if (next && host && next.phase === "active" && this.gate?.remoteMayAct(next.scope) && currentHelpAction(next.scope, r.action, this.sequence, Date.now())) {
          this.sequence = r.action.sequence;
          this.surface = helpSurfaceAfterAction(r.action);
        }
        this.set(next, r);
      }
    );
    this.pollInFlight = work;
    try {
      await work;
    } finally {
      if (this.pollInFlight === work) this.pollInFlight = null;
    }
  }
  start() {
    if (this.timer || this.closed) return;
    let last = -Infinity;
    const tick = () => {
      const s = this.snapshot;
      if (s && !currentHelpSnapshot(this.identity(), s, Date.now())) {
        this.stop("\u0421\u0440\u043E\u043A \u043F\u043E\u043C\u043E\u0449\u0438 \u0438\u0441\u0442\u0451\u043A \u0438\u043B\u0438 \u0441\u0432\u044F\u0437\u044C \u043F\u043E\u0442\u0435\u0440\u044F\u043D\u0430.");
        return;
      }
      if (!this.identity().verified) {
        this.close();
        return;
      }
      const interval = s && s.phase === "active" && helpRole(this.identity(), s.scope) === "host" ? 250 : 1e3, now = performance.now();
      if (this.pending || now - last < interval - 10) return;
      last = now;
      void this.poll().catch(() => this.close());
    };
    this.timer = setInterval(tick, 250);
    tick();
  }
  async request(ownerUid) {
    if (this.snapshot || ownerUid !== this.identity().ownerUid || ownerUid === this.auth.uid)
      throw Error("not eligible");
    await this.run("request", { ownerUid }, (r) => {
      const s = this.checked(r);
      if (!s || s.phase !== "requested" || helpRole(this.identity(), s.scope) !== "host")
        throw Error("request refused");
      this.set(s);
    });
  }
  async accept(scope) {
    if (!this.exact(scope, "requested", "helper")) throw Error("not eligible");
    await this.run("accept", scopePayload(scope), (r) => {
      const s = this.checked(r);
      if (!s || s.phase !== "helper-accepted" || !sameHelpScope(scope, s.scope))
        throw Error("accept refused");
      this.set(s);
    });
  }
  async consent(scope) {
    if (!this.exact(scope, "helper-accepted", "host")) throw Error("not eligible");
    await this.run("consent", scopePayload(scope), (r) => {
      const s = this.checked(r);
      if (!s || s.phase !== "active" || !sameHelpScope(scope, s.scope) || !this.gate?.acceptBrokerGrant(scope)) {
        this.stop();
        return;
      }
      this.set(s);
    });
  }
  async hint(scope, tile, operation) {
    const fresh = () => this.exact(scope, "active", "helper") && currentHelpSurface(this.identity(), this.snapshot, this.remoteSurface, Date.now());
    if (!fresh() || this.waitingHint) throw Error("not active");
    const epoch = this.epoch, existing = this.pollInFlight;
    if (this.pending && !existing) throw Error("guidance busy");
    this.waitingHint = true;
    this.emit();
    try {
      if (existing) await existing;
      if (epoch !== this.epoch || !fresh()) throw Error("stale guidance gesture");
      await this.run("action", { ...scopePayload(scope), tile, operation }, (r) => {
        const s = this.checked(r);
        if (!s || s.phase !== "active" || !sameHelpScope(scope, s.scope)) {
          this.stop();
          return;
        }
        this.set(s, r);
      });
    } finally {
      this.waitingHint = false;
      this.emit();
    }
  }
  pause() {
    const s = this.snapshot;
    if (!s || !this.exact(s.scope, "active", "host") || !this.gate?.remoteMayAct(s.scope)) return;
    this.gate.localInput();
    this.surface = empty();
    this.epoch++;
    this.pending = true;
    this.snapshot = { ...s, phase: "paused" };
    this.emit();
    const epoch = this.epoch;
    void this.command("pause", scopePayload(s.scope)).then(
      (r) => {
        if (epoch !== this.epoch) return;
        const paused = this.checked(r);
        if (!paused || paused.phase !== "paused" || !sameHelpScope(s.scope, paused.scope)) {
          this.stop();
          return;
        }
        this.pending = false;
        this.set(paused);
      },
      () => this.close()
    );
  }
  async resume(scope) {
    if (!this.exact(scope, "paused", "host") || this.gate?.state() !== "paused")
      throw Error("not paused");
    await this.run("resume", scopePayload(scope), (r) => {
      const s = this.checked(r);
      if (!s || s.phase !== "active" || !sameHelpScope(scope, s.scope) || !this.gate?.localResume(scope)) {
        this.stop();
        return;
      }
      this.set(s);
    });
  }
  stop(reason = "\u041F\u043E\u043C\u043E\u0449\u044C \u0437\u0430\u0432\u0435\u0440\u0448\u0435\u043D\u0430.") {
    const s = this.snapshot;
    if (!s) return;
    this.message = reason;
    this.epoch++;
    this.pending = false;
    this.gate?.stop();
    this.retired.add(s.scope.generation);
    this.set(null);
    void this.command("stop", scopePayload(s.scope)).catch(() => this.close());
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.epoch++;
    this.pending = false;
    this.gate?.stop();
    this.key = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.off?.();
    this.off = null;
    this.set(null);
    this.listeners.clear();
  }
};

// scripts/qa/help-signed-composed-service.test.ts
var { createFixtureFirebasePublicSelf, CERT_URL, LOOKUP_URL, FIREBASE_PUBLIC_SELF_READY } = require_help_firebase_public_self_draft();
var { createDemoPrivateLedger, PRIVATE_HELP_LEDGER_READY } = require_help_private_ledger_draft();
var { createDemoPrivateWire, PRIVATE_HELP_WIRE_READY } = require_help_private_wire_draft();
var { canonical: canonical2 } = require_help_broker();
var PROJECT = "demo-own-guidance-dual-self";
var AUTH_CONTEXT = "127.0.0.1:9199";
var LOOKUP = LOOKUP_URL + "?key=fixture-public-api-key";
var wait = (ms) => new Promise((r) => setTimeout(r, ms));
var rsa;
var cert;
var priorEnv;
var counter = 0;
(0, import_node_test.before)(() => {
  priorEnv = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_CONTEXT;
  const d = import_node_fs.default.mkdtempSync(import_node_path.default.join(import_node_os.default.tmpdir(), "timor-signed-composition-cert-"));
  try {
    const key = import_node_path.default.join(d, "key"), pem = import_node_path.default.join(d, "cert");
    (0, import_node_child_process.execFileSync)("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-sha256", "-nodes", "-days", "1", "-subj", "/CN=synthetic-composed-help", "-keyout", key, "-out", pem], { stdio: "ignore" });
    rsa = import_node_fs.default.readFileSync(key);
    cert = import_node_fs.default.readFileSync(pem, "utf8");
  } finally {
    import_node_fs.default.rmSync(d, { recursive: true, force: true });
  }
});
(0, import_node_test.after)(() => {
  if (priorEnv === void 0) delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  else process.env.FIREBASE_AUTH_EMULATOR_HOST = priorEnv;
  rsa?.fill(0);
});
function identity(uid) {
  const email = uid + "@example.invalid", subject = "synthetic-google-" + uid, authTime = Math.floor(Date.now() / 1e3) - 1;
  const claims = { sub: uid, user_id: uid, aud: PROJECT, iss: "https://securetoken.google.com/" + PROJECT, email, email_verified: true, auth_time: authTime, iat: authTime, exp: authTime + 3600, firebase: { sign_in_provider: "google.com", identities: { "google.com": [subject] } } };
  const h = Buffer.from(JSON.stringify({ alg: "RS256", kid: "synthetic-cert", typ: "JWT" })).toString("base64url"), p = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const token = h + "." + p + "." + (0, import_node_crypto.sign)("RSA-SHA256", Buffer.from(h + "." + p), rsa).toString("base64url");
  return { uid, email, subject, authTime, token };
}
function response(url, body, status = 200) {
  const r = new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=120" } });
  Object.defineProperty(r, "url", { value: url });
  Object.defineProperty(r, "redirected", { value: false });
  return r;
}
function current(who) {
  return { localId: who.uid, email: who.email, emailVerified: true, disabled: false, validSince: String(who.authTime), customAttributes: "{}", providerUserInfo: [{ providerId: "google.com", rawId: who.subject }] };
}
function localAuth(who) {
  let state = { uid: who.uid, epoch: "synthetic-" + who.uid };
  const listeners = /* @__PURE__ */ new Set(), controller = new AbortController();
  const lease = { current: () => state, subscribe: (cb) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  } };
  return { lease, signal: controller.signal, replace() {
    state = null;
    controller.abort();
    for (const cb of listeners) cb();
  } };
}
async function fixture(t) {
  import_strict.default.equal(FIREBASE_PUBLIC_SELF_READY, false);
  import_strict.default.equal(PRIVATE_HELP_LEDGER_READY, false);
  import_strict.default.equal(PRIVATE_HELP_WIRE_READY, false);
  const suffix = ++counter, owner = identity("wire-owner-" + suffix), host = identity("wire-host-" + suffix), digest = (0, import_node_crypto.createHash)("sha256").update(owner.subject).digest("hex");
  const records = /* @__PURE__ */ new Map([[owner.uid, current(owner)], [host.uid, current(host)]]), markers = /* @__PURE__ */ new Map([[owner.uid, { firestore: false, rtdb: false }], [host.uid, { firestore: false, rtdb: false }]]);
  let accepted = true, certRequests = 0, selfRequests = 0, lookupHook = null;
  function subjectOf(token) {
    import_strict.default.ok([owner.token, host.token].includes(token));
    return token === owner.token ? owner : host;
  }
  const fetchImpl = async (url, init) => {
    import_strict.default.equal(init.redirect, "error");
    import_strict.default.equal(init.credentials, "omit");
    import_strict.default.equal(init.cache, "no-store");
    if (url === CERT_URL) {
      certRequests++;
      import_strict.default.equal(init.method, "GET");
      import_strict.default.equal(init.body, void 0);
      return response(url, { "synthetic-cert": cert });
    }
    import_strict.default.equal(url, LOOKUP);
    import_strict.default.equal(init.method, "POST");
    selfRequests++;
    const b = JSON.parse(init.body);
    import_strict.default.deepEqual(Object.keys(b), ["idToken"]);
    const who = subjectOf(b.idToken);
    lookupHook?.(who);
    const record = records.get(who.uid);
    return record ? response(url, { users: [record] }) : response(url, { error: { message: "USER_NOT_FOUND" } }, 400);
  };
  const verify = createFixtureFirebasePublicSelf({
    project: PROJECT,
    ownerPin: { uid: owner.uid, googleSubjectSha256: digest },
    fetchImpl,
    readSelfMarkers: async ({ uid, token }) => {
      import_strict.default.equal(subjectOf(token).uid, uid);
      return markers.get(uid);
    },
    readSelfFriendship: async ({ uid, scope, token }) => {
      import_strict.default.equal(subjectOf(token).uid, uid);
      import_strict.default.equal(scope.helperUid, owner.uid);
      import_strict.default.equal(scope.hostUid, host.uid);
      return { accepted, gateOpen: true };
    }
  });
  const directory = import_node_fs.default.mkdtempSync(import_node_path.default.join(import_node_os.default.tmpdir(), "timor-help-ledger-demo-"));
  import_node_fs.default.chmodSync(directory, 448);
  const stores = [];
  const open = (initialize = false) => {
    const s = createDemoPrivateLedger({ directory, initialize });
    stores.push(s);
    return s;
  };
  const store = open(true);
  store.start();
  const clients = [];
  t.after(() => {
    for (const c2 of clients) c2.close();
    for (const s of stores) s.close();
    import_node_fs.default.rmSync(directory, { recursive: true, force: true });
  });
  const prospective = { request: "prospective", generation: "prospective", hostUid: host.uid, helperUid: owner.uid, hostDevice: "prospective-host", helperDevice: "prospective-helper", target: "launcher-window" };
  const actor = async () => {
    const p = await verify(owner.token, prospective);
    return { verified: true, uid: p.uid, role: p.role, authTime: p.authTime, googleSubjectSha256: digest };
  };
  const k = (0, import_node_crypto.generateKeyPairSync)("ec", { namedCurve: "prime256v1" }), key = k.publicKey.export({ format: "jwk" }), a = await actor(), c = store.issueChallenge(store.snapshot().revision, "enroll", a, key).result;
  const sig = (0, import_node_crypto.sign)("sha256", Buffer.from(canonical2(["timor-help-private-enrollment/v1", a.uid, a.authTime, digest, c.challenge, c.nonce, key])), { key: k.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url");
  store.consumeChallenge(store.snapshot().revision, "enroll", await actor(), { challenge: c.challenge, nonce: c.nonce, signature: sig });
  const makeWire = (s) => createDemoPrivateWire({ project: PROJECT, store: s, verifySelf: verify, syntheticHostUid: host.uid });
  const wire = makeWire(store), captures = /* @__PURE__ */ new Map();
  async function addClient(w, who) {
    const local = localAuth(who), rpc = (data) => {
      const e = data;
      if (e.data?.op === "action" || e.data?.op === "request" || e.data?.op === "heartbeat") captures.set(who.uid + ":" + e.data.op, structuredClone(e));
      return w.call(who.token, data, local.signal);
    };
    const client = await GuidanceClient.connectPrivateLedger(local.lease, rpc);
    clients.push(client);
    return { client, local };
  }
  const h = await addClient(wire, host), o = await addClient(wire, owner);
  async function until(fn) {
    for (let i = 0; i < 200; i++) {
      if (fn()) return;
      await wait(5);
    }
    throw Error("fixture wait");
  }
  async function activate(w = wire, hostClient = h.client, ownerClient = o.client) {
    await ownerClient.poll();
    const request = hostClient.request(owner.uid);
    await until(() => w.waitingSetup() === "request");
    await Promise.all([request, ownerClient.poll()]);
    const scope = hostClient.view().snapshot.scope;
    import_strict.default.equal(hostClient.view().local, "waiting");
    const accept = ownerClient.accept(scope);
    await until(() => w.waitingSetup() === "accept");
    await Promise.all([accept, hostClient.poll()]);
    import_strict.default.equal(hostClient.view().local, "waiting");
    import_strict.default.equal(hostClient.view().snapshot?.phase, "helper-accepted");
    await import_strict.default.rejects(ownerClient.hint(scope, "java", "highlight"));
    const consent = hostClient.consent(scope);
    await until(() => w.waitingSetup() === "consent");
    await Promise.all([consent, ownerClient.poll()]);
    import_strict.default.equal(hostClient.view().local, "active");
    await hostClient.poll();
    await ownerClient.poll();
    import_strict.default.ok(ownerClient.view().remoteSurface);
    return scope;
  }
  async function hint(scope, hostClient = h.client, ownerClient = o.client, w = wire) {
    const offered = ownerClient.hint(scope, "java", "highlight");
    await until(() => w.waitingHint());
    await Promise.all([offered, hostClient.poll()]);
    import_strict.default.equal(hostClient.view().surface.marker, "java");
    await hostClient.poll();
    await ownerClient.poll();
    import_strict.default.equal(ownerClient.view().remoteSurface?.marker, "java");
  }
  return { owner, host, store, wire, h, o, records, markers, verify, open, makeWire, addClient, activate, hint, until, captures, counts: () => ({ certRequests, selfRequests }), setAccepted: (v) => {
    accepted = v;
  }, setLookupHook: (f) => {
    lookupHook = f;
  } };
}
(0, import_node_test.test)("composed signed X509 self authority, independent GuidanceClients, durable one-use hint and STOP clears both surfaces", async (t) => {
  const f = await fixture(t), s = await f.activate();
  import_strict.default.notEqual(f.h.client.view().identity.device, f.o.client.view().identity.device);
  await f.hint(s);
  const saved = f.captures.get(f.owner.uid + ":action");
  import_strict.default.equal(f.store.snapshot().result.session.actionSeq, 1);
  await wait(250);
  await import_strict.default.rejects(f.wire.call(f.owner.token, saved));
  import_strict.default.equal(f.store.snapshot().result.session.actionSeq, 1);
  import_strict.default.equal(f.wire.waitingHint(), false);
  const json = JSON.stringify(f.store.snapshot().result);
  import_strict.default.equal(json.includes(f.owner.token), false);
  import_strict.default.equal(json.includes(f.host.token), false);
  f.h.client.stop();
  import_strict.default.equal(f.h.client.view().surface.marker, null);
  import_strict.default.equal(f.h.client.view().snapshot, null);
  await f.until(() => f.store.readCurrent(s) === null);
  await f.o.client.poll();
  import_strict.default.equal(f.o.client.view().remoteSurface, null);
  import_strict.default.equal(f.o.client.view().snapshot, null);
  import_strict.default.equal(f.counts().certRequests, 1);
  import_strict.default.ok(f.counts().selfRequests > 20);
});
(0, import_node_test.test)("synthetic current owner revocation denies signed hint and existing requester surface expires without peer heartbeat", async (t) => {
  const f = await fixture(t), s = await f.activate();
  await f.hint(s);
  const record = f.records.get(f.owner.uid);
  f.records.set(f.owner.uid, { ...record, validSince: String(f.owner.authTime + 1) });
  await import_strict.default.rejects(f.o.client.hint(s, "minecraft", "highlight"));
  import_strict.default.equal(f.o.client.view().remoteSurface, null);
  import_strict.default.equal(f.wire.waitingHint(), false);
  import_strict.default.equal(f.store.snapshot().result.session.actionSeq, 1);
  for (let i = 0; i < 4; i++) {
    await wait(1e3);
    await f.h.client.poll();
  }
  await wait(1100);
  import_strict.default.equal(f.h.client.view().surface.marker, null);
  import_strict.default.equal(f.h.client.view().snapshot, null);
  import_strict.default.equal(f.store.readCurrent(s), null);
  await f.h.client.poll();
  import_strict.default.equal(f.h.client.view().local, "ended");
});
(0, import_node_test.test)("actual client account replacement aborts in-flight offer; no later marker and both terminal", async (t) => {
  const f = await fixture(t), s = await f.activate();
  const offered = f.o.client.hint(s, "java", "highlight");
  void offered.catch(() => void 0);
  await f.until(() => f.wire.waitingHint());
  f.o.local.replace();
  import_strict.default.equal(f.o.client.view().remoteSurface, null);
  await import_strict.default.rejects(offered);
  await f.until(() => f.store.readCurrent(s) === null);
  await f.h.client.poll();
  import_strict.default.equal(f.h.client.view().surface.marker, null);
  import_strict.default.equal(f.h.client.view().snapshot, null);
});
(0, import_node_test.test)("restart retires consent and old devices; revoked self cannot register; fresh clients require new consent/generation", async (t) => {
  const f = await fixture(t), s = await f.activate();
  await f.hint(s);
  const oldHeartbeat = f.captures.get(f.host.uid + ":heartbeat"), oldPin = f.store.snapshot().result.pin, oldHost = f.h.client.view().identity.device;
  const reboot = f.open();
  reboot.start();
  const newWire = f.makeWire(reboot);
  import_strict.default.deepEqual(reboot.snapshot().result.pin, oldPin);
  import_strict.default.equal(reboot.readCurrent(s), null);
  import_strict.default.deepEqual(reboot.snapshot().result.devices, {});
  await import_strict.default.rejects(f.h.client.poll());
  await import_strict.default.rejects(f.o.client.poll());
  import_strict.default.equal(f.h.client.view().surface.marker, null);
  import_strict.default.equal(f.o.client.view().remoteSurface, null);
  await import_strict.default.rejects(newWire.call(f.host.token, oldHeartbeat));
  const r = f.records.get(f.owner.uid);
  f.records.set(f.owner.uid, { ...r, customAttributes: '{"timorWorker":true}' });
  await import_strict.default.rejects(f.addClient(newWire, f.owner));
  import_strict.default.deepEqual(reboot.snapshot().result.devices, {});
  f.records.set(f.owner.uid, r);
  const h = await f.addClient(newWire, f.host), o = await f.addClient(newWire, f.owner);
  import_strict.default.notEqual(h.client.view().identity.device, oldHost);
  import_strict.default.equal(h.client.view().snapshot, null);
  const next = await f.activate(newWire, h.client, o.client);
  import_strict.default.notEqual(next.generation, s.generation);
  import_strict.default.notEqual(next.request, s.request);
  h.client.stop();
  await f.until(() => reboot.readCurrent(next) === null);
});
(0, import_node_test.test)("synthetic current owner revocation after SQLite paired commit suppresses both receipts", async (t) => {
  const f = await fixture(t), s = await f.activate();
  let revoked = false;
  f.setLookupHook((who) => {
    if (!revoked && who.uid === f.owner.uid && f.store.snapshot().result.session?.actionSeq === 1) {
      revoked = true;
      const r = f.records.get(who.uid);
      f.records.set(who.uid, { ...r, validSince: String(who.authTime + 1) });
    }
  });
  const hint = f.o.client.hint(s, "java", "highlight");
  void hint.catch(() => void 0);
  await f.until(() => f.wire.waitingHint());
  const result = await Promise.allSettled([hint, f.h.client.poll()]);
  import_strict.default.equal(revoked, true);
  import_strict.default.ok(result.every((v) => v.status === "rejected"));
  await f.until(() => f.store.readCurrent(s) === null);
  import_strict.default.equal(f.h.client.view().surface.marker, null);
  import_strict.default.equal(f.o.client.view().remoteSurface, null);
  import_strict.default.equal(f.wire.waitingHint(), false);
});
