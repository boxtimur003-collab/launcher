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

// tests/capes.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));

// src/main/skins-core.ts
var MAX_B64 = 3e4;
var PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function parseSkinPng(b64) {
  if (typeof b64 !== "string" || b64.length < 44 || b64.length > MAX_B64) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  const buf = Buffer.from(b64, "base64");
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;
  if (buf.readUInt32BE(8) !== 13 || buf.toString("latin1", 12, 16) !== "IHDR") return null;
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  return w === 64 && (h === 64 || h === 32) ? buf : null;
}
function parseCapePng(b64) {
  const buf = parseSkinPng(b64);
  return buf && buf.readUInt32BE(20) === 32 ? buf : null;
}
function pickCape(own, legacy, name) {
  const mine = parseCapePng(own);
  if (mine) return mine;
  const old = legacy?.owner;
  if (old && typeof old.nick === "string" && old.nick.toLowerCase() === name) {
    return parseCapePng(old.png);
  }
  return null;
}

// tests/capes.test.ts
function png(w, h) {
  const b = Buffer.alloc(40);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "latin1");
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b.toString("base64");
}
(0, import_node_test.test)("\u043F\u043B\u0430\u0449: \u043F\u043E\u0434\u0445\u043E\u0434\u0438\u0442 \u0442\u043E\u043B\u044C\u043A\u043E 64\xD732", () => {
  import_strict.default.ok(parseCapePng(png(64, 32)));
  import_strict.default.equal(parseCapePng(png(64, 64)), null);
  import_strict.default.equal(parseCapePng("\u043C\u0443\u0441\u043E\u0440"), null);
});
(0, import_node_test.test)("\u043F\u043B\u0430\u0449: \u0441\u0432\u043E\u0439 \u0438\u0437 \u0441\u043A\u0438\u043D\u0430, \u0443 \u0441\u043E\u0437\u0434\u0430\u0442\u0435\u043B\u044F \u0435\u0449\u0451 \u043F\u0440\u0435\u0436\u043D\u0438\u0439 \u043B\u0438\u0447\u043D\u044B\u0439, \u043E\u0431\u0449\u0435\u0433\u043E \u043D\u0435\u0442", () => {
  const legacy = { owner: { nick: "Boss_1", png: png(64, 32) } };
  import_strict.default.ok(pickCape(png(64, 32), null, "someone"));
  import_strict.default.ok(pickCape(null, legacy, "boss_1"));
  import_strict.default.equal(pickCape(null, legacy, "someone"), null);
  import_strict.default.equal(pickCape(png(64, 64), null, "someone"), null);
  import_strict.default.equal(pickCape(null, null, "someone"), null);
});
