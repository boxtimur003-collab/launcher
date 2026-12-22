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

// tests/commits.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));

// src/main/commits.ts
function markCommits(raw, builtSha) {
  return raw.map((c) => {
    const [title = "", ...rest] = c.commit.message.split("\n");
    return {
      sha: c.sha,
      title,
      body: rest.join("\n").trim(),
      author: c.commit.author?.name ?? "",
      date: c.commit.author?.date ?? "",
      url: c.html_url,
      current: c.sha === builtSha
    };
  });
}
function isNewerVersion(a, b) {
  return a.localeCompare(b, "en", { numeric: true }) > 0;
}

// tests/commits.test.ts
(0, import_node_test.test)("\u043A\u043E\u043C\u043C\u0438\u0442\u044B: \u0437\u0430\u0433\u043E\u043B\u043E\u0432\u043E\u043A, \u043E\u043F\u0438\u0441\u0430\u043D\u0438\u0435 \u0438 \u043E\u0442\u043C\u0435\u0442\u043A\u0430 \u0443\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u043D\u043E\u0433\u043E", () => {
  const make = (sha, message) => ({
    sha,
    html_url: "u",
    commit: { message, author: null }
  });
  const list = markCommits([make("b", "\u043D\u043E\u0432\u043E\u0435\n\n\u043F\u043E\u0434\u0440\u043E\u0431\u043D\u043E\u0441\u0442\u0438"), make("a", "\u0441\u0442\u0430\u0440\u043E\u0435")], "a");
  import_strict.default.equal(list[0]?.title, "\u043D\u043E\u0432\u043E\u0435");
  import_strict.default.equal(list[0]?.body, "\u043F\u043E\u0434\u0440\u043E\u0431\u043D\u043E\u0441\u0442\u0438");
  import_strict.default.deepEqual(
    list.map((c) => c.current),
    [false, true]
  );
});
(0, import_node_test.test)("\u0432\u0435\u0440\u0441\u0438\u0438 \u0441\u0440\u0430\u0432\u043D\u0438\u0432\u0430\u044E\u0442\u0441\u044F \u043A\u0430\u043A \u0447\u0438\u0441\u043B\u0430", () => {
  import_strict.default.ok(isNewerVersion("1.4.10", "1.4.9"));
  import_strict.default.ok(!isNewerVersion("1.4.9", "1.4.9"));
});
