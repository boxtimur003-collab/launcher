"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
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

// tests/turnconfig.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));
var import_node_fs = require("node:fs");

// src/shared/turnConfig.ts
var TURN_ADMIN_EMAIL = "boxtimur003@gmail.com";
var TURN_MAX_URLS = 6;
var TURN_MAX_URL_LENGTH = 200;
var TURN_MAX_USERNAME = 128;
var TURN_MAX_CREDENTIAL = 256;
function isTurnAdminEmail(email) {
  return typeof email === "string" && email.trim().toLowerCase() === TURN_ADMIN_EMAIL;
}
function isTurnAdmin(email, emailVerified) {
  return emailVerified === true && isTurnAdminEmail(email);
}
var URL_SHAPE = /^(turns?):([A-Za-z0-9._-]+)(?::([0-9]{1,5}))?(?:\?transport=(udp|tcp))?$/;
function turnUrlProblem(url) {
  if (url.length > TURN_MAX_URL_LENGTH) return "\u0441\u043B\u0438\u0448\u043A\u043E\u043C \u0434\u043B\u0438\u043D\u043D\u044B\u0439 \u0430\u0434\u0440\u0435\u0441";
  if (/^stuns?:/i.test(url))
    return "\u044D\u0442\u043E STUN, \u0430 \u043D\u0443\u0436\u0435\u043D \u0430\u0434\u0440\u0435\u0441, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u043D\u0430\u0447\u0438\u043D\u0430\u0435\u0442\u0441\u044F \u0441 turn: \u0438\u043B\u0438 turns:";
  if (!/^turns?:/.test(url)) return "\u0430\u0434\u0440\u0435\u0441 \u0434\u043E\u043B\u0436\u0435\u043D \u043D\u0430\u0447\u0438\u043D\u0430\u0442\u044C\u0441\u044F \u0441 turn: \u0438\u043B\u0438 turns:";
  const m = URL_SHAPE.exec(url);
  if (!m) {
    return "\u043E\u0436\u0438\u0434\u0430\u0435\u0442\u0441\u044F \u0432\u0438\u0434 turn:\u0430\u0434\u0440\u0435\u0441:\u043F\u043E\u0440\u0442 \u0438\u043B\u0438 turn:\u0430\u0434\u0440\u0435\u0441:\u043F\u043E\u0440\u0442?transport=tcp (\u0431\u0435\u0437 \u043F\u0440\u043E\u0431\u0435\u043B\u043E\u0432 \u0438 \u0441\u043B\u044D\u0448\u0435\u0439)";
  }
  if (m[3] !== void 0) {
    const port = Number(m[3]);
    if (port < 1 || port > 65535) return "\u043F\u043E\u0440\u0442 \u0434\u043E\u043B\u0436\u0435\u043D \u0431\u044B\u0442\u044C \u043E\u0442 1 \u0434\u043E 65535";
  }
  return null;
}
function turnTransport(url) {
  if (url.startsWith("turns:")) return "tls";
  return /\?transport=tcp$/.test(url) ? "tcp" : "udp";
}
function parseUrlLines(text) {
  const urls = [];
  const errors = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim().replace(/^(turns?):/i, (s) => s.toLowerCase());
    if (!line) return;
    const problem = turnUrlProblem(line);
    if (problem) errors.push(`\u0421\u0442\u0440\u043E\u043A\u0430 ${i + 1}: ${problem}.`);
    else if (!urls.includes(line)) urls.push(line);
  });
  if (urls.length + errors.length === 0) errors.push("\u0412\u043F\u0438\u0448\u0438\u0442\u0435 \u0445\u043E\u0442\u044F \u0431\u044B \u043E\u0434\u0438\u043D \u0430\u0434\u0440\u0435\u0441 \u0441\u0435\u0440\u0432\u0435\u0440\u0430.");
  if (urls.length > TURN_MAX_URLS) {
    errors.push(`\u0410\u0434\u0440\u0435\u0441\u043E\u0432 \u043C\u043E\u0436\u0435\u0442 \u0431\u044B\u0442\u044C \u043D\u0435 \u0431\u043E\u043B\u044C\u0448\u0435 ${TURN_MAX_URLS}.`);
  }
  return { urls, errors };
}
function hasBlankOrControl(value) {
  if (/\s/.test(value)) return true;
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c < 32 || c === 127) return true;
  }
  return false;
}
function secretProblem(label, value, max) {
  const name = `${label[0].toUpperCase()}${label.slice(1)}`;
  if (!value) return `\u0412\u0432\u0435\u0434\u0438\u0442\u0435 ${label}.`;
  if (value.length > max) return `${name}: \u043D\u0435 \u0431\u043E\u043B\u044C\u0448\u0435 ${max} \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432.`;
  if (hasBlankOrControl(value)) return `${name}: \u0431\u0435\u0437 \u043F\u0440\u043E\u0431\u0435\u043B\u043E\u0432 \u0438 \u043F\u0435\u0440\u0435\u043D\u043E\u0441\u043E\u0432 \u0441\u0442\u0440\u043E\u043A.`;
  return null;
}
function validateTurnForm(form) {
  const { urls, errors } = parseUrlLines(form.urlsText);
  const username = form.username.trim();
  const credential = form.credential.trim();
  const u = secretProblem("\u043B\u043E\u0433\u0438\u043D", username, TURN_MAX_USERNAME);
  if (u) errors.push(u);
  const c = secretProblem("\u043F\u0430\u0440\u043E\u043B\u044C", credential, TURN_MAX_CREDENTIAL);
  if (c) errors.push(c);
  if (errors.length > 0) return { ok: false, errors, config: null };
  return { ok: true, errors: [], config: { urls, username, credential } };
}
function turnFingerprint(c) {
  return JSON.stringify([c.urls, c.username, c.credential]);
}
function millis(v) {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const f = v?.toMillis;
  if (typeof f === "function") {
    const n = f.call(v);
    return typeof n === "number" && Number.isFinite(n) ? n : null;
  }
  return null;
}
function parseTurnDoc(data) {
  if (typeof data !== "object" || data === null) return null;
  const d = data;
  if (!Array.isArray(d["urls"])) return null;
  if (typeof d["username"] !== "string" || typeof d["credential"] !== "string") return null;
  return {
    urls: d["urls"].filter((u) => typeof u === "string"),
    username: d["username"],
    credential: d["credential"],
    updatedAt: millis(d["updatedAt"]),
    updatedBy: typeof d["updatedBy"] === "string" ? d["updatedBy"] : ""
  };
}
var TRANSPORT_NAME = { udp: "\u043F\u043E UDP", tcp: "\u043F\u043E TCP", tls: "\u043F\u043E TLS" };
function classifyProbe(f) {
  if (f.relay > 0) return { status: "ok", message: "\u0420\u0430\u0431\u043E\u0442\u0430\u0435\u0442: \u0441\u0435\u0440\u0432\u0435\u0440 \u0432\u044B\u0434\u0430\u043B \u0430\u0434\u0440\u0435\u0441-\u043F\u043E\u0441\u0440\u0435\u0434\u043D\u0438\u043A." };
  if (f.errors.some((e2) => e2.code === 401)) {
    return {
      status: "auth",
      message: "\u0421\u0435\u0440\u0432\u0435\u0440 \u043E\u0442\u0432\u0435\u0442\u0438\u043B, \u043D\u043E \u043E\u0442\u043A\u043B\u043E\u043D\u0438\u043B \u043B\u043E\u0433\u0438\u043D \u0438\u043B\u0438 \u043F\u0430\u0440\u043E\u043B\u044C. \u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0438\u0445 \u0438 \u0435\u0449\u0451 \u0440\u0430\u0437."
    };
  }
  const tls = turnTransport(f.url) === "tls";
  if (f.timedOut || f.errors.length === 0 || f.errors.some((e2) => e2.code === 701)) {
    const how = TRANSPORT_NAME[turnTransport(f.url)];
    return {
      status: "unreachable",
      message: `\u0421\u0435\u0440\u0432\u0435\u0440 \u043D\u0435 \u043E\u0442\u0432\u0435\u0447\u0430\u0435\u0442 ${how}. \u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0430\u0434\u0440\u0435\u0441 \u0438 \u043F\u043E\u0440\u0442, \u0437\u0430\u043F\u0443\u0449\u0435\u043D \u043B\u0438 coturn, \u043E\u0442\u043A\u0440\u044B\u0442 \u043B\u0438 \u043F\u043E\u0440\u0442 \u043D\u0430 \u0441\u0435\u0440\u0432\u0435\u0440\u0435, \u0438 \u043D\u0435 \u0431\u043B\u043E\u043A\u0438\u0440\u0443\u0435\u0442 \u043B\u0438 \u0435\u0433\u043E \u0432\u0430\u0448\u0430 \u0441\u0435\u0442\u044C.` + (tls ? " \u0414\u043B\u044F turns: \u0430\u0434\u0440\u0435\u0441 \u0434\u043E\u043B\u0436\u0435\u043D \u0431\u044B\u0442\u044C \u0434\u043E\u043C\u0435\u043D\u043E\u043C, \u043D\u0430 \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u0432\u044B\u043F\u0443\u0449\u0435\u043D \u0441\u0435\u0440\u0442\u0438\u0444\u0438\u043A\u0430\u0442." : "")
    };
  }
  const e = f.errors[0];
  if (e.code === 0) {
    return {
      status: "error",
      message: "\u0411\u0440\u0430\u0443\u0437\u0435\u0440 \u043D\u0435 \u043F\u0440\u0438\u043D\u044F\u043B \u044D\u0442\u0438 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0441\u0435\u0440\u0432\u0435\u0440\u0430. \u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0430\u0434\u0440\u0435\u0441."
    };
  }
  if (e.code === 486) {
    return {
      status: "error",
      message: "\u0421\u0435\u0440\u0432\u0435\u0440 \u043E\u0442\u0432\u0435\u0442\u0438\u043B: \u043B\u0438\u043C\u0438\u0442 \u0441\u043E\u0435\u0434\u0438\u043D\u0435\u043D\u0438\u0439 \u0434\u043B\u044F \u044D\u0442\u043E\u0433\u043E \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430 \u0438\u0441\u0447\u0435\u0440\u043F\u0430\u043D (\u043A\u043E\u0434 486)."
    };
  }
  if (e.code === 403) {
    return {
      status: "error",
      message: "\u0421\u0435\u0440\u0432\u0435\u0440 \u043E\u0442\u043A\u0430\u0437\u0430\u043B \u0432 \u0434\u043E\u0441\u0442\u0443\u043F\u0435 (\u043A\u043E\u0434 403). \u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 coturn."
    };
  }
  return { status: "error", message: `\u0421\u0435\u0440\u0432\u0435\u0440 \u0432\u0435\u0440\u043D\u0443\u043B \u043E\u0448\u0438\u0431\u043A\u0443 (\u043A\u043E\u0434 ${e.code}).` };
}
function summarizeProbes(results) {
  const ok = results.filter((r) => r.status === "ok").length;
  if (results.length > 0 && ok === results.length) return "ok";
  return ok > 0 ? "partial" : "fail";
}

