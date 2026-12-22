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

// tests/social.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));

// src/renderer/social/model.ts
function friendshipId(a, b) {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}
function toFriendship(id, data, me) {
  const otherUid = data.users.find((u) => u !== me) ?? me;
  return {
    id,
    otherUid,
    name: data.names[otherUid] ?? "?",
    state: data.status === "accepted" ? "friend" : data.from === me ? "outgoing" : "incoming"
  };
}
var MAX_MESSAGE = 1e3;
function cleanMessage(raw) {
  return raw.trim().slice(0, MAX_MESSAGE);
}
function isUnread(last, me, readAt) {
  return Boolean(last) && last.from !== me && last.at > readAt;
}
function sortMessages(list) {
  return [...list].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}
function cleanName(raw, max) {
  return raw.trim().replace(/\s+/g, " ").slice(0, max);
}
function isInitiator(myAt, me, otherAt, other) {
  return myAt !== otherAt ? myAt > otherAt : me > other;
}
function parseChannels(val) {
  return Object.entries(val ?? {}).map(([id, v]) => {
    const c = v;
    return { id, name: String(c.name ?? ""), type: c.type };
  }).filter((c) => (c.type === "text" || c.type === "voice") && c.name !== "").sort((a, b) => a.id.localeCompare(b.id));
}
function parseVoice(val) {
  const out = {};
  for (const [cid, members] of Object.entries(val ?? {})) {
    const list = Object.entries(members ?? {}).map(([uid, m]) => ({ uid, name: String(m.name ?? "?"), at: Number(m.at ?? 0) })).sort((a, b) => a.at - b.at);
    if (list.length) out[cid] = list;
  }
  return out;
}
function parseMessages(val) {
  return Object.entries(val ?? {}).map(([id, v]) => {
    const m = v;
    return {
      id,
      from: String(m.from ?? ""),
      text: String(m.text ?? ""),
      at: Number(m.at ?? 0),
      pending: false,
      ...m.reply ? { reply: { id: String(m.reply.id ?? ""), name: String(m.reply.name ?? ""), text: String(m.reply.text ?? "") } } : {},
      ...m.edited ? { edited: true } : {},
      ...m.reactions ? { reactions: Object.fromEntries(Object.entries(m.reactions).map(([u, e]) => [u, String(e)])) } : {}
    };
  }).sort((a, b) => a.id.localeCompare(b.id));
}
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
function plural(n, forms) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

