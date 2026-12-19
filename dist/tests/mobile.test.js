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

// tests/mobile.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));

// src/mobile/version.ts
function isNewer(a, b) {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d > 0;
  }
  return false;
}

// src/mobile/clock.ts
var two = (n) => String(n).padStart(2, "0");
function clockText(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor(s % 3600 / 60);
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`;
}

// tests/mobile.test.ts
(0, import_node_test.test)("APK: \u0441\u0440\u0430\u0432\u043D\u0435\u043D\u0438\u0435 \u0432\u0435\u0440\u0441\u0438\u0439 \u043F\u043E \u0447\u0438\u0441\u043B\u0430\u043C", () => {
  import_strict.default.ok(isNewer("1.14.20", "1.14.3"));
  import_strict.default.ok(isNewer("1.15.1", "1.14.99"));
  import_strict.default.ok(!isNewer("1.14.3", "1.14.3"));
  import_strict.default.ok(!isNewer("1.13.9", "1.14.0"));
});
(0, import_node_test.test)("\u044D\u043A\u0440\u0430\u043D \u0437\u0432\u043E\u043D\u043A\u0430: \u0432\u0440\u0435\u043C\u044F \u0440\u0430\u0437\u0433\u043E\u0432\u043E\u0440\u0430", () => {
  import_strict.default.equal(clockText(0), "00:00");
  import_strict.default.equal(clockText(65), "01:05");
  import_strict.default.equal(clockText(3599), "59:59");
  import_strict.default.equal(clockText(3665), "1:01:05");
  import_strict.default.equal(clockText(-4), "00:00");
});
