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

// tests/skins.test.ts
var import_strict = __toESM(require("node:assert/strict"));
var import_node_test = __toESM(require("node:test"));
var import_node_zlib = __toESM(require("node:zlib"));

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
function parseMc(v) {
  return /^\d+(\.\d+){1,3}$/.test(v) ? v.split(".").map(Number) : null;
}
function cmpMc(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d;
  }
  return 0;
}
function nearestLower(mc, have) {
  const target = parseMc(mc);
  if (!target) return null;
  const same = (v) => v[0] === target[0] && (target[0] !== 1 || v[1] === target[1]);
  let best = null;
  for (const s of new Set(have)) {
    const v = parseMc(s);
    if (!v || !same(v) || cmpMc(v, target) > 0) continue;
    if (!best || cmpMc(v, best.v) > 0) best = { s, v };
  }
  return best?.s ?? null;
}

// tests/skins.test.ts
function png(w, h) {
  const crc = (b) => {
    let c = ~0;
    for (const x of b) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = c >>> 1 ^ 3988292384 & -(c & 1);
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(1);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", import_node_zlib.default.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0))
  ]).toString("base64");
}
(0, import_node_test.default)("\u0441\u043A\u0438\u043D: \u043F\u0440\u0438\u043D\u0438\u043C\u0430\u0435\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E PNG 64\xD764 \u0438\u043B\u0438 64\xD732", () => {
  import_strict.default.ok(parseSkinPng(png(64, 64)));
  import_strict.default.ok(parseSkinPng(png(64, 32)));
  import_strict.default.equal(parseSkinPng(png(3e4, 3e4)), null);
  import_strict.default.equal(parseSkinPng(png(128, 128)), null);
  import_strict.default.equal(parseSkinPng("\u043D\u0435 png"), null);
  import_strict.default.equal(parseSkinPng(void 0), null);
  import_strict.default.equal(parseSkinPng(Buffer.from("GIF89a".repeat(20)).toString("base64")), null);
});
(0, import_node_test.default)("\u0437\u0430\u0433\u043E\u043B\u043E\u0432\u043E\u043A PNG \u0432 \u043F\u0440\u0430\u0432\u0438\u043B\u0430\u0445 \u0431\u0430\u0437\u044B \u0441\u043E\u0432\u043F\u0430\u0434\u0430\u0435\u0442 \u0441 \u043D\u0430\u0441\u0442\u043E\u044F\u0449\u0438\u043C PNG", () => {
  const rules = JSON.parse(
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("node:fs").readFileSync("firebase/database.rules.json", "utf8")
  );
  const v = rules.rules.skins.$name.png[".validate"];
  for (const h of [64, 32]) {
    const head = png(64, h).slice(0, 32);
    import_strict.default.ok(v.includes(head), `\u0432 \u043F\u0440\u0430\u0432\u0438\u043B\u0430\u0445 \u043D\u0435\u0442 \u0437\u0430\u0433\u043E\u043B\u043E\u0432\u043A\u0430 64\xD7${h}`);
  }
});
(0, import_node_test.default)("\u043C\u043E\u0434 \u0441\u043A\u0438\u043D\u043E\u0432: \u0431\u043B\u0438\u0436\u0430\u0439\u0448\u0430\u044F \u043F\u0440\u043E\u0448\u043B\u0430\u044F \u0432\u0435\u0440\u0441\u0438\u044F \u0432 \u0442\u043E\u043C \u0436\u0435 \u043F\u043E\u043A\u043E\u043B\u0435\u043D\u0438\u0438", () => {
  import_strict.default.deepEqual(parseMc("1.21.4"), [1, 21, 4]);
  import_strict.default.equal(parseMc("24w14a"), null);
  const have = ["1.21.1", "1.21.8", "1.20.6", "26.3", "26.1"];
  import_strict.default.equal(nearestLower("1.21.9", have), "1.21.8");
  import_strict.default.equal(nearestLower("1.21.4", have), "1.21.1");
  import_strict.default.equal(nearestLower("26.4", have), "26.3");
  import_strict.default.equal(nearestLower("1.19.4", have), null);
  import_strict.default.equal(nearestLower("1.20.2", ["1.21.1"]), null);
});
