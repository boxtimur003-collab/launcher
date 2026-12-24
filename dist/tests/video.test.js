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

// tests/video.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));
var import_node_fs = require("node:fs");

// web/assets/cinema-core.js
function parseVideo(link) {
  let u;
  try {
    u = new URL(link.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const host = u.hostname.replace(/^(www\.|m\.)/, "");
  let id;
  if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
  if (host === "youtube.com") id = u.pathname === "/watch" ? u.searchParams.get("v") : u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})(?:\/|$)/)?.[1];
  if (id && /^[\w-]{11}$/.test(id)) return { kind: "youtube", src: `https://www.youtube.com/embed/${id}?enablejsapi=1&playsinline=1` };
  if (host === "rutube.ru") {
    const m = u.pathname.match(/^\/(?:video|shorts|live\/video|play\/embed)\/(?:private\/)?(\w+)(?:\/|$)/);
    if (m) {
      const p = u.searchParams.get("p");
      return { kind: "rutube", src: `https://rutube.ru/play/embed/${m[1]}${p && /^[\w-]+$/.test(p) ? "?p=" + p : ""}` };
    }
  }
  if (host === "vk.com" || host === "vk.ru" || host === "vkvideo.ru" || host === "vkvideo.com") {
    const m = (u.searchParams.get("z") || u.pathname).match(/(?:^|\/)(?:video|clip)(-?\d+)_(\d+)(?:[/?#]|$)/);
    const oid = m?.[1] || (u.pathname === "/video_ext.php" ? u.searchParams.get("oid") : null);
    const vid = m?.[2] || (u.pathname === "/video_ext.php" ? u.searchParams.get("id") : null);
    if (oid && vid && /^-?\d+$/.test(oid) && /^\d+$/.test(vid)) {
      const p = new URLSearchParams({ oid, id: vid });
      const hash = u.searchParams.get("hash");
      if (hash && /^[a-zA-Z0-9_-]+$/.test(hash)) p.set("hash", hash);
      return { kind: "vk", src: "https://timurcall.web.app/vk-player.html?" + p };
    }
  }
  if (host === "reddit.com") {
    const m = u.pathname.match(/^(\/r\/\w+\/comments\/[\w/%-]+)/);
    if (m) return { kind: "reddit", src: "https://embed.reddit.com" + m[1] };
  }
  if (/\.(mp4|webm)$/i.test(u.pathname)) return { kind: "file", src: u.href };
  return null;
}

// tests/video.test.ts
(0, import_node_test.test)("\u043A\u0438\u043D\u043E\u0437\u0430\u043B: \u0440\u0430\u0437\u0431\u043E\u0440 \u0441\u0441\u044B\u043B\u043E\u043A", () => {
  import_strict.default.equal(parseVideo("https://youtu.be/dQw4w9WgXcQ")?.kind, "youtube");
  import_strict.default.equal(parseVideo("https://rutube.ru/video/abc123/")?.kind, "rutube");
  import_strict.default.equal(parseVideo("https://site.ru/a.mp4")?.kind, "file");
  import_strict.default.equal(parseVideo("javascript:alert(1)"), null);
});
(0, import_node_test.test)("\u043F\u0440\u0430\u0432\u0438\u043B\u0430 Firestore: \u0441\u0442\u0440\u043E\u043A\u0438 \u043D\u0435 \u0440\u0430\u0437\u043E\u0440\u0432\u0430\u043D\u044B \u0438 \u0441\u043A\u043E\u0431\u043A\u0438 \u0441\u0445\u043E\u0434\u044F\u0442\u0441\u044F", () => {
  const code = (0, import_node_fs.readFileSync)("firebase/firestore.rules", "utf8").split(/\r?\n/).map((line) => line.replace(/'[^']*'|\/\/.*$/g, "")).join("\n");
  import_strict.default.ok(!code.includes("'"), "\u0435\u0441\u0442\u044C \u043D\u0435\u0437\u0430\u043A\u0440\u044B\u0442\u0430\u044F \u0441\u0442\u0440\u043E\u043A\u0430");
  for (const [open, close] of ["()", "{}", "[]"]) {
    import_strict.default.equal(code.split(open).length, code.split(close).length, open);
  }
});
