"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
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

// src/shared/styles.ts
function isStyleName(v) {
  return typeof v === "string" && STYLES.some((s) => s.id === v);
}
var STYLES;
var init_styles = __esm({
  "src/shared/styles.ts"() {
    "use strict";
    STYLES = [
      { id: "classic", label: "\u041A\u043B\u0430\u0441\u0441\u0438\u043A\u0430", swatch: "linear-gradient(135deg,#1c1c22,#e8a33d)", fx: null },
      {
        id: "neon",
        label: "\u041D\u0435\u043E\u043D\u043E\u0432\u044B\u0439",
        swatch: "linear-gradient(135deg,#1b1040,#7c4dff 60%,#29b6ff)",
        fx: null
      },
      {
        id: "glass",
        label: "\u0421\u0442\u0435\u043A\u043B\u044F\u043D\u043D\u044B\u0439",
        swatch: "linear-gradient(135deg,#8f7aa8,#3d4a6b 60%,#c9a6d8)",
        fx: null
      },
      {
        id: "cyber",
        label: "\u041A\u0438\u0431\u0435\u0440\u043F\u0430\u043D\u043A",
        swatch: "linear-gradient(135deg,#1a0824,#ff2e88 55%,#19e6ff)",
        fx: null
      },
      {
        id: "autumn",
        label: "\u041E\u0441\u0435\u043D\u043D\u0438\u0439",
        swatch: "linear-gradient(135deg,#2a170a,#e8762b 60%,#ffb84d)",
        fx: "leaves"
      },
      {
        id: "matrix",
        label: "\u041C\u0430\u0442\u0440\u0438\u0446\u0430",
        swatch: "linear-gradient(135deg,#031007,#0b8f3a 60%,#43ff7a)",
        fx: "matrix"
      },
      {
        id: "winter",
        label: "\u0417\u0438\u043C\u043D\u0438\u0439",
        swatch: "linear-gradient(135deg,#0d1b36,#4a79c8 60%,#cfe6ff)",
        fx: "snow"
      },
      {
        id: "anime",
        label: "\u0410\u043D\u0438\u043C\u0435",
        swatch: "linear-gradient(135deg,#2a1840,#b07be0 60%,#ffc2e6)",
        fx: "petals"
      },
      {
        id: "minimal",
        label: "\u041C\u0438\u043D\u0438\u043C\u0430\u043B\u0438\u0437\u043C",
        swatch: "linear-gradient(135deg,#0e0e0e,#2a2a2a 60%,#ff9a2e)",
        fx: null
      },
      {
        id: "bubbles",
        label: "\u041F\u0443\u0437\u044B\u0440\u0438",
        swatch: "linear-gradient(135deg,#10263a,#4c87a9 55%,#c9b3ff)",
        fx: "bubbles"
      },
      {
        id: "gradient",
        label: "\u0413\u0440\u0430\u0434\u0438\u0435\u043D\u0442\u043D\u044B\u0439",
        swatch: "linear-gradient(135deg,#3a2a6b,#d7647f 60%,#ffb36b)",
        fx: null
      }
    ];
  }
});

