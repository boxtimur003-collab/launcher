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

// tests/groupadmin.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));

// src/renderer/social/model.ts
function parseMissed(val) {
  return Object.entries(val ?? {}).map(([from, v]) => {
    const m = v;
    return { from, name: String(m.name ?? "?"), at: Number(m.at ?? 0) };
  }).sort((a, b) => b.at - a.at);
}
var ADMIN_PERMS = ["info", "channels", "delete", "kick", "invite"];
var DEFAULT_GROUP_SETTINGS = { membersInvite: true, membersSend: true };
function parseAdmins(val) {
  return Object.entries(val ?? {}).map(([uid, v]) => {
    const a = v ?? {};
    const perms2 = Object.fromEntries(ADMIN_PERMS.map((p) => [p, a[p] === true]));
    return { uid, title: String(a["title"] ?? ""), perms: perms2 };
  }).sort((a, b) => a.uid.localeCompare(b.uid));
}
function can(g, uid, perm) {
  if (!uid) return false;
  if (g.owner === uid) return true;
  return g.admins.find((a) => a.uid === uid)?.perms[perm] === true;
}
function canInvite(g, uid) {
  return can(g, uid, "invite") || g.settings.membersInvite && Boolean(uid);
}
function canKick(g, uid, target) {
  if (!uid || target === uid || target === g.owner) return false;
  if (g.owner === uid) return true;
  return can(g, uid, "kick") && !g.admins.some((a) => a.uid === target);
}

// tests/groupadmin.test.ts
var perms = (o) => ({
  info: false,
  channels: false,
  delete: false,
  kick: false,
  invite: false,
  ...o
});
var group = (over = {}) => ({
  id: "g",
  name: "G",
  owner: "o",
  admins: [
    { uid: "a", title: "", perms: perms({ kick: true, invite: true }) },
    { uid: "b", title: "\u041F\u043E\u043C\u043E\u0449\u043D\u0438\u043A", perms: perms({}) }
  ],
  settings: DEFAULT_GROUP_SETTINGS,
  channels: [],
  members: [],
  voice: {},
  ...over
});
(0, import_node_test.test)("\u043F\u0440\u0430\u0432\u0430: \u0432\u043B\u0430\u0434\u0435\u043B\u0435\u0446 \u0432\u0441\u0451, \u0430\u0434\u043C\u0438\u043D \u0442\u043E\u043B\u044C\u043A\u043E \u0432\u043A\u043B\u044E\u0447\u0451\u043D\u043D\u043E\u0435", () => {
  const g = group();
  import_strict.default.equal(can(g, "o", "info"), true);
  import_strict.default.equal(can(g, "a", "kick"), true);
  import_strict.default.equal(can(g, "a", "channels"), false);
  import_strict.default.equal(can(g, "x", "kick"), false);
  import_strict.default.equal(can(g, null, "kick"), false);
});
(0, import_node_test.test)("\u0438\u0441\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435: \u0430\u0434\u043C\u0438\u043D \u043D\u0435 \u0442\u0440\u043E\u0433\u0430\u0435\u0442 \u0432\u043B\u0430\u0434\u0435\u043B\u044C\u0446\u0430 \u0438 \u0434\u0440\u0443\u0433\u0438\u0445 \u0430\u0434\u043C\u0438\u043D\u043E\u0432", () => {
  const g = group();
  import_strict.default.equal(canKick(g, "o", "a"), true);
  import_strict.default.equal(canKick(g, "a", "m"), true);
  import_strict.default.equal(canKick(g, "a", "b"), false);
  import_strict.default.equal(canKick(g, "a", "o"), false);
  import_strict.default.equal(canKick(g, "b", "m"), false);
  import_strict.default.equal(canKick(g, "o", "o"), false);
});
(0, import_node_test.test)("\u043F\u0440\u0438\u0433\u043B\u0430\u0448\u0435\u043D\u0438\u044F \u0437\u0430\u0432\u0438\u0441\u044F\u0442 \u043E\u0442 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0433\u0440\u0443\u043F\u043F\u044B", () => {
  import_strict.default.equal(canInvite(group(), "m"), true);
  const closed = group({ settings: { membersInvite: false, membersSend: true } });
  import_strict.default.equal(canInvite(closed, "m"), false);
  import_strict.default.equal(canInvite(closed, "a"), true);
});
(0, import_node_test.test)("\u0440\u0430\u0437\u0431\u043E\u0440 \u0430\u0434\u043C\u0438\u043D\u043E\u0432 \u0438 \u043F\u0440\u043E\u043F\u0443\u0449\u0435\u043D\u043D\u044B\u0445 \u0437\u0432\u043E\u043D\u043A\u043E\u0432", () => {
  const a = parseAdmins({ u1: { info: true, title: "\u0411\u043E\u0441\u0441" }, u2: {} });
  import_strict.default.equal(a[0].perms.info, true);
  import_strict.default.equal(a[0].perms.kick, false);
  import_strict.default.equal(a[0].title, "\u0411\u043E\u0441\u0441");
  const m = parseMissed({ x: { name: "X", at: 5 }, y: { name: "Y", at: 9 } });
  import_strict.default.deepEqual(
    m.map((c) => c.from),
    ["y", "x"]
  );
});