// src/shared/turn.ts
var TURN_SERVERS = [
  // {
  //   urls: ['turn:HOST:3478?transport=udp', 'turn:HOST:443?transport=tcp'],
  //   username: 'ЛОГИН',
  //   credential: 'ПАРОЛЬ',
  // },
];

// src/renderer/social/ice.ts
var TURN_URL = /^turns?:[^\s/?]+(\?transport=(udp|tcp))?$/;
function validTurn(list) {
  return list.map((t) => ({ ...t, urls: t.urls.filter((u) => TURN_URL.test(u)) })).filter((t) => t.urls.length > 0 && t.username.trim() !== "" && t.credential.trim() !== "");
}
function resolveTurn(cloudDoc, fallback = TURN_SERVERS) {
  const cloud = parseTurnDoc(cloudDoc);
  if (cloud) {
    const servers = validTurn([
      { urls: cloud.urls, username: cloud.username, credential: cloud.credential }
    ]);
    if (servers.length > 0) return { servers, source: "cloud" };
  }
  return { servers: validTurn(fallback), source: "fallback" };
}

// tests/turnconfig.test.ts
(0, import_node_test.test)("\u0430\u0434\u043C\u0438\u043D TURN: \u0442\u043E\u043B\u044C\u043A\u043E \u043F\u043E\u0447\u0442\u0430 \u0441\u043E\u0437\u0434\u0430\u0442\u0435\u043B\u044F \u0438 \u0442\u043E\u043B\u044C\u043A\u043E \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0451\u043D\u043D\u0430\u044F", () => {
  import_strict.default.equal(TURN_ADMIN_EMAIL, "boxtimur003@gmail.com");
  import_strict.default.equal(isTurnAdminEmail("boxtimur003@gmail.com"), true);
  import_strict.default.equal(isTurnAdminEmail("  BoxTimur003@Gmail.com "), true);
  import_strict.default.equal(isTurnAdminEmail("boxtimur004@gmail.com"), false);
  import_strict.default.equal(isTurnAdminEmail("boxtimur003@gmail.com.evil.ru"), false);
  import_strict.default.equal(isTurnAdminEmail(null), false);
  import_strict.default.equal(isTurnAdminEmail(void 0), false);
  import_strict.default.equal(isTurnAdmin("boxtimur003@gmail.com", true), true);
  import_strict.default.equal(isTurnAdmin("boxtimur003@gmail.com", false), false);
  import_strict.default.equal(isTurnAdmin("boxtimur003@gmail.com", null), false);
  import_strict.default.equal(isTurnAdmin("other@gmail.com", true), false);
  import_strict.default.equal(isTurnAdmin(null, true), false);
});
(0, import_node_test.test)("\u0430\u0434\u0440\u0435\u0441 TURN: \u043F\u0440\u0438\u043D\u0438\u043C\u0430\u044E\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E turn: \u0438 turns:, \u043E\u0448\u0438\u0431\u043A\u0438 \u043E\u0431\u044A\u044F\u0441\u043D\u044F\u044E\u0442\u0441\u044F", () => {
  const good = [
    "turn:1.2.3.4",
    "turn:1.2.3.4:3478",
    "turn:1.2.3.4:3478?transport=udp",
    "turn:turn.example.com:443?transport=tcp",
    "turns:turn.example.com:5349?transport=tcp"
  ];
  for (const u of good) import_strict.default.equal(turnUrlProblem(u), null, u);
  import_strict.default.match(turnUrlProblem("stun:stun.l.google.com:19302") ?? "", /STUN/);
  import_strict.default.match(turnUrlProblem("http://example.com") ?? "", /turn:/);
  import_strict.default.match(turnUrlProblem("example.com:3478") ?? "", /turn:/);
  import_strict.default.match(turnUrlProblem("TURN:1.2.3.4") ?? "", /turn:/);
  import_strict.default.match(turnUrlProblem("turn:host:99999") ?? "", /порт/);
  import_strict.default.match(turnUrlProblem("turn:host:0") ?? "", /порт/);
  import_strict.default.notEqual(turnUrlProblem("turn:host with space:3478"), null);
  import_strict.default.notEqual(turnUrlProblem("turn:host/path"), null);
  import_strict.default.notEqual(turnUrlProblem("turn:host:3478?transport=sctp"), null);
  import_strict.default.notEqual(turnUrlProblem("turn:host:3478?x=1"), null);
  import_strict.default.notEqual(turnUrlProblem("turn:"), null);
  import_strict.default.notEqual(turnUrlProblem(`turn:${"a".repeat(TURN_MAX_URL_LENGTH)}`), null);
});
(0, import_node_test.test)("\u0430\u0434\u0440\u0435\u0441 TURN: \u0441\u043F\u043E\u0441\u043E\u0431 \u0441\u043E\u0435\u0434\u0438\u043D\u0435\u043D\u0438\u044F \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u044F\u0435\u0442\u0441\u044F \u043F\u043E \u0430\u0434\u0440\u0435\u0441\u0443", () => {
  import_strict.default.equal(turnTransport("turn:h:3478"), "udp");
  import_strict.default.equal(turnTransport("turn:h:3478?transport=udp"), "udp");
  import_strict.default.equal(turnTransport("turn:h:443?transport=tcp"), "tcp");
  import_strict.default.equal(turnTransport("turns:h:5349?transport=tcp"), "tls");
});
(0, import_node_test.test)("\u0430\u0434\u0440\u0435\u0441\u0430 \u043F\u043E \u0441\u0442\u0440\u043E\u043A\u0430\u043C: \u043F\u0443\u0441\u0442\u044B\u0435 \u043F\u0440\u043E\u043F\u0443\u0441\u043A\u0430\u044E\u0442\u0441\u044F, \u043F\u043E\u0432\u0442\u043E\u0440\u044B \u0443\u0431\u0438\u0440\u0430\u044E\u0442\u0441\u044F, \u0440\u0435\u0433\u0438\u0441\u0442\u0440 \u0441\u0445\u0435\u043C\u044B \u0438\u0441\u043F\u0440\u0430\u0432\u043B\u044F\u0435\u0442\u0441\u044F", () => {
  const r = parseUrlLines(
    "  Turn:1.2.3.4:3478 \r\n\n turn:1.2.3.4:3478\nturns:h.example.com:5349?transport=tcp\n"
  );
  import_strict.default.deepEqual(r.errors, []);
  import_strict.default.deepEqual(r.urls, ["turn:1.2.3.4:3478", "turns:h.example.com:5349?transport=tcp"]);
  const bad = parseUrlLines("turn:1.2.3.4:3478\nstun:x:1\n\u043E\u043F \u043E\u0447\u044F\u0442\u043A\u0430");
  import_strict.default.equal(bad.urls.length, 1);
  import_strict.default.equal(bad.errors.length, 2);
  import_strict.default.match(bad.errors[0], /^Строка 2:/);
  import_strict.default.match(bad.errors[1], /^Строка 3:/);
  import_strict.default.deepEqual(parseUrlLines("  \n ").errors, ["\u0412\u043F\u0438\u0448\u0438\u0442\u0435 \u0445\u043E\u0442\u044F \u0431\u044B \u043E\u0434\u0438\u043D \u0430\u0434\u0440\u0435\u0441 \u0441\u0435\u0440\u0432\u0435\u0440\u0430."]);
  const many = Array.from({ length: TURN_MAX_URLS + 1 }, (_, i) => `turn:h${i}:3478`).join("\n");
  import_strict.default.equal(parseUrlLines(many).errors.length, 1);
  import_strict.default.equal(parseUrlLines(many).urls.length, TURN_MAX_URLS + 1);
});
(0, import_node_test.test)("\u0444\u043E\u0440\u043C\u0430 TURN: \u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435 \u0434\u0430\u044E\u0442 \u043A\u043E\u043D\u0444\u0438\u0433, \u043E\u0448\u0438\u0431\u043A\u0438 \u043D\u0435 \u0441\u043E\u0434\u0435\u0440\u0436\u0430\u0442 \u043F\u0430\u0440\u043E\u043B\u044C", () => {
  const ok = validateTurnForm({
    urlsText: "turn:1.2.3.4:3478?transport=udp\nturn:1.2.3.4:443?transport=tcp",
    username: " timor_ab12 ",
    credential: "S3cretPassw0rdS3cretPassw0rd "
  });
  import_strict.default.equal(ok.ok, true);
  import_strict.default.deepEqual(ok.config, {
    urls: ["turn:1.2.3.4:3478?transport=udp", "turn:1.2.3.4:443?transport=tcp"],
    username: "timor_ab12",
    credential: "S3cretPassw0rdS3cretPassw0rd"
  });
  const secret = "pass with spaces";
  const bad = validateTurnForm({ urlsText: "oops", username: "", credential: secret });
  import_strict.default.equal(bad.ok, false);
  import_strict.default.equal(bad.config, null);
  import_strict.default.ok(bad.errors.length >= 3);
  import_strict.default.ok(bad.errors.every((e) => !e.includes(secret)));
  const long = validateTurnForm({
    urlsText: "turn:h:3478",
    username: "u".repeat(TURN_MAX_USERNAME + 1),
    credential: "p".repeat(TURN_MAX_CREDENTIAL + 1)
  });
  import_strict.default.equal(long.errors.length, 2);
  import_strict.default.equal(
    validateTurnForm({ urlsText: "turn:h", username: "u", credential: "a\nb" }).ok,
    false
  );
});
(0, import_node_test.test)("\u043E\u0442\u043F\u0435\u0447\u0430\u0442\u043E\u043A \u0444\u043E\u0440\u043C\u044B \u043C\u0435\u043D\u044F\u0435\u0442\u0441\u044F \u0432\u043C\u0435\u0441\u0442\u0435 \u0441 \u0434\u0430\u043D\u043D\u044B\u043C\u0438 (\u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0438 \u043D\u0435 \xAB\u043F\u0435\u0440\u0435\u0435\u0437\u0436\u0430\u0435\u0442\xBB)", () => {
  const a = { urls: ["turn:h:3478"], username: "u", credential: "p" };
  import_strict.default.equal(turnFingerprint(a), turnFingerprint({ ...a, urls: [...a.urls] }));
  import_strict.default.notEqual(turnFingerprint(a), turnFingerprint({ ...a, credential: "q" }));
  import_strict.default.notEqual(turnFingerprint(a), turnFingerprint({ ...a, urls: ["turn:h:3479"] }));
});
(0, import_node_test.test)("\u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442 config/turn: \u043D\u0435\u0432\u0435\u0440\u043D\u0430\u044F \u0444\u043E\u0440\u043C\u0430 \u043E\u0442\u0431\u0440\u0430\u0441\u044B\u0432\u0430\u0435\u0442\u0441\u044F, \u0432\u0440\u0435\u043C\u044F \u0447\u0438\u0442\u0430\u0435\u0442\u0441\u044F", () => {
  import_strict.default.equal(parseTurnDoc(null), null);
  import_strict.default.equal(parseTurnDoc("x"), null);
  import_strict.default.equal(parseTurnDoc({ urls: "turn:h", username: "u", credential: "p" }), null);
  import_strict.default.equal(parseTurnDoc({ urls: ["turn:h"], username: 1, credential: "p" }), null);
  const d = parseTurnDoc({
    urls: ["turn:h:3478", 5, null],
    username: "u",
    credential: "p",
    updatedAt: { toMillis: () => 1234 },
    updatedBy: "uid1"
  });
  import_strict.default.deepEqual(d, {
    urls: ["turn:h:3478"],
    username: "u",
    credential: "p",
    updatedAt: 1234,
    updatedBy: "uid1"
  });
  import_strict.default.equal(parseTurnDoc({ urls: [], username: "u", credential: "p" })?.updatedAt, null);
});
(0, import_node_test.test)("\u043A\u0430\u043A\u0438\u0435 TURN \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u044E\u0442: \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430 \u0438\u0437 \u0431\u0430\u0437\u044B \u0432\u0430\u0436\u043D\u0435\u0435 \u0437\u0430\u043F\u0430\u0441\u043D\u043E\u0439, \u043F\u0440\u0438 \u043E\u0448\u0438\u0431\u043A\u0435 \u2014 \u0437\u0430\u043F\u0430\u0441\u043D\u0430\u044F", () => {
  const fallback = [{ urls: ["turn:fallback:3478"], username: "f", credential: "f" }];
  const cloud = { urls: ["turn:cloud:3478", "oops"], username: "u", credential: "p" };
  const fromCloud = resolveTurn(cloud, fallback);
  import_strict.default.equal(fromCloud.source, "cloud");
  import_strict.default.deepEqual(fromCloud.servers, [
    { urls: ["turn:cloud:3478"], username: "u", credential: "p" }
  ]);
  for (const broken of [
    null,
    void 0,
    "\u043C\u0443\u0441\u043E\u0440",
    { urls: ["oops"], username: "u", credential: "p" },
    { urls: ["turn:h"], username: "", credential: "p" },
    { urls: ["turn:h"], username: "u" }
  ]) {
    const r = resolveTurn(broken, fallback);
    import_strict.default.equal(r.source, "fallback");
    import_strict.default.deepEqual(r.servers, fallback);
  }
  import_strict.default.deepEqual(resolveTurn(null, []).servers, []);
});
(0, import_node_test.test)("\u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 TURN: \u043F\u043E\u043D\u044F\u0442\u043D\u044B\u0439 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u043F\u043E \u043A\u0430\u0436\u0434\u043E\u043C\u0443 \u0430\u0434\u0440\u0435\u0441\u0443", () => {
  const none = { errors: [], timedOut: false, relay: 0 };
  const udp = "turn:h:3478?transport=udp";
  import_strict.default.equal(classifyProbe({ ...none, url: udp, relay: 1 }).status, "ok");
  import_strict.default.equal(
    classifyProbe({ ...none, url: udp, errors: [{ code: 401, text: "Unauthorized" }] }).status,
    "auth"
  );
  import_strict.default.equal(
    classifyProbe({
      ...none,
      url: udp,
      errors: [
        { code: 701, text: "" },
        { code: 401, text: "" }
      ]
    }).status,
    "auth"
  );
  const timeout = classifyProbe({ ...none, url: udp, timedOut: true });
  import_strict.default.equal(timeout.status, "unreachable");
  import_strict.default.match(timeout.message, /UDP/);
  import_strict.default.match(
    classifyProbe({ ...none, url: "turn:h:443?transport=tcp", timedOut: true }).message,
    /TCP/
  );
  const tls = classifyProbe({ ...none, url: "turns:h:5349?transport=tcp", timedOut: true });
  import_strict.default.match(tls.message, /TLS/);
  import_strict.default.match(tls.message, /сертификат/);
  import_strict.default.equal(
    classifyProbe({ ...none, url: udp, errors: [{ code: 701, text: "" }] }).status,
    "unreachable"
  );
  import_strict.default.equal(classifyProbe({ ...none, url: udp }).status, "unreachable");
  import_strict.default.match(
    classifyProbe({ ...none, url: udp, errors: [{ code: 486, text: "" }] }).message,
    /486/
  );
  import_strict.default.match(
    classifyProbe({ ...none, url: udp, errors: [{ code: 403, text: "" }] }).message,
    /403/
  );
  import_strict.default.match(
    classifyProbe({ ...none, url: udp, errors: [{ code: 0, text: "" }] }).message,
    /Браузер/
  );
  import_strict.default.equal(
    classifyProbe({ ...none, url: udp, errors: [{ code: 500, text: "" }] }).status,
    "error"
  );
});
(0, import_node_test.test)("\u0438\u0442\u043E\u0433 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0438: \u0432\u0441\u0435 / \u0447\u0430\u0441\u0442\u044C / \u043D\u0438 \u043E\u0434\u0438\u043D", () => {
  const line = (status) => ({
    url: "u",
    status,
    message: ""
  });
  import_strict.default.equal(summarizeProbes([line("ok"), line("ok")]), "ok");
  import_strict.default.equal(summarizeProbes([line("ok"), line("unreachable")]), "partial");
  import_strict.default.equal(summarizeProbes([line("auth"), line("error")]), "fail");
  import_strict.default.equal(summarizeProbes([]), "fail");
});
var rules = (0, import_node_fs.readFileSync)("firebase/firestore.rules", "utf8");
var code = rules.replace(/\/\/.*$/gm, "");
(0, import_node_test.test)("\u043F\u0440\u0430\u0432\u0438\u043B\u0430 Firestore: \u0430\u0434\u043C\u0438\u043D, \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u0435 \u043F\u043E\u0447\u0442\u044B \u0438 \u0437\u0430\u043F\u0440\u0435\u0442 \u043D\u0430 \u043E\u0441\u0442\u0430\u043B\u044C\u043D\u044B\u0435 config/*", () => {
  import_strict.default.ok(code.includes(`'${TURN_ADMIN_EMAIL}'`), "\u0432 \u043F\u0440\u0430\u0432\u0438\u043B\u0430\u0445 \u0434\u0440\u0443\u0433\u0430\u044F \u043F\u043E\u0447\u0442\u0430 \u0441\u043E\u0437\u0434\u0430\u0442\u0435\u043B\u044F");
  import_strict.default.match(code, /request\.auth\.token\.email_verified == true/);
  import_strict.default.match(code, /match \/config\/turn \{/);
  import_strict.default.doesNotMatch(code, /match \/config\/\{/);
  import_strict.default.match(code, /allow read: if gate\(\) && \(signedIn\(\)\s*\);/);
  import_strict.default.match(
    rules,
    /allow create, update: if gate\(\) && \(isTurnAdmin\(\) && validTurnDoc\(request\.resource\.data\)\s*\);/
  );
  import_strict.default.match(code, /allow delete: if gate\(\) && \(isTurnAdmin\(\)\s*\);/);
});
(0, import_node_test.test)("\u043F\u0440\u0430\u0432\u0438\u043B\u0430 Firestore: \u0444\u043E\u0440\u043C\u0430 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430 \u0438 \u043B\u0438\u043C\u0438\u0442\u044B \u0441\u043E\u0432\u043F\u0430\u0434\u0430\u044E\u0442 \u0441 \u043A\u043B\u0438\u0435\u043D\u0442\u043E\u043C", () => {
  const fields = "['urls', 'username', 'credential', 'updatedAt', 'updatedBy']";
  import_strict.default.ok(code.includes(`hasOnly(${fields})`));
  import_strict.default.ok(code.includes(`hasAll(${fields})`));
  import_strict.default.ok(code.includes(`d.urls.size() >= 1 && d.urls.size() <= ${TURN_MAX_URLS}`));
  import_strict.default.ok(code.includes(`urls[i].size() <= ${TURN_MAX_URL_LENGTH}`));
  import_strict.default.ok(code.includes(`d.username.size() <= ${TURN_MAX_USERNAME}`));
  import_strict.default.ok(code.includes(`d.credential.size() <= ${TURN_MAX_CREDENTIAL}`));
  import_strict.default.match(code, /d\.updatedAt == request\.time/);
  import_strict.default.match(code, /d\.updatedBy == request\.auth\.uid/);
  for (let i = 0; i < TURN_MAX_URLS; i++) import_strict.default.ok(code.includes(`turnUrlOk(d.urls, ${i})`));
  import_strict.default.ok(!code.includes(`turnUrlOk(d.urls, ${TURN_MAX_URLS})`));
});
(0, import_node_test.test)("\u043F\u0440\u0430\u0432\u0438\u043B\u0430 Firestore: \u0440\u0435\u0433\u0443\u043B\u044F\u0440\u043D\u043E\u0435 \u0432\u044B\u0440\u0430\u0436\u0435\u043D\u0438\u0435 \u0430\u0434\u0440\u0435\u0441\u0430 \u043F\u0440\u0438\u043D\u0438\u043C\u0430\u0435\u0442 \u0442\u043E \u0436\u0435, \u0447\u0442\u043E \u043A\u043B\u0438\u0435\u043D\u0442", () => {
  const m = /urls\[i\]\.matches\('([^']+)'\)/.exec(rules);
  import_strict.default.ok(m, "\u0432 \u043F\u0440\u0430\u0432\u0438\u043B\u0430\u0445 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E \u0432\u044B\u0440\u0430\u0436\u0435\u043D\u0438\u0435 \u0434\u043B\u044F \u0430\u0434\u0440\u0435\u0441\u0430");
  const re = new RegExp(m[1]);
  const urls = [
    "turn:1.2.3.4",
    "turn:1.2.3.4:3478",
    "turn:1.2.3.4:3478?transport=udp",
    "turn:turn.example.com:443?transport=tcp",
    "turns:turn.example.com:5349?transport=tcp",
    "stun:stun.l.google.com:19302",
    "http://x.ru",
    "turn:host with space",
    "turn:host/path",
    "turn:host:3478?transport=sctp",
    "turn:host:3478?x=1",
    "turn:",
    "TURN:1.2.3.4",
    "turn:host:123456",
    ""
  ];
  for (const u of urls) {
    const client = turnUrlProblem(u) === null;
    import_strict.default.equal(re.test(u), client, `\u0440\u0430\u0437\u043E\u0448\u043B\u0438\u0441\u044C \u043D\u0430 \xAB${u}\xBB`);
  }
});
