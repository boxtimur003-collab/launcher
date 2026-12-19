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

// tests/gamedata.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));
var import_node_fs2 = __toESM(require("node:fs"));
var import_node_os = __toESM(require("node:os"));
var import_node_path2 = __toESM(require("node:path"));
var import_node_zlib2 = __toESM(require("node:zlib"));

// src/main/gamedata.ts
var import_node_fs = __toESM(require("node:fs"));
var import_node_path = __toESM(require("node:path"));

// src/main/nbt.ts
var import_node_zlib = __toESM(require("node:zlib"));
function parseNbt(input) {
  const buf = input[0] === 31 && input[1] === 139 ? import_node_zlib.default.gunzipSync(input) : input;
  let pos = 0;
  const take = (n) => {
    if (n < 0 || pos + n > buf.length) throw new Error("\u041F\u043E\u0432\u0440\u0435\u0436\u0434\u0451\u043D\u043D\u044B\u0439 NBT-\u0444\u0430\u0439\u043B.");
    pos += n;
    return buf.subarray(pos - n, pos);
  };
  const u8 = () => take(1).readUInt8(0);
  const i32 = () => take(4).readInt32BE(0);
  const str = () => take(take(2).readUInt16BE(0));
  const read2 = (type, depth) => {
    if (depth > 64) throw new Error("\u041F\u043E\u0432\u0440\u0435\u0436\u0434\u0451\u043D\u043D\u044B\u0439 NBT-\u0444\u0430\u0439\u043B.");
    switch (type) {
      case 1:
        return { type, value: take(1).readInt8(0) };
      case 2:
        return { type, value: take(2).readInt16BE(0) };
      case 3:
        return { type, value: i32() };
      case 4:
        return { type, value: take(8).readBigInt64BE(0) };
      case 5:
        return { type, value: take(4).readFloatBE(0) };
      case 6:
        return { type, value: take(8).readDoubleBE(0) };
      case 7:
        return { type, value: Buffer.from(take(i32())) };
      case 8: {
        const raw = Buffer.from(str());
        return { type, value: raw.toString("utf8"), raw };
      }
      case 9: {
        const itemType = u8();
        const n = i32();
        const value = [];
        for (let i = 0; i < n; i++) value.push(read2(itemType, depth + 1));
        return { type, itemType, value };
      }
      case 10: {
        const value = /* @__PURE__ */ new Map();
        for (let t = u8(); t !== 0; t = u8()) {
          const name = str().toString("utf8");
          value.set(name, read2(t, depth + 1));
        }
        return { type, value };
      }
      case 11: {
        const n = i32();
        const value = [];
        for (let i = 0; i < n; i++) value.push(i32());
        return { type, value };
      }
      case 12: {
        const n = i32();
        const value = [];
        for (let i = 0; i < n; i++) value.push(take(8).readBigInt64BE(0));
        return { type, value };
      }
      default:
        throw new Error("\u041F\u043E\u0432\u0440\u0435\u0436\u0434\u0451\u043D\u043D\u044B\u0439 NBT-\u0444\u0430\u0439\u043B.");
    }
  };
  if (u8() !== 10) throw new Error("\u041F\u043E\u0432\u0440\u0435\u0436\u0434\u0451\u043D\u043D\u044B\u0439 NBT-\u0444\u0430\u0439\u043B.");
  str();
  return read2(10, 0).value;
}
function writeNbt(root) {
  const out = [];
  const num = (n, fn) => {
    const b = Buffer.alloc(n);
    fn(b);
    out.push(b);
  };
  const u8 = (v) => num(1, (b) => b.writeUInt8(v));
  const i32 = (v) => num(4, (b) => b.writeInt32BE(v));
  const i64 = (v) => num(8, (b) => b.writeBigInt64BE(v));
  const str = (s) => {
    num(2, (b) => b.writeUInt16BE(s.length));
    out.push(s);
  };
  const write = (t) => {
    switch (t.type) {
      case 1:
        return num(1, (b) => b.writeInt8(t.value));
      case 2:
        return num(2, (b) => b.writeInt16BE(t.value));
      case 3:
        return i32(t.value);
      case 4:
        return i64(t.value);
      case 5:
        return num(4, (b) => b.writeFloatBE(t.value));
      case 6:
        return num(8, (b) => b.writeDoubleBE(t.value));
      case 7:
        i32(t.value.length);
        out.push(t.value);
        return;
      case 8:
        return str(t.raw ?? Buffer.from(t.value, "utf8"));
      case 9:
        u8(t.itemType);
        i32(t.value.length);
        t.value.forEach(write);
        return;
      case 10:
        for (const [k, v] of t.value) {
          u8(v.type);
          str(Buffer.from(k, "utf8"));
          write(v);
        }
        return u8(0);
      case 11:
        i32(t.value.length);
        t.value.forEach(i32);
        return;
      case 12:
        i32(t.value.length);
        t.value.forEach(i64);
        return;
    }
  };
  u8(10);
  str(Buffer.alloc(0));
  write({ type: 10, value: root });
  return Buffer.concat(out);
}

