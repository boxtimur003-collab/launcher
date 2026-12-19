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

// tests/freshstart.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));
var import_node_fs2 = __toESM(require("node:fs"));
var import_node_os = __toESM(require("node:os"));
var import_node_path2 = __toESM(require("node:path"));

// src/main/freshStart.ts
var import_node_fs = __toESM(require("node:fs"));
var import_node_path = __toESM(require("node:path"));
function freshStart(dataDir, build) {
  const marker = import_node_path.default.join(dataDir, "last-build");
  const db = import_node_path.default.join(dataDir, "IndexedDB");
  const trash = `${db}.old`;
  const opts = { recursive: true, force: true, maxRetries: 5, retryDelay: 200 };
  try {
    if (import_node_fs.default.existsSync(marker) && import_node_fs.default.readFileSync(marker, "utf8") === build) return "same";
    import_node_fs.default.rmSync(trash, opts);
    if (import_node_fs.default.existsSync(db)) import_node_fs.default.renameSync(db, trash);
    import_node_fs.default.writeFileSync(marker, build);
  } catch {
    return "failed";
  }
  try {
    import_node_fs.default.rmSync(trash, opts);
  } catch {
  }
  return "cleared";
}

// tests/freshstart.test.ts
(0, import_node_test.test)("\u043F\u043E\u0441\u043B\u0435 \u043E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u044F \u0443\u0434\u0430\u043B\u044F\u0435\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E IndexedDB, \u043E\u0434\u0438\u043D \u0440\u0430\u0437", () => {
  const dir = import_node_fs2.default.mkdtempSync(import_node_path2.default.join(import_node_os.default.tmpdir(), "fresh-"));
  const db = import_node_path2.default.join(dir, "IndexedDB");
  const world = import_node_path2.default.join(dir, "instances", "world.dat");
  import_node_fs2.default.mkdirSync(db);
  import_node_fs2.default.mkdirSync(import_node_path2.default.dirname(world));
  import_node_fs2.default.writeFileSync(world, "x");
  import_strict.default.equal(freshStart(dir, "1.0.0 a"), "cleared");
  import_strict.default.equal(import_node_fs2.default.existsSync(db), false);
  import_strict.default.equal(import_node_fs2.default.existsSync(world), true);
  import_node_fs2.default.mkdirSync(db);
  import_strict.default.equal(freshStart(dir, "1.0.0 a"), "same");
  import_strict.default.equal(import_node_fs2.default.existsSync(db), true);
  import_strict.default.equal(freshStart(dir, "1.0.1 b"), "cleared");
  import_strict.default.equal(import_node_fs2.default.existsSync(db), false);
  import_node_fs2.default.rmSync(dir, { recursive: true, force: true });
});
