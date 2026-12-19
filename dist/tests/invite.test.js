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

// tests/invite.test.ts
var import_node_test = __toESM(require("node:test"));
var import_strict = __toESM(require("node:assert/strict"));

// src/shared/invite.ts
function parseInvites(val) {
  const out = [];
  for (const [from, raw] of Object.entries(val ?? {})) {
    const v = raw;
    if (!v || typeof v.name !== "string" || !v.name) continue;
    if (v.kind !== "ask" && v.kind !== "open") continue;
    out.push({ from, name: v.name.slice(0, 20), kind: v.kind, at: Number(v.at ?? 0) });
  }
  return out.sort((a, b) => a.at - b.at);
}
function canAskToOpen(p) {
  if (!p || p.state !== "playing") return false;
  return p.where === void 0 || p.where === "single" || p.where === "menu";
}
var INVITE_TTL_MS = 10 * 6e4;
function isFresh(i, now = Date.now()) {
  return i.at === 0 || now - i.at < INVITE_TTL_MS;
}

// src/renderer/social/model.ts
function normalizeDevices(list, kind) {
  const word = kind === "audioinput" ? "\u041C\u0438\u043A\u0440\u043E\u0444\u043E\u043D" : kind === "videoinput" ? "\u041A\u0430\u043C\u0435\u0440\u0430" : "\u0414\u0438\u043D\u0430\u043C\u0438\u043A\u0438";
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const d of list) {
    if (d.kind !== kind || !d.deviceId || d.deviceId === "default" || d.deviceId === "communications")
      continue;
    if (seen.has(d.deviceId)) continue;
    seen.add(d.deviceId);
    out.push({ id: d.deviceId, label: d.label || `${word} ${out.length + 1}` });
  }
  return out;
}
function resolveDevice(saved, list) {
  return list.some((d) => d.id === saved) ? saved : "";
}

// tests/invite.test.ts
(0, import_node_test.default)("parseInvites: \u0431\u0435\u0440\u0451\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0435 \u0437\u0430\u043F\u0438\u0441\u0438 \u0438 \u0441\u043E\u0440\u0442\u0438\u0440\u0443\u0435\u0442 \u043F\u043E \u0432\u0440\u0435\u043C\u0435\u043D\u0438", () => {
  const list = parseInvites({
    b: { name: "\u0411\u043E\u0431", kind: "open", at: 20 },
    a: { name: "\u0410\u043D\u044F", kind: "ask", at: 10 },
    bad1: { name: "", kind: "ask", at: 1 },
    bad2: { name: "X", kind: "hack", at: 1 },
    bad3: null
  });
  import_strict.default.deepEqual(
    list.map((i) => [i.from, i.kind]),
    [
      ["a", "ask"],
      ["b", "open"]
    ]
  );
  import_strict.default.deepEqual(parseInvites(null), []);
});
(0, import_node_test.default)("canAskToOpen: \u0442\u043E\u043B\u044C\u043A\u043E \u0434\u043B\u044F \u0438\u0433\u0440\u0430\u044E\u0449\u0435\u0433\u043E \u0432\u043D\u0435 \u0441\u0435\u0440\u0432\u0435\u0440\u0430 \u0438 \u0432\u043D\u0435 \u043E\u0442\u043A\u0440\u044B\u0442\u043E\u0433\u043E \u043C\u0438\u0440\u0430", () => {
  import_strict.default.equal(canAskToOpen(void 0), false);
  import_strict.default.equal(canAskToOpen({ state: "online" }), false);
  import_strict.default.equal(canAskToOpen({ state: "playing" }), true);
  import_strict.default.equal(canAskToOpen({ state: "playing", where: "single" }), true);
  import_strict.default.equal(canAskToOpen({ state: "playing", where: "menu" }), true);
  import_strict.default.equal(canAskToOpen({ state: "playing", where: "server", server: "a.b" }), false);
  import_strict.default.equal(canAskToOpen({ state: "playing", where: "lan", lan: "1.2.3.4:5" }), false);
});
(0, import_node_test.default)("isFresh: \u0441\u0442\u0430\u0440\u043E\u0435 \u043F\u0440\u0438\u0433\u043B\u0430\u0448\u0435\u043D\u0438\u0435 \u0441\u0447\u0438\u0442\u0430\u0435\u0442\u0441\u044F \u0437\u0430\u0431\u044B\u0442\u044B\u043C", () => {
  const now = 1e6;
  import_strict.default.equal(isFresh({ from: "a", name: "A", kind: "ask", at: now - 1e3 }, now), true);
  import_strict.default.equal(
    isFresh({ from: "a", name: "A", kind: "ask", at: now - INVITE_TTL_MS - 1 }, now),
    false
  );
  import_strict.default.equal(isFresh({ from: "a", name: "A", kind: "ask", at: 0 }, now), true);
});
(0, import_node_test.default)("\u043A\u0430\u043C\u0435\u0440\u044B: \u0441\u043F\u0438\u0441\u043E\u043A \u0431\u0435\u0437 \u0434\u0443\u0431\u043B\u0435\u0439 \u0438 \u043F\u0443\u0441\u0442\u044B\u0445 id, \u0431\u0435\u0437\u044B\u043C\u044F\u043D\u043D\u044B\u0435 \u043F\u043E\u043B\u0443\u0447\u0430\u044E\u0442 \u043F\u043E\u0434\u043F\u0438\u0441\u044C", () => {
  const cams = normalizeDevices(
    [
      { deviceId: "c1", label: "HD Webcam", kind: "videoinput" },
      { deviceId: "c1", label: "HD Webcam", kind: "videoinput" },
      { deviceId: "", label: "", kind: "videoinput" },
      { deviceId: "c2", label: "", kind: "videoinput" },
      { deviceId: "m1", label: "Mic", kind: "audioinput" }
    ],
    "videoinput"
  );
  import_strict.default.deepEqual(cams, [
    { id: "c1", label: "HD Webcam" },
    { id: "c2", label: "\u041A\u0430\u043C\u0435\u0440\u0430 2" }
  ]);
  import_strict.default.equal(resolveDevice("c2", cams), "c2");
  import_strict.default.equal(resolveDevice("gone", cams), "");
});