// src/main/gamedata.ts
var SKIP_TOP = /* @__PURE__ */ new Set([
  "logs",
  "crash-reports",
  "natives",
  ".fabric",
  ".mixin.out",
  "timor-instance.json",
  "timor-icon.png",
  "timor-backups"
]);
var BACKUP_DIR = "timor-backups";
function stamp() {
  return (/* @__PURE__ */ new Date()).toISOString().slice(0, 19).replace(/[:T]/g, "-");
}
function mtime(file) {
  try {
    return import_node_fs.default.statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}
async function copyTree(from, to, stats, newerWins = false, seen = /* @__PURE__ */ new Set()) {
  try {
    const st = await import_node_fs.default.promises.stat(from);
    if (st.isDirectory()) {
      const real = await import_node_fs.default.promises.realpath(from);
      if (seen.has(real)) return;
      seen.add(real);
      await import_node_fs.default.promises.mkdir(to, { recursive: true });
      for (const name of await import_node_fs.default.promises.readdir(from)) {
        if (name === "session.lock") continue;
        await copyTree(import_node_path.default.join(from, name), import_node_path.default.join(to, name), stats, newerWins, seen);
      }
      seen.delete(real);
    } else if (!import_node_fs.default.existsSync(to) || newerWins && st.mtimeMs > mtime(to) + 2e3) {
      await import_node_fs.default.promises.copyFile(from, to);
      await import_node_fs.default.promises.utimes(to, st.atime, st.mtime);
      stats.copied++;
    }
  } catch (e) {
    stats.errors.push(`${import_node_path.default.basename(from)}: ${e.message}`);
  }
}
function backup(dest, rel, tag) {
  const target = import_node_path.default.join(dest, BACKUP_DIR, tag, rel);
  import_node_fs.default.mkdirSync(import_node_path.default.dirname(target), { recursive: true });
  import_node_fs.default.renameSync(import_node_path.default.join(dest, rel), target);
}
var NEWER_WINS = /* @__PURE__ */ new Set(["servers.dat", "options.txt"]);
var MAP_DIRS = /* @__PURE__ */ new Set(["XaeroWaypoints", "XaeroWorldMap", "journeymap"]);
function hasMods(dir) {
  return import_node_fs.default.existsSync(dir) && import_node_fs.default.readdirSync(dir).some((f) => /\.jar(\.disabled)?$/i.test(f));
}
async function transferGameData(src, dest, onStep, skip = () => false) {
  const stats = { copied: 0, errors: [] };
  const tag = stamp();
  import_node_fs.default.mkdirSync(dest, { recursive: true });
  for (const name of import_node_fs.default.readdirSync(src)) {
    if (SKIP_TOP.has(name) || skip(name)) continue;
    onStep?.(name);
    const from = import_node_path.default.join(src, name);
    const to = import_node_path.default.join(dest, name);
    if (name === "mods" && hasMods(to)) continue;
    if (name === "saves" && import_node_fs.default.existsSync(to)) {
      for (const world of import_node_fs.default.readdirSync(from)) {
        const wFrom = import_node_path.default.join(from, world);
        const wTo = import_node_path.default.join(to, world);
        const newer = mtime(import_node_path.default.join(wFrom, "level.dat")) > mtime(import_node_path.default.join(wTo, "level.dat"));
        if (import_node_fs.default.existsSync(wTo) && !newer) continue;
        try {
          if (import_node_fs.default.existsSync(wTo)) backup(dest, import_node_path.default.join("saves", world), tag);
          await copyTree(wFrom, wTo, stats);
        } catch (e) {
          stats.errors.push(`\u043C\u0438\u0440 ${world}: ${e.message}`);
        }
      }
      continue;
    }
    if (NEWER_WINS.has(name) && import_node_fs.default.existsSync(to) && mtime(from) > mtime(to)) {
      try {
        backup(dest, name, tag);
      } catch (e) {
        stats.errors.push(`${name}: ${e.message}`);
      }
    }
    await copyTree(from, to, stats, MAP_DIRS.has(name));
  }
  return stats;
}
var PLAYER_DIRS = [
  ["playerdata", ".dat"],
  ["players/data", ".dat"],
  ["advancements", ".json"],
  ["players/advancements", ".json"],
  ["stats", ".json"],
  ["players/stats", ".json"]
];
function uuidFromInts(a) {
  const hex = a.map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
function worldOwner(worldDir) {
  try {
    const root = parseNbt(import_node_fs.default.readFileSync(import_node_path.default.join(worldDir, "level.dat")));
    const data = root.get("Data");
    if (data?.type !== 10) return null;
    const single = data.value.get("singleplayer_uuid");
    if (single?.type === 11) return uuidFromInts(single.value);
    const player = data.value.get("Player");
    if (player?.type !== 10) return null;
    const id = player.value.get("UUID");
    if (id?.type === 11) return uuidFromInts(id.value);
    const most = player.value.get("UUIDMost");
    const least = player.value.get("UUIDLeast");
    if (most?.type === 4 && least?.type === 4) {
      const half = (v) => [Number(v >> 32n), Number(v & 0xffffffffn)];
      return uuidFromInts([...half(most.value), ...half(least.value)]);
    }
    return null;
  } catch {
    return null;
  }
}
function adoptPlayerData(gameDir, uuid) {
  const saves = import_node_path.default.join(gameDir, "saves");
  if (!import_node_fs.default.existsSync(saves)) return 0;
  let n = 0;
  for (const world of import_node_fs.default.readdirSync(saves)) {
    const dir = import_node_path.default.join(saves, world);
    const owner = worldOwner(dir);
    if (!owner || owner === uuid) continue;
    for (const [sub, ext] of PLAYER_DIRS) {
      const from = import_node_path.default.join(dir, sub, owner + ext);
      const to = import_node_path.default.join(dir, sub, uuid + ext);
      if (import_node_fs.default.existsSync(from) && !import_node_fs.default.existsSync(to)) {
        import_node_fs.default.copyFileSync(from, to);
        n++;
      }
    }
  }
  return n;
}
function readServerTags(gameDir) {
  const file = import_node_path.default.join(gameDir, "servers.dat");
  const root = import_node_fs.default.existsSync(file) ? parseNbt(import_node_fs.default.readFileSync(file)) : /* @__PURE__ */ new Map();
  const servers = root.get("servers");
  return { root, list: servers?.type === 9 ? servers.value : [] };
}
function text(t, key) {
  const v = t.type === 10 ? t.value.get(key) : void 0;
  return v?.type === 8 ? v.value : "";
}
function listServers(gameDir) {
  return readServerTags(gameDir).list.map((t) => ({
    name: text(t, "name"),
    address: text(t, "ip")
  }));
}
function saveServers(gameDir, root, list) {
  root.set("servers", { type: 9, itemType: 10, value: list });
  const file = import_node_path.default.join(gameDir, "servers.dat");
  import_node_fs.default.mkdirSync(gameDir, { recursive: true });
  import_node_fs.default.writeFileSync(file + ".tmp", writeNbt(root));
  import_node_fs.default.renameSync(file + ".tmp", file);
}
function addServer(gameDir, name, address) {
  const ip = address.trim();
  if (!ip || /\s/.test(ip)) throw new Error("\u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u0430\u0434\u0440\u0435\u0441 \u0441\u0435\u0440\u0432\u0435\u0440\u0430 \u0431\u0435\u0437 \u043F\u0440\u043E\u0431\u0435\u043B\u043E\u0432.");
  const { root, list } = readServerTags(gameDir);
  list.push({
    type: 10,
    value: /* @__PURE__ */ new Map([
      ["name", { type: 8, value: name.trim() || ip }],
      ["ip", { type: 8, value: ip }]
    ])
  });
  saveServers(gameDir, root, list);
}
function removeServer(gameDir, index) {
  const { root, list } = readServerTags(gameDir);
  if (index < 0 || index >= list.length) throw new Error("\u0421\u0435\u0440\u0432\u0435\u0440 \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D.");
  list.splice(index, 1);
  saveServers(gameDir, root, list);
}

// tests/gamedata.test.ts
var tmp = () => import_node_fs2.default.mkdtempSync(import_node_path2.default.join(import_node_os.default.tmpdir(), "timor-"));
function put(root, rel, data, time) {
  const file = import_node_path2.default.join(root, rel);
  import_node_fs2.default.mkdirSync(import_node_path2.default.dirname(file), { recursive: true });
  import_node_fs2.default.writeFileSync(file, data);
  if (time) import_node_fs2.default.utimesSync(file, time, time);
}
var read = (root, rel) => import_node_fs2.default.readFileSync(import_node_path2.default.join(root, rel), "utf8");
(0, import_node_test.test)("\u043F\u0435\u0440\u0435\u043D\u043E\u0441 \u043A\u043E\u043F\u0438\u0440\u0443\u0435\u0442 \u0441\u0435\u0440\u0432\u0435\u0440\u044B, \u043C\u0438\u0440\u044B \u0438 \u043A\u0430\u0440\u0442\u044B, \u043D\u043E \u043D\u0435 \u043B\u043E\u0433\u0438", async () => {
  const src = tmp();
  const dest = tmp();
  put(src, "servers.dat", "S");
  put(src, "saves/World/level.dat", "L");
  put(src, "saves/World/session.lock", "x");
  put(src, "XaeroWaypoints/a.txt", "w");
  put(src, "logs/latest.log", "log");
  const r = await transferGameData(src, dest);
  import_strict.default.equal(r.errors.length, 0);
  import_strict.default.equal(r.copied, 3);
  import_strict.default.equal(read(dest, "XaeroWaypoints/a.txt"), "w");
  import_strict.default.ok(!import_node_fs2.default.existsSync(import_node_path2.default.join(dest, "logs")));
  import_strict.default.ok(!import_node_fs2.default.existsSync(import_node_path2.default.join(dest, "saves/World/session.lock")));
});
(0, import_node_test.test)("\u043F\u043E\u0432\u0442\u043E\u0440\u043D\u044B\u0439 \u043F\u0435\u0440\u0435\u043D\u043E\u0441: \u043D\u043E\u0432\u044B\u0439 \u043C\u0438\u0440 \u0438\u0437 Prism \u0437\u0430\u043C\u0435\u043D\u044F\u0435\u0442 \u0441\u0442\u0430\u0440\u044B\u0439 \u0441 \u0440\u0435\u0437\u0435\u0440\u0432\u043D\u043E\u0439 \u043A\u043E\u043F\u0438\u0435\u0439", async () => {
  const src = tmp();
  const dest = tmp();
  put(src, "saves/A/level.dat", "prism-new", 2e6);
  put(dest, "saves/A/level.dat", "ours-old", 1e6);
  put(src, "saves/B/level.dat", "prism-old", 1e6);
  put(dest, "saves/B/level.dat", "ours-new", 2e6);
  await transferGameData(src, dest);
  import_strict.default.equal(read(dest, "saves/A/level.dat"), "prism-new");
  import_strict.default.equal(read(dest, "saves/B/level.dat"), "ours-new");
  const [tag] = import_node_fs2.default.readdirSync(import_node_path2.default.join(dest, "timor-backups"));
  import_strict.default.equal(read(dest, `timor-backups/${tag}/saves/A/level.dat`), "ours-old");
});
(0, import_node_test.test)("servers.dat: \u0447\u0442\u0435\u043D\u0438\u0435, \u0434\u043E\u0431\u0430\u0432\u043B\u0435\u043D\u0438\u0435, \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u0435", () => {
  const dir = tmp();
  addServer(dir, "\u041C\u043E\u0439", "play.example.com");
  addServer(dir, "", "two.example.com:25566");
  import_strict.default.deepEqual(listServers(dir), [
    { name: "\u041C\u043E\u0439", address: "play.example.com" },
    { name: "two.example.com:25566", address: "two.example.com:25566" }
  ]);
  removeServer(dir, 0);
  import_strict.default.equal(listServers(dir).length, 1);
});
(0, import_node_test.test)("NBT: \u0437\u0430\u043F\u0438\u0441\u044C \u043F\u043E\u0441\u043B\u0435 \u0447\u0442\u0435\u043D\u0438\u044F \u0434\u0430\u0451\u0442 \u0442\u0435 \u0436\u0435 \u0431\u0430\u0439\u0442\u044B", () => {
  const root = /* @__PURE__ */ new Map([
    ["b", { type: 1, value: -1 }],
    ["l", { type: 4, value: -5n }],
    ["f", { type: 5, value: 0.5 }],
    ["ints", { type: 11, value: [1, -2] }],
    ["list", { type: 9, itemType: 8, value: [{ type: 8, value: "x" }] }]
  ]);
  const a = writeNbt(root);
  import_strict.default.deepEqual(writeNbt(parseNbt(a)), a);
});
(0, import_node_test.test)("\u043F\u0440\u043E\u0433\u0440\u0435\u0441\u0441 \u0445\u043E\u0437\u044F\u0438\u043D\u0430 \u043C\u0438\u0440\u0430 \u043A\u043E\u043F\u0438\u0440\u0443\u0435\u0442\u0441\u044F \u043F\u043E\u0434 offline-UUID \u0431\u0435\u0437 \u043F\u0435\u0440\u0435\u0437\u0430\u043F\u0438\u0441\u0438", () => {
  const game = tmp();
  const owner = "00000001-0000-0002-0000-000300000004";
  const me = "aaaaaaaa-0000-0000-0000-000000000000";
  const level = writeNbt(
    /* @__PURE__ */ new Map([
      [
        "Data",
        {
          type: 10,
          value: /* @__PURE__ */ new Map([
            [
              "Player",
              { type: 10, value: /* @__PURE__ */ new Map([["UUID", { type: 11, value: [1, 2, 3, 4] }]]) }
            ]
          ])
        }
      ]
    ])
  );
  put(game, "saves/W/level.dat", import_node_zlib2.default.gzipSync(level));
  put(game, `saves/W/playerdata/${owner}.dat`, "inv");
  put(game, `saves/W/advancements/${owner}.json`, "adv");
  import_strict.default.equal(adoptPlayerData(game, me), 2);
  import_strict.default.equal(read(game, `saves/W/playerdata/${me}.dat`), "inv");
  import_strict.default.equal(adoptPlayerData(game, me), 0);
});