// src/shared/owner.ts
var owner_exports = {};
__export(owner_exports, {
  ANNOUNCE_MAX: () => ANNOUNCE_MAX,
  ANNOUNCE_TTL_MS: () => ANNOUNCE_TTL_MS,
  EVENT_KINDS: () => EVENT_KINDS,
  EVENT_LABEL: () => EVENT_LABEL,
  EVENT_TTL_MS: () => EVENT_TTL_MS,
  NICK_ANIMS: () => NICK_ANIMS,
  NICK_ANIM_LABEL: () => NICK_ANIM_LABEL,
  THEME_MAX_MS: () => THEME_MAX_MS,
  TITLE_MAX: () => TITLE_MAX,
  cleanTitle: () => cleanTitle,
  emptyOwner: () => emptyOwner,
  isAnnounceFresh: () => isAnnounceFresh,
  isEventFresh: () => isEventFresh,
  isEventKind: () => isEventKind,
  isThemeActive: () => isThemeActive,
  parseNickStyle: () => parseNickStyle,
  parseNickStyles: () => parseNickStyles,
  parseOwner: () => parseOwner
});
function cleanTitle(raw) {
  return raw.replace(/\s+/g, " ").trim().slice(0, TITLE_MAX);
}
function isEventKind(v) {
  return typeof v === "string" && EVENT_KINDS.includes(v);
}
function parseNickStyle(val) {
  const n = val;
  if (!n || typeof n.color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(n.color)) return null;
  const anim = NICK_ANIMS.includes(n.anim) ? n.anim : "none";
  return { color: n.color, anim };
}
function parseNickStyles(val) {
  const out = {};
  if (!val || typeof val !== "object") return out;
  for (const [uid, raw] of Object.entries(val)) {
    const st = parseNickStyle(raw);
    if (st) out[uid] = st;
  }
  return out;
}
function parseOwner(val) {
  const out = emptyOwner();
  if (!val || typeof val !== "object") return out;
  const v = val;
  if (typeof v["uid"] === "string" && v["uid"]) out.uid = v["uid"];
  if (v["titles"] && typeof v["titles"] === "object") {
    for (const [uid, t2] of Object.entries(v["titles"])) {
      if (typeof t2 !== "string") continue;
      const title = cleanTitle(t2);
      if (title) out.titles[uid] = title;
    }
  }
  const a = v["announce"];
  if (a && typeof a.text === "string" && a.text.trim() && Number.isFinite(Number(a.at))) {
    out.announce = { text: a.text.slice(0, ANNOUNCE_MAX), at: Number(a.at) };
  }
  const e = v["event"];
  if (e && isEventKind(e.kind) && Number.isFinite(Number(e.at))) {
    out.event = { kind: e.kind, at: Number(e.at) };
  }
  out.nickStyle = parseNickStyle(v["nickStyle"]);
  const t = v["theme"];
  if (t && isStyleName(t.style) && Number.isFinite(Number(t.until)) && Number.isFinite(Number(t.at))) {
    out.theme = { style: t.style, until: Number(t.until), at: Number(t.at) };
  }
  return out;
}
function isThemeActive(t, now, offset = 0) {
  return now + offset < t.until;
}
function isEventFresh(e, now, offset = 0) {
  const age = now + offset - e.at;
  return age > -5e3 && age < EVENT_TTL_MS;
}
function isAnnounceFresh(a, now, offset = 0) {
  return now + offset - a.at < ANNOUNCE_TTL_MS;
}
var TITLE_MAX, ANNOUNCE_MAX, EVENT_TTL_MS, ANNOUNCE_TTL_MS, NICK_ANIMS, NICK_ANIM_LABEL, THEME_MAX_MS, EVENT_KINDS, EVENT_LABEL, emptyOwner;
var init_owner = __esm({
  "src/shared/owner.ts"() {
    "use strict";
    init_styles();
    TITLE_MAX = 24;
    ANNOUNCE_MAX = 200;
    EVENT_TTL_MS = 3e4;
    ANNOUNCE_TTL_MS = 7 * 24 * 36e5;
    NICK_ANIMS = ["none", "rainbow", "pulse", "glow", "shimmer"];
    NICK_ANIM_LABEL = {
      none: "\u0411\u0435\u0437 \u0430\u043D\u0438\u043C\u0430\u0446\u0438\u0438",
      rainbow: "\u0420\u0430\u0434\u0443\u0433\u0430",
      pulse: "\u041F\u0443\u043B\u044C\u0441",
      glow: "\u0421\u0432\u0435\u0447\u0435\u043D\u0438\u0435",
      shimmer: "\u0411\u043B\u0438\u043A"
    };
    THEME_MAX_MS = 3 * 24 * 36e5;
    EVENT_KINDS = ["creeper", "confetti", "diamonds", "snow", "tnt"];
    EVENT_LABEL = {
      creeper: "\u041A\u0440\u0438\u043F\u0435\u0440",
      confetti: "\u041A\u043E\u043D\u0444\u0435\u0442\u0442\u0438",
      diamonds: "\u0410\u043B\u043C\u0430\u0437\u043D\u044B\u0439 \u0434\u043E\u0436\u0434\u044C",
      snow: "\u0421\u043D\u0435\u0433\u043E\u043F\u0430\u0434",
      tnt: "\u0414\u0438\u043D\u0430\u043C\u0438\u0442"
    };
    emptyOwner = () => ({
      uid: null,
      titles: {},
      announce: null,
      event: null,
      nickStyle: null,
      theme: null
    });
  }
});

// tests/owner.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));
init_owner();

// src/shared/stats.ts
function sumSeconds(users) {
  let t = 0;
  for (const u of Object.values(users)) {
    const s = Number(u?.seconds);
    if (Number.isFinite(s) && s > 0) t += s;
  }
  return t;
}
function formatHours(seconds) {
  if (seconds < 3600) return `${Math.floor(seconds / 60)} \u043C\u0438\u043D`;
  const h = seconds / 3600;
  const text = h < 100 ? h.toFixed(1).replace(".", ",").replace(/,0$/, "") : Math.round(h).toLocaleString("ru-RU");
  return `${text} \u0447`;
}
function formatDuration(ms) {
  const m = Math.max(0, Math.round(ms / 6e4));
  return m < 60 ? `${m} \u043C\u0438\u043D` : `${Math.floor(m / 60)} \u0447 ${m % 60} \u043C\u0438\u043D`;
}