// src/renderer/social/avatars.ts
var AVATAR_CATEGORIES = [
  { id: "cat", label: "\u041A\u043E\u0442\u0438\u043A\u0438" },
  { id: "dog", label: "\u0421\u043E\u0431\u0430\u043A\u0438" },
  { id: "fox", label: "\u041B\u0438\u0441\u044B" },
  { id: "bear", label: "\u041C\u0435\u0434\u0432\u0435\u0434\u0438" },
  { id: "bunny", label: "\u0417\u0430\u0439\u0446\u044B" },
  { id: "owl", label: "\u0421\u043E\u0432\u044B" },
  { id: "robot", label: "\u0420\u043E\u0431\u043E\u0442\u044B" },
  { id: "monster", label: "\u041C\u043E\u043D\u0441\u0442\u0440\u044B" },
  { id: "alien", label: "\u041F\u0440\u0438\u0448\u0435\u043B\u044C\u0446\u044B" },
  { id: "block", label: "\u0411\u043B\u043E\u043A\u0438" }
];
var AVATARS_PER_CATEGORY = 50;
var MAX_CUSTOM_AVATAR = 14e3;
var MAX_ABOUT = 80;
var DARK = "#1b1b22";
var WHITE = "#ffffff";
var ANIMAL = [
  ["#3b2a1a", "#e8923a", "#b8691f", "#fff1d6", "#ff8fa3"],
  ["#262b36", "#9aa3b2", "#6b7384", "#eef1f6", "#f5a9b8"],
  ["#2e2a3d", "#3d3d4a", "#24242c", "#8a8a99", "#e8a33d"],
  ["#27384a", "#f1f1f1", "#c9ccd6", "#ffffff", "#ffb3c1"],
  ["#2d3a2a", "#8a5a36", "#5e3a20", "#e8d2b0", "#d98a6a"],
  ["#3a2f4a", "#f0d9a8", "#c9a96b", "#fff8e8", "#f29aa0"],
  ["#3a2630", "#7b95b8", "#566b8c", "#e6eefa", "#f5a0b8"],
  ["#1f3a3a", "#c8642a", "#8f3f14", "#ffe2c4", "#ffd36b"],
  ["#2a2f45", "#e6c15a", "#b08f2e", "#fff4cc", "#e07a5f"],
  ["#1f2f3f", "#e89ab8", "#b96a88", "#ffe6ef", "#8fd3ff"]
];
var ROBOT = [
  ["#1f2a3a", "#aab4c4", "#6f7b8f", "#e4ebf5", "#38e0ff"],
  ["#2a2230", "#c4b08a", "#8f7a52", "#f2e6c8", "#ff9d2e"],
  ["#1d2d25", "#9db8a8", "#62806f", "#dcefe3", "#4dff8a"],
  ["#2e1f2a", "#b8a0c4", "#7d6890", "#eadcf2", "#ff5ad1"],
  ["#2b2420", "#c49a8a", "#8f6454", "#f2d9cf", "#ff5252"],
  ["#202a36", "#7f93b0", "#546580", "#d5e0f2", "#ffe14d"],
  ["#262626", "#8c8c8c", "#5c5c5c", "#d9d9d9", "#7d9bff"],
  ["#1f3030", "#7fb5b5", "#4c8080", "#d3f0f0", "#ff7b4d"],
  ["#30261f", "#d0b27a", "#997c45", "#f7ead0", "#4de1c2"],
  ["#2a1f30", "#a08fd0", "#6c5aa0", "#e0d9f7", "#b6ff4d"]
];
var MONSTER = [
  ["#1f3022", "#5fbf5f", "#3d8f3d", "#e8ffd9", "#ffd84d"],
  ["#2a1f3a", "#9b6bd9", "#6c43a8", "#f0e3ff", "#ffd84d"],
  ["#3a1f1f", "#e05a4f", "#a83a32", "#ffe3de", "#ffe14d"],
  ["#1f2a3a", "#4f8fe0", "#325fa8", "#dcebff", "#ff9d4d"],
  ["#1f3333", "#3fbfb0", "#2a8a80", "#d8fff9", "#ff6b9a"],
  ["#3a2a1a", "#e08a3a", "#a85d1f", "#ffe9d1", "#6bd0ff"],
  ["#2a3318", "#a8d048", "#759a2a", "#f3ffd0", "#ff5a5a"],
  ["#3a1f30", "#e060a8", "#a83a78", "#ffe0f2", "#7bffd4"],
  ["#262a30", "#8a94a8", "#5c6678", "#e3e8f2", "#ff8f4d"],
  ["#2a1f40", "#7b5be0", "#5036b0", "#e6dcff", "#4dffa8"]
];
var ALIEN = [
  ["#16283a", "#7fe08a", "#4fb05a", "#e0ffe3", "#ff5ad1"],
  ["#2a1a3a", "#b08af0", "#7a55c0", "#efe5ff", "#4dffa8"],
  ["#1a3238", "#6fd8e8", "#3fa5b8", "#dcfaff", "#ffd84d"],
  ["#3a2a1a", "#e0c870", "#b09a3f", "#fff6d0", "#ff5a8f"],
  ["#32201a", "#f0a07a", "#c06f4a", "#ffe6d9", "#6bd0ff"],
  ["#1a2a1f", "#a0e060", "#70b030", "#efffd0", "#ff7b4d"],
  ["#2a2a38", "#c0c8e8", "#8590b8", "#f0f3ff", "#ff5252"],
  ["#381a2a", "#f08ab8", "#c05a88", "#ffe3f0", "#4de1ff"],
  ["#1a3330", "#5fe0c0", "#35b090", "#d6fff3", "#ff9d2e"],
  ["#22223a", "#7a8af0", "#4a5ac0", "#e0e5ff", "#d1ff4d"]
];
var BLOCK = [
  ["#2a3a4a", "#f2c9a0", "#4a3020", WHITE, "#3d7fe0"],
  ["#3a2a3a", "#d9a577", "#1f1f26", WHITE, "#3d9f4d"],
  ["#2a3a2f", "#a97a54", "#7a3a1f", WHITE, "#6b4a2a"],
  ["#3a352a", "#f5d6b8", "#e0b040", WHITE, "#3d7fe0"],
  ["#2f2a40", "#7b5238", "#14141a", WHITE, "#2a2a2a"],
  ["#3a2a2a", "#e8b890", "#c0452a", WHITE, "#3d9f4d"],
  ["#2a3a3a", "#f2c9a0", "#8a8a96", WHITE, "#3d7fe0"],
  ["#34303a", "#c89468", "#3a2a5a", WHITE, "#b04ad0"],
  ["#2a2f3a", "#f5d6b8", "#2a6a4a", WHITE, "#e0a030"],
  ["#3a2f34", "#9b6a45", "#e07ab0", WHITE, "#3d7fe0"]
];
var PALETTES = {
  cat: ANIMAL,
  dog: ANIMAL,
  fox: ANIMAL,
  bear: ANIMAL,
  bunny: ANIMAL,
  owl: ANIMAL,
  robot: ROBOT,
  monster: MONSTER,
  alien: ALIEN,
  block: BLOCK
};
var SIZE = 16;
function put(g, x, y, c) {
  if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) g.set(y * SIZE + x, c);
}
function rect(g, x, y, w, h, c) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(g, x + i, y + j, c);
}
function mir(g, x, y, c) {
  put(g, x, y, c);
  put(g, SIZE - 1 - x, y, c);
}
function mirRect(g, x, y, w, h, c) {
  rect(g, x, y, w, h, c);
  rect(g, SIZE - x - w, y, w, h, c);
}
function head(g, c, top = 4, bottom = 13, left = 3) {
  for (let y = top; y <= bottom; y++) {
    const edge = y === top || y === bottom ? 1 : 0;
    rect(g, left + edge, y, SIZE - 2 * (left + edge), 1, c);
  }
}
function eyes(g, style, y = 7) {
  switch (style) {
    case 0:
      mirRect(g, 5, y, 1, 2, DARK);
      break;
    case 1:
      mirRect(g, 4, y, 2, 2, DARK);
      mir(g, 4, y, WHITE);
      break;
    case 2:
      mir(g, 4, y + 1, DARK);
      mir(g, 5, y, DARK);
      mir(g, 6, y + 1, DARK);
      break;
    case 3:
      mirRect(g, 4, y + 1, 3, 1, DARK);
      break;
    default:
      rect(g, 5, y, 1, 2, DARK);
      rect(g, 9, y + 1, 3, 1, DARK);
  }
}
function mark(g, style, p) {
  switch (style) {
    case 1:
      mir(g, 4, 10, p[4]);
      break;
    case 2:
      rect(g, 7, 4, 2, 1, p[2]);
      rect(g, 6, 5, 4, 1, p[2]);
      break;
    case 3:
      rect(g, 3, 6, 3, 3, p[2]);
      break;
    case 4:
      rect(g, 7, 4, 2, 3, p[3]);
      break;
    default:
  }
}
function muzzle(g, p, kind) {
  rect(g, 6, 10, 4, 3, p[3]);
  if (kind === "fox") {
    rect(g, 3, 10, 3, 3, p[3]);
    rect(g, 10, 10, 3, 3, p[3]);
  }
  put(g, 7, 10, DARK);
  put(g, 8, 10, DARK);
  if (kind === "cat") {
    put(g, 6, 12, DARK);
    put(g, 7, 11, DARK);
    put(g, 8, 11, DARK);
    put(g, 9, 12, DARK);
    mirRect(g, 1, 10, 2, 1, p[3]);
  } else if (kind === "dog") {
    put(g, 7, 11, DARK);
    put(g, 8, 11, DARK);
    rect(g, 7, 12, 2, 1, p[4]);
  } else {
    put(g, 7, 11, DARK);
    put(g, 8, 11, DARK);
  }
}
function drawAnimal(g, kind, p, eye, mk) {
  if (kind === "cat") {
    mir(g, 3, 3, p[1]);
    mirRect(g, 3, 4, 3, 1, p[1]);
    mir(g, 3, 2, p[1]);
    mir(g, 4, 3, p[4]);
  } else if (kind === "fox") {
    mir(g, 4, 1, p[1]);
    mirRect(g, 4, 2, 2, 1, p[1]);
    mirRect(g, 3, 3, 3, 1, p[1]);
    mir(g, 4, 3, p[2]);
    mir(g, 4, 2, p[2]);
  } else if (kind === "bear") {
    mirRect(g, 3, 2, 2, 2, p[1]);
    mir(g, 4, 3, p[4]);
  } else if (kind === "bunny") {
    mirRect(g, 4, 0, 2, 5, p[1]);
    mirRect(g, 5, 1, 1, 3, p[4]);
  } else {
    mirRect(g, 2, 4, 2, 6, p[2]);
  }
  head(g, p[1]);
  if (kind === "dog") mirRect(g, 2, 4, 2, 6, p[2]);
  mark(g, mk, p);
  eyes(g, eye);
  muzzle(g, p, kind);
}
function drawOwl(g, p, eye, mk) {
  mir(g, 3, 3, p[2]);
  mir(g, 4, 3, p[2]);
  mir(g, 3, 2, p[2]);
  head(g, p[1], 4, 13, 2);
  mark(g, mk, p);
  mirRect(g, 3, 6, 4, 4, p[3]);
  const pupil = [
    [5, 7],
    [4, 7],
    [5, 8],
    [4, 8],
    [6, 7]
  ];
  const [px, py] = pupil[eye] ?? [5, 7];
  mirRect(g, px, py, 2, 2, DARK);
  mir(g, px, py, WHITE);
  rect(g, 7, 10, 2, 2, p[4]);
  put(g, 7, 12, p[4]);
  rect(g, 5, 12, 6, 1, p[3]);
}
function drawRobot(g, p, eye, mk) {
  rect(g, 7, 1, 2, 3, p[2]);
  rect(g, 7, 0, 2, 1, p[4]);
  rect(g, 3, 4, 10, 10, p[1]);
  rect(g, 3, 13, 10, 1, p[2]);
  mirRect(g, 1, 7, 2, 3, p[2]);
  rect(g, 4, 6, 8, 4, DARK);
  switch (eye) {
    case 0:
      mirRect(g, 5, 7, 2, 2, p[4]);
      break;
    case 1:
      rect(g, 5, 7, 6, 2, p[4]);
      break;
    case 2:
      rect(g, 5, 8, 1, 1, p[4]);
      rect(g, 7, 7, 2, 2, p[4]);
      rect(g, 10, 8, 1, 1, p[4]);
      break;
    case 3:
      mir(g, 5, 7, p[4]);
      mir(g, 6, 8, p[4]);
      mir(g, 5, 8, p[4]);
      mir(g, 6, 7, DARK);
      break;
    default:
      rect(g, 5, 7, 2, 2, p[4]);
      put(g, 10, 8, p[4]);
  }
  for (let x = 5; x <= 10; x += 2) rect(g, x, 11, 1, 2, p[2]);
  if (mk === 1) mir(g, 4, 5, p[3]);
  if (mk === 2) rect(g, 3, 4, 10, 1, p[3]);
  if (mk === 3) mir(g, 3, 12, p[4]);
  if (mk === 4) rect(g, 7, 13, 2, 1, p[4]);
}
function drawMonster(g, p, eye, mk) {
  mir(g, 3, 3, p[4]);
  mir(g, 3, 2, p[4]);
  mir(g, 4, 3, p[4]);
  head(g, p[1], 4, 13, 2);
  rect(g, 3, 12, 10, 1, p[2]);
  mark(g, mk, p);
  const eyeAt = (x, y, w = 2) => {
    rect(g, x, y, w, w, p[3]);
    rect(g, x + (w > 2 ? 1 : 0), y + (w > 2 ? 1 : 0), 1, 1, DARK);
    if (w > 2) put(g, x + 1, y + 1, DARK);
    else put(g, x, y, DARK);
  };
  if (eye === 0) eyeAt(6, 6, 4);
  else if (eye === 2) {
    eyeAt(4, 6);
    eyeAt(7, 5);
    eyeAt(10, 6);
  } else {
    eyeAt(4, 6, 3);
    eyeAt(9, 6, 3);
    if (eye === 3) {
      mir(g, 4, 5, DARK);
      mir(g, 5, 5, DARK);
    }
  }
  rect(g, 4, 10, 8, 2, DARK);
  for (let x = 4; x < 12; x += 2) put(g, x, 10, p[3]);
  if (eye === 4) for (let x = 5; x < 12; x += 2) put(g, x, 11, p[3]);
}
function drawAlien(g, p, eye, mk) {
  mir(g, 4, 1, p[4]);
  mir(g, 4, 2, p[2]);
  mir(g, 4, 3, p[2]);
  rect(g, 4, 3, 8, 1, p[1]);
  for (let y2 = 3; y2 <= 12; y2++) {
    const inset = y2 === 3 ? 3 : y2 >= 11 ? y2 - 8 : 2;
    rect(g, inset, y2, SIZE - 2 * inset, 1, p[1]);
  }
  rect(g, 6, 13, 4, 1, p[1]);
  mark(g, mk, p);
  const e = [
    [3, 6, 4, 3],
    [3, 7, 4, 3],
    [4, 6, 3, 4],
    [3, 6, 3, 3],
    [3, 7, 5, 2]
  ];
  const [x, y, w, h] = e[eye] ?? [3, 6, 4, 3];
  mirRect(g, x, y, w, h, DARK);
  mir(g, x + 1, y, p[3]);
  rect(g, 7, 11, 2, 1, DARK);
}
function drawBlock(g, p, eye, mk) {
  rect(g, 2, 3, 12, 11, p[1]);
  mir(g, 3, 12, shade(p[1]));
  mir(g, 5, 5, shade(p[1]));
  if (mk === 4) {
    rect(g, 2, 3, 12, 2, p[2]);
  } else if (mk === 3) {
    rect(g, 2, 3, 12, 3, p[2]);
    rect(g, 2, 6, 2, 3, p[2]);
  } else if (mk === 2) {
    rect(g, 2, 3, 12, 2, p[2]);
    mirRect(g, 3, 1, 2, 2, p[2]);
    rect(g, 7, 1, 2, 2, p[2]);
  } else if (mk === 1) {
    rect(g, 2, 3, 12, 3, p[2]);
    rect(g, 2, 5, 5, 1, p[1]);
    rect(g, 7, 5, 7, 1, p[2]);
  } else {
    rect(g, 2, 3, 12, 2, p[2]);
    mirRect(g, 2, 5, 1, 3, p[2]);
  }
  const inner = eye % 2 === 0;
  mirRect(g, 3, 7, 3, 2, p[3]);
  mirRect(g, inner ? 4 : 3, 7, 2, 2, p[4]);
  mirRect(g, inner ? 5 : 3, 8, 1, 1, DARK);
  if (eye === 3) rect(g, 3, 6, 10, 1, p[2]);
  const mouth = eye === 1 ? [6, 11, 4, 1] : eye === 4 ? [5, 11, 6, 1] : [6, 11, 4, 1];
  rect(g, mouth[0], mouth[1], mouth[2], mouth[3], shade(p[1], 0.55));
  if (eye === 4) rect(g, 6, 12, 4, 1, shade(p[1], 0.55));
}
function shade(hex, k = 0.82) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16 & 255, n >> 8 & 255, n & 255].map(
    (v) => Math.round(v * k).toString(16).padStart(2, "0")
  );
  return `#${c.join("")}`;
}
function toSvg(g, bg) {
  let out = `<rect width="${SIZE}" height="${SIZE}" fill="${bg}"/>`;
  for (let y = 0; y < SIZE; y++) {
    let x = 0;
    while (x < SIZE) {
      const c = g.get(y * SIZE + x);
      if (!c) {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < SIZE && g.get(y * SIZE + x + w) === c) w++;
      out += `<rect x="${x}" y="${y}" width="${w}" height="1" fill="${c}"/>`;
      x += w;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" shape-rendering="crispEdges">${out}</svg>`;
}
function avatarSvg(cat, n) {
  const pals = PALETTES[cat];
  if (!pals) return "";
  const idx = (n % AVATARS_PER_CATEGORY + AVATARS_PER_CATEGORY) % AVATARS_PER_CATEGORY;
  const p = pals[idx % 10];
  const variant = Math.floor(idx / 10);
  const mk = (variant + idx % 10) % 5;
  const g = /* @__PURE__ */ new Map();
  switch (cat) {
    case "cat":
    case "dog":
    case "fox":
    case "bear":
    case "bunny":
      drawAnimal(g, cat, p, variant, mk);
      break;
    case "owl":
      drawOwl(g, p, variant, mk);
      break;
    case "robot":
      drawRobot(g, p, variant, mk);
      break;
    case "monster":
      drawMonster(g, p, variant, mk);
      break;
    case "alien":
      drawAlien(g, p, variant, mk);
      break;
    default:
      drawBlock(g, p, variant, mk);
  }
  return toSvg(g, p[0]);
}
function avatarId(cat, n) {
  return `pk:${cat}:${n}`;
}
function parseAvatarId(value) {
  const m = /^pk:([a-z]+):(\d{1,2})$/.exec(value);
  if (!m) return null;
  const cat = m[1];
  const n = Number(m[2]);
  if (!PALETTES[cat] || n >= AVATARS_PER_CATEGORY) return null;
  return { cat, n };
}
var CUSTOM_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
function isValidAvatar(value) {
  if (value === "") return true;
  if (parseAvatarId(value)) return true;
  return value.length <= MAX_CUSTOM_AVATAR && CUSTOM_RE.test(value);
}
function cleanAbout(raw) {
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_ABOUT);
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function defaultAvatar(seed) {
  const h = hashStr(seed || "?");
  const cat = AVATAR_CATEGORIES[h % AVATAR_CATEGORIES.length].id;
  return avatarId(cat, (h >>> 8) % AVATARS_PER_CATEGORY);
}
var srcCache = /* @__PURE__ */ new Map();
function avatarSrc(value) {
  const pk = parseAvatarId(value);
  if (!pk) return isValidAvatar(value) && value ? value : "";
  const hit = srcCache.get(value);
  if (hit) return hit;
  const src = `data:image/svg+xml;utf8,${encodeURIComponent(avatarSvg(pk.cat, pk.n))}`;
  srcCache.set(value, src);
  return src;
}
var NAME_COLORS = [
  "#e8a33d",
  "#6fd08c",
  "#5aa9ff",
  "#c58cff",
  "#ff8f8f",
  "#4fd1c5",
  "#f2b441",
  "#ff8fd0"
];
function nameColor(uid) {
  return NAME_COLORS[hashStr(uid) % NAME_COLORS.length];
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
var STUN = [
  {
    urls: [
      "stun:stun.l.google.com:19302",
      "stun:stun1.l.google.com:19302",
      "stun:stun.cloudflare.com:3478"
    ]
  }
];
var TURN_URL = /^turns?:[^\s/?]+(\?transport=(udp|tcp))?$/;
function validTurn(list) {
  return list.map((t) => ({ ...t, urls: t.urls.filter((u) => TURN_URL.test(u)) })).filter((t) => t.urls.length > 0 && t.username.trim() !== "" && t.credential.trim() !== "");
}
function buildIceServers(turn = TURN_SERVERS) {
  return [...STUN, ...validTurn(turn)];
}
var hasTurn = (turn = TURN_SERVERS) => validTurn(turn).length > 0;
function explainFailure(c, turnConfigured) {
  if (turnConfigured && c.relay === 0) {
    return "\u0421\u0435\u0440\u0432\u0435\u0440-\u043F\u043E\u0441\u0440\u0435\u0434\u043D\u0438\u043A (TURN) \u043D\u0435 \u043E\u0442\u0432\u0435\u0447\u0430\u0435\u0442. \u0412\u043E\u0437\u043C\u043E\u0436\u043D\u043E, \u0441\u0435\u0442\u044C \u0431\u043B\u043E\u043A\u0438\u0440\u0443\u0435\u0442 \u0435\u0433\u043E \u0438\u043B\u0438 \u043D\u0435\u0432\u0435\u0440\u043D\u044B \u043B\u043E\u0433\u0438\u043D \u0438 \u043F\u0430\u0440\u043E\u043B\u044C.";
  }
  if (c.srflx === 0 && c.relay === 0) {
    return turnConfigured ? "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u0438\u0442\u044C \u0432\u043D\u0435\u0448\u043D\u0438\u0439 \u0430\u0434\u0440\u0435\u0441: \u0441\u0435\u0442\u044C, \u043F\u043E\u0445\u043E\u0436\u0435, \u0431\u043B\u043E\u043A\u0438\u0440\u0443\u0435\u0442 \u0437\u0432\u043E\u043D\u043A\u0438." : "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u0438\u0442\u044C \u0432\u043D\u0435\u0448\u043D\u0438\u0439 \u0430\u0434\u0440\u0435\u0441: \u0441\u0435\u0442\u044C, \u043F\u043E\u0445\u043E\u0436\u0435, \u0431\u043B\u043E\u043A\u0438\u0440\u0443\u0435\u0442 \u0437\u0432\u043E\u043D\u043A\u0438. \u041D\u0443\u0436\u0435\u043D TURN-\u0441\u0435\u0440\u0432\u0435\u0440.";
  }
  return turnConfigured ? "\u0421\u043E\u0435\u0434\u0438\u043D\u0438\u0442\u044C\u0441\u044F \u043D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0434\u0430\u0436\u0435 \u0447\u0435\u0440\u0435\u0437 \u0441\u0435\u0440\u0432\u0435\u0440-\u043F\u043E\u0441\u0440\u0435\u0434\u043D\u0438\u043A. \u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439\u0442\u0435 \u043F\u043E\u0437\u0432\u043E\u043D\u0438\u0442\u044C \u0435\u0449\u0451 \u0440\u0430\u0437." : "\u041F\u0440\u044F\u043C\u043E\u0435 \u0441\u043E\u0435\u0434\u0438\u043D\u0435\u043D\u0438\u0435 \u043D\u0435 \u043F\u0440\u043E\u0448\u043B\u043E: \u0443 \u0432\u0430\u0441 \u0438\u043B\u0438 \u0443 \u0441\u043E\u0431\u0435\u0441\u0435\u0434\u043D\u0438\u043A\u0430 \u0441\u0442\u0440\u043E\u0433\u0438\u0439 \u0440\u043E\u0443\u0442\u0435\u0440. \u041D\u0443\u0436\u0435\u043D TURN-\u0441\u0435\u0440\u0432\u0435\u0440.";
}

// tests/social.test.ts
(0, import_node_test.test)("\u0434\u0440\u0443\u0436\u0431\u0430: \u043E\u0431\u0449\u0438\u0439 ID \u0438 \u043D\u0430\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u0437\u0430\u044F\u0432\u043A\u0438", () => {
  import_strict.default.equal(friendshipId("b", "a"), friendshipId("a", "b"));
  const data = { users: ["a", "b"], from: "a", status: "pending", names: { a: "A", b: "B" } };
  import_strict.default.equal(toFriendship("a_b", data, "a").state, "outgoing");
  import_strict.default.equal(toFriendship("a_b", data, "b").state, "incoming");
  import_strict.default.equal(toFriendship("a_b", data, "b").name, "A");
});
var msg = (id, from, at) => ({
  id,
  from,
  text: id,
  at,
  pending: false
});
(0, import_node_test.test)("\u0447\u0430\u0442: \u0442\u0435\u043A\u0441\u0442 \u043E\u0431\u0440\u0435\u0437\u0430\u0435\u0442\u0441\u044F \u0438 \u043F\u0443\u0441\u0442\u043E\u0439 \u043D\u0435 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u044F\u0435\u0442\u0441\u044F", () => {
  import_strict.default.equal(cleanMessage("   "), "");
  import_strict.default.equal(cleanMessage("  \u043F\u0440\u0438\u0432\u0435\u0442 "), "\u043F\u0440\u0438\u0432\u0435\u0442");
  import_strict.default.equal(cleanMessage("a".repeat(MAX_MESSAGE + 50)).length, MAX_MESSAGE);
});
(0, import_node_test.test)("\u0447\u0430\u0442: \u043D\u0435\u043F\u0440\u043E\u0447\u0438\u0442\u0430\u043D\u043D\u044B\u043C \u0441\u0447\u0438\u0442\u0430\u0435\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u043D\u043E\u0432\u043E\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u0434\u0440\u0443\u0433\u0430", () => {
  import_strict.default.equal(isUnread(void 0, "me", 0), false);
  import_strict.default.equal(isUnread(msg("1", "friend", 100), "me", 50), true);
  import_strict.default.equal(isUnread(msg("1", "friend", 100), "me", 100), false);
  import_strict.default.equal(isUnread(msg("1", "me", 100), "me", 0), false);
});
(0, import_node_test.test)("\u0447\u0430\u0442: \u043F\u043E\u0440\u044F\u0434\u043E\u043A \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439 \u043F\u043E \u0432\u0440\u0435\u043C\u0435\u043D\u0438", () => {
  const sorted = sortMessages([msg("c", "a", 30), msg("b", "a", 10), msg("a", "a", 10)]);
  import_strict.default.deepEqual(
    sorted.map((m) => m.id),
    ["a", "b", "c"]
  );
});
(0, import_node_test.test)("\u0433\u043E\u043B\u043E\u0441: \u043F\u0440\u0435\u0434\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u044F\u0435\u0442 \u0442\u043E\u0442, \u043A\u0442\u043E \u0432\u043E\u0448\u0451\u043B \u043F\u043E\u0437\u0436\u0435, \u0440\u043E\u0432\u043D\u043E \u043E\u0434\u0438\u043D \u0438\u0437 \u0434\u0432\u043E\u0438\u0445", () => {
  import_strict.default.equal(isInitiator(200, "b", 100, "a"), true);
  import_strict.default.equal(isInitiator(100, "a", 200, "b"), false);
  import_strict.default.notEqual(isInitiator(100, "a", 100, "b"), isInitiator(100, "b", 100, "a"));
});
(0, import_node_test.test)("\u0433\u0440\u0443\u043F\u043F\u044B: \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044F \u0447\u0438\u0441\u0442\u044F\u0442\u0441\u044F", () => {
  import_strict.default.equal(cleanName("  \u043C\u043E\u0438   \u0434\u0440\u0443\u0437\u044C\u044F ", 32), "\u043C\u043E\u0438 \u0434\u0440\u0443\u0437\u044C\u044F");
  import_strict.default.equal(cleanName("x".repeat(50), 32).length, 32);
});
(0, import_node_test.test)("\u0433\u0440\u0443\u043F\u043F\u044B: \u043A\u0430\u043D\u0430\u043B\u044B, \u0433\u043E\u043B\u043E\u0441 \u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0447\u0438\u0442\u0430\u044E\u0442\u0441\u044F \u0438\u0437 \u0431\u0430\u0437\u044B", () => {
  import_strict.default.deepEqual(
    parseChannels({
      b: { name: "\u0413\u043E\u043B\u043E\u0441", type: "voice" },
      a: { name: "\u043E\u0431\u0449\u0438\u0439", type: "text" },
      c: { name: "x", type: "bad" }
    }),
    [
      { id: "a", name: "\u043E\u0431\u0449\u0438\u0439", type: "text" },
      { id: "b", name: "\u0413\u043E\u043B\u043E\u0441", type: "voice" }
    ]
  );
  import_strict.default.deepEqual(parseChannels(null), []);
  const v = parseVoice({ c1: { u2: { name: "B", at: 20 }, u1: { name: "A", at: 10 } }, c2: null });
  import_strict.default.deepEqual(
    v["c1"].map((m2) => m2.uid),
    ["u1", "u2"]
  );
  import_strict.default.equal(v["c2"], void 0);
  const m = parseMessages({
    "-b": { from: "u", text: "\u0434\u0432\u0430", at: 2 },
    "-a": { from: "u", text: "\u0440\u0430\u0437", at: 1 }
  });
  import_strict.default.deepEqual(
    m.map((x) => x.text),
    ["\u0440\u0430\u0437", "\u0434\u0432\u0430"]
  );
});
(0, import_node_test.test)("\u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430: \u0434\u0443\u0431\u043B\u0438 \u0438 \xABdefault\xBB \u0443\u0431\u0438\u0440\u0430\u044E\u0442\u0441\u044F, \u043F\u043E\u0434\u043F\u0438\u0441\u0438 \u043F\u043E\u0434\u0441\u0442\u0430\u0432\u043B\u044F\u044E\u0442\u0441\u044F", () => {
  const list = [
    { deviceId: "default", label: "Default", kind: "audioinput" },
    { deviceId: "a", label: "USB Mic", kind: "audioinput" },
    { deviceId: "a", label: "USB Mic", kind: "audioinput" },
    { deviceId: "b", label: "", kind: "audioinput" },
    { deviceId: "c", label: "\u041A\u043E\u043B\u043E\u043D\u043A\u0438", kind: "audiooutput" },
    { deviceId: "", label: "", kind: "audioinput" }
  ];
  const mics = normalizeDevices(list, "audioinput");
  import_strict.default.deepEqual(
    mics.map((m) => m.label),
    ["USB Mic", "\u041C\u0438\u043A\u0440\u043E\u0444\u043E\u043D 2"]
  );
  import_strict.default.equal(normalizeDevices(list, "audiooutput").length, 1);
  import_strict.default.equal(resolveDevice("a", mics), "a");
  import_strict.default.equal(resolveDevice("gone", mics), "");
});
(0, import_node_test.test)("\u0430\u0432\u0430\u0442\u0430\u0440\u044B: \u0440\u043E\u0432\u043D\u043E 500 \u0448\u0442\u0443\u043A, \u0432\u0441\u0435 \u0440\u0430\u0437\u043D\u044B\u0435 \u0438 \u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0435", () => {
  const seen = /* @__PURE__ */ new Set();
  for (const c of AVATAR_CATEGORIES) {
    for (let n = 0; n < AVATARS_PER_CATEGORY; n++) {
      const svg = avatarSvg(c.id, n);
      import_strict.default.match(svg, /^<svg [^>]*viewBox="0 0 16 16"/);
      import_strict.default.ok(svg.endsWith("</svg>"));
      seen.add(svg);
    }
  }
  import_strict.default.equal(AVATAR_CATEGORIES.length * AVATARS_PER_CATEGORY, 500);
  import_strict.default.equal(seen.size, 500);
});
(0, import_node_test.test)("\u0430\u0432\u0430\u0442\u0430\u0440\u044B: \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u044F \u043F\u0440\u043E\u0444\u0438\u043B\u044F", () => {
  import_strict.default.equal(isValidAvatar(""), true);
  import_strict.default.equal(isValidAvatar(avatarId("cat", 49)), true);
  import_strict.default.equal(isValidAvatar("pk:cat:50"), false);
  import_strict.default.equal(isValidAvatar("pk:nope:1"), false);
  import_strict.default.equal(isValidAvatar("data:image/webp;base64,AAAA"), true);
  import_strict.default.equal(isValidAvatar("data:image/svg+xml;base64,AAAA"), false);
  import_strict.default.equal(isValidAvatar("https://evil.example/x.png"), false);
  import_strict.default.equal(isValidAvatar(`data:image/png;base64,${"A".repeat(MAX_CUSTOM_AVATAR)}`), false);
  import_strict.default.deepEqual(parseAvatarId("pk:fox:7"), { cat: "fox", n: 7 });
  import_strict.default.equal(avatarSrc("pk:bear:3").startsWith("data:image/svg+xml"), true);
  import_strict.default.equal(avatarSrc("\u043C\u0443\u0441\u043E\u0440"), "");
});
(0, import_node_test.test)("\u0430\u0432\u0430\u0442\u0430\u0440\u044B: \u043F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E \u0441\u0442\u0430\u0431\u0438\u043B\u044C\u043D\u044B\u0439 \u0438 \u0434\u043E\u043F\u0443\u0441\u0442\u0438\u043C\u044B\u0439, \xAB\u043E \u0441\u0435\u0431\u0435\xBB \u0447\u0438\u0441\u0442\u0438\u0442\u0441\u044F", () => {
  import_strict.default.equal(defaultAvatar("abc"), defaultAvatar("abc"));
  import_strict.default.equal(isValidAvatar(defaultAvatar("abc")), true);
  import_strict.default.equal(nameColor("u1"), nameColor("u1"));
  import_strict.default.equal(cleanAbout("  \u0441\u0442\u0440\u043E\u044E   \u0437\u0430\u043C\u043A\u0438 \n "), "\u0441\u0442\u0440\u043E\u044E \u0437\u0430\u043C\u043A\u0438");
  import_strict.default.equal(cleanAbout("\u044F".repeat(200)).length, 80);
});
(0, import_node_test.test)("\u0441\u043A\u043B\u043E\u043D\u0435\u043D\u0438\u0435: \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A, \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430, \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432", () => {
  const f = ["\u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A", "\u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430", "\u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432"];
  import_strict.default.deepEqual(
    [1, 2, 5, 11, 12, 21, 22, 25, 111].map((n) => plural(n, f)),
    [
      "\u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A",
      "\u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430",
      "\u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432",
      "\u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432",
      "\u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432",
      "\u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A",
      "\u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430",
      "\u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432",
      "\u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432"
    ]
  );
});
(0, import_node_test.test)("TURN: \u043F\u0443\u0441\u0442\u043E\u0439 \u0441\u043F\u0438\u0441\u043E\u043A = \u0442\u043E\u043B\u044C\u043A\u043E STUN, \u043E\u0448\u0438\u0431\u043E\u0447\u043D\u044B\u0435 \u0437\u0430\u043F\u0438\u0441\u0438 \u043E\u0442\u0431\u0440\u0430\u0441\u044B\u0432\u0430\u044E\u0442\u0441\u044F", () => {
  import_strict.default.equal(buildIceServers([]).length, 1);
  import_strict.default.equal(hasTurn([]), false);
  const good = { urls: ["turn:h:80", "turns:h:443?transport=tcp"], username: "u", credential: "p" };
  const bad = [
    { urls: ["http://h"], username: "u", credential: "p" },
    { urls: ["turn:h:80"], username: "", credential: "p" },
    { urls: ["turn:h:80", "oops"], username: "u", credential: "p" }
  ];
  import_strict.default.deepEqual(
    validTurn([good, ...bad]).map((t) => t.urls),
    [good.urls, ["turn:h:80"]]
  );
  import_strict.default.equal(buildIceServers([good]).length, 2);
});
(0, import_node_test.test)("\u0437\u0432\u043E\u043D\u043A\u0438: \u043F\u0440\u0438\u0447\u0438\u043D\u0430 \xAB\u043D\u0435\u0442 \u0441\u0432\u044F\u0437\u0438\xBB \u043F\u043E\u043D\u044F\u0442\u043D\u0430", () => {
  import_strict.default.match(explainFailure({ host: 2, srflx: 0, relay: 0 }, false), /блокирует.*TURN/);
  import_strict.default.match(explainFailure({ host: 2, srflx: 1, relay: 0 }, false), /строгий роутер/);
  import_strict.default.match(explainFailure({ host: 2, srflx: 1, relay: 0 }, true), /не отвечает/);
  import_strict.default.match(explainFailure({ host: 2, srflx: 1, relay: 2 }, true), /даже через сервер/);
});