// tests/owner.test.ts
(0, import_node_test.test)("\u0432\u043B\u0430\u0434\u0435\u043B\u0435\u0446: \u043A\u0440\u0438\u0432\u044B\u0435 \u0437\u0430\u043F\u0438\u0441\u0438 \u043E\u0442\u0431\u0440\u0430\u0441\u044B\u0432\u0430\u044E\u0442\u0441\u044F", () => {
  const o = parseOwner({
    uid: "abc",
    titles: { a: "\u0413\u043B\u0430\u0432\u043D\u044B\u0439 \u0441\u0442\u0440\u043E\u0438\u0442\u0435\u043B\u044C", b: 5, c: "   " },
    announce: { text: "   ", at: 1 },
    event: { kind: "format-disk", at: 1 }
  });
  import_strict.default.equal(o.uid, "abc");
  import_strict.default.deepEqual(o.titles, { a: "\u0413\u043B\u0430\u0432\u043D\u044B\u0439 \u0441\u0442\u0440\u043E\u0438\u0442\u0435\u043B\u044C" });
  import_strict.default.equal(o.announce, null);
  import_strict.default.equal(o.event, null);
});
(0, import_node_test.test)("\u0432\u043B\u0430\u0434\u0435\u043B\u0435\u0446: \u043D\u043E\u0440\u043C\u0430\u043B\u044C\u043D\u044B\u0435 \u043E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u0435 \u0438 \u0441\u043E\u0431\u044B\u0442\u0438\u0435 \u0447\u0438\u0442\u0430\u044E\u0442\u0441\u044F", () => {
  const o = parseOwner({
    announce: { text: "\u0421\u0435\u0440\u0432\u0435\u0440 \u0437\u0430\u0432\u0442\u0440\u0430", at: 10 },
    event: { kind: "creeper", at: 20 }
  });
  import_strict.default.deepEqual(o.announce, { text: "\u0421\u0435\u0440\u0432\u0435\u0440 \u0437\u0430\u0432\u0442\u0440\u0430", at: 10 });
  import_strict.default.deepEqual(o.event, { kind: "creeper", at: 20 });
  import_strict.default.deepEqual(parseOwner(null).titles, {});
});
(0, import_node_test.test)("\u0432\u043B\u0430\u0434\u0435\u043B\u0435\u0446: \u0442\u0438\u0442\u0443\u043B \u0447\u0438\u0441\u0442\u0438\u0442\u0441\u044F \u0438 \u0440\u0435\u0436\u0435\u0442\u0441\u044F", () => {
  import_strict.default.equal(cleanTitle("  \u041A\u0440\u0438\u043F\u0435\u0440 \n  \u0434\u0440\u0443\u0433 "), "\u041A\u0440\u0438\u043F\u0435\u0440 \u0434\u0440\u0443\u0433");
  import_strict.default.equal(cleanTitle("x".repeat(100)).length, 24);
});
(0, import_node_test.test)("\u0432\u043B\u0430\u0434\u0435\u043B\u0435\u0446: \u0441\u0442\u0430\u0440\u043E\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0435 \u043D\u0435 \u043F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u0435\u043C, \u043F\u043E\u043F\u0440\u0430\u0432\u043A\u0430 \u0447\u0430\u0441\u043E\u0432 \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u0442\u0441\u044F", () => {
  const e = { kind: "creeper", at: 1e6 };
  import_strict.default.equal(isEventFresh(e, 101e4), true);
  import_strict.default.equal(isEventFresh(e, 11e5), false);
  import_strict.default.equal(isEventFresh(e, 11e5, -8e4), true);
  import_strict.default.equal(isAnnounceFresh({ text: "x", at: 0 }, 8 * 24 * 36e5), false);
});
(0, import_node_test.test)("\u0432\u043B\u0430\u0434\u0435\u043B\u0435\u0446: \u0441\u0442\u0438\u043B\u044C \u043D\u0438\u043A\u0430 \u0438 \u0442\u0435\u043C\u0430 \u0447\u0438\u0442\u0430\u044E\u0442\u0441\u044F, \u043C\u0443\u0441\u043E\u0440 \u043E\u0442\u0431\u0440\u0430\u0441\u044B\u0432\u0430\u0435\u0442\u0441\u044F", () => {
  const o = parseOwner({
    nickStyle: { color: "#ffcc00", anim: "rainbow" },
    theme: { style: "matrix", until: 5e3, at: 1e3 }
  });
  import_strict.default.deepEqual(o.nickStyle, { color: "#ffcc00", anim: "rainbow" });
  import_strict.default.deepEqual(o.theme, { style: "matrix", until: 5e3, at: 1e3 });
  const bad = parseOwner({
    nickStyle: { color: "red", anim: "x" },
    theme: { style: "evil", until: 1, at: 1 }
  });
  import_strict.default.equal(bad.nickStyle, null);
  import_strict.default.equal(bad.theme, null);
  import_strict.default.equal(parseOwner({ nickStyle: { color: "#aabbcc", anim: "x" } }).nickStyle?.anim, "none");
});
(0, import_node_test.test)("\u0432\u043B\u0430\u0434\u0435\u043B\u0435\u0446: \u0442\u0435\u043C\u0430 \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u0435\u0442 \u0434\u043E \u0441\u0440\u043E\u043A\u0430", () => {
  const t = { style: "neon", until: 1e4, at: 0 };
  import_strict.default.equal(isThemeActive(t, 9e3), true);
  import_strict.default.equal(isThemeActive(t, 11e3), false);
  import_strict.default.equal(isThemeActive(t, 11e3, -5e3), true);
});
(0, import_node_test.test)("\u0441\u0447\u0451\u0442\u0447\u0438\u043A \u0447\u0430\u0441\u043E\u0432: \u0441\u0443\u043C\u043C\u0430 \u0438 \u043F\u043E\u0434\u043F\u0438\u0441\u0438", () => {
  import_strict.default.equal(
    sumSeconds({ a: { seconds: 3600 }, b: { seconds: 1800 }, c: { seconds: -5 }, d: {} }),
    5400
  );
  import_strict.default.equal(formatHours(5400), "1,5 \u0447");
  import_strict.default.equal(formatHours(7200), "2 \u0447");
  import_strict.default.equal(formatHours(90), "1 \u043C\u0438\u043D");
  import_strict.default.equal(formatDuration(95 * 6e4), "1 \u0447 35 \u043C\u0438\u043D");
});
(0, import_node_test.test)("\u043D\u0438\u043A \u0434\u043B\u044F \u0432\u0441\u0435\u0445: \u0441\u0442\u0438\u043B\u0438 \u0438\u0433\u0440\u043E\u043A\u043E\u0432 \u0447\u0438\u0442\u0430\u044E\u0442\u0441\u044F, \u043A\u0440\u0438\u0432\u044B\u0435 \u043E\u0442\u0431\u0440\u0430\u0441\u044B\u0432\u0430\u044E\u0442\u0441\u044F", async () => {
  const { parseNickStyle: parseNickStyle2, parseNickStyles: parseNickStyles2 } = await Promise.resolve().then(() => (init_owner(), owner_exports));
  import_strict.default.deepEqual(parseNickStyle2({ color: "#ff0000", anim: "glow" }), {
    color: "#ff0000",
    anim: "glow"
  });
  import_strict.default.deepEqual(parseNickStyle2({ color: "#00ff00", anim: "explode" }), {
    color: "#00ff00",
    anim: "none"
  });
  import_strict.default.equal(parseNickStyle2({ color: "red", anim: "none" }), null);
  import_strict.default.equal(parseNickStyle2(null), null);
  const all = parseNickStyles2({
    a: { color: "#112233", anim: "pulse" },
    b: { color: "nope", anim: "pulse" },
    c: 5
  });
  import_strict.default.deepEqual(Object.keys(all), ["a"]);
});
(0, import_node_test.test)("\u043F\u0440\u0430\u0432\u0438\u043B\u0430 \u0431\u0430\u0437\u044B: \u043B\u044E\u0431\u043E\u0439 \u0438\u0433\u0440\u043E\u043A \u043F\u0438\u0448\u0435\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u0441\u0432\u043E\u0439 \u0441\u0442\u0438\u043B\u044C \u043D\u0438\u043A\u0430", async () => {
  const { readFileSync } = await import("node:fs");
  const rules = JSON.parse(readFileSync("firebase/database.rules.json", "utf8")).rules;
  const node = rules.nickStyles;
  import_strict.default.ok(node, "\u0432 \u043F\u0440\u0430\u0432\u0438\u043B\u0430\u0445 \u0435\u0441\u0442\u044C \u0443\u0437\u0435\u043B nickStyles");
  import_strict.default.ok(node[".read"].endsWith("&& (auth != null))"));
  import_strict.default.ok(node.$uid[".write"].endsWith("&& (auth != null && auth.uid === $uid))"));
  import_strict.default.ok(node.$uid[".write"].includes("root.child('deletedAccounts')"));
  import_strict.default.ok(node.$uid[".write"].includes("root.child('gate/pin')"));
});
