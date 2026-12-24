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

// tests/activity.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));

// src/shared/types.ts
var LOADER_LABEL = {
  vanilla: "Vanilla",
  fabric: "Fabric",
  forge: "Forge",
  quilt: "Quilt",
  neoforge: "NeoForge"
};

// src/shared/activity.ts
var MENU = { where: "menu" };
var RE_INTEGRATED = /Starting integrated minecraft server/i;
var RE_CONNECT = /Connecting to ([^\s,]+), (\d{1,5})\s*$/;
var RE_LAN = /(?:Started serving on|Local game hosted on port) \[?(\d{1,5})\]?/i;
var RE_STOP = /\]: Stopping server\s*$/;
function isPort(n) {
  return Number.isInteger(n) && n >= 1 && n <= 65535;
}
function nextActivity(prev, line) {
  if (RE_INTEGRATED.test(line)) return { where: "single" };
  const lan = RE_LAN.exec(line);
  if (lan && isPort(Number(lan[1]))) {
    return {
      where: "lan",
      world: prev.where === "single" || prev.where === "lan" ? prev.world : void 0,
      lanPort: Number(lan[1])
    };
  }
  const conn = RE_CONNECT.exec(line);
  if (conn && isPort(Number(conn[2])) && conn[1].length <= 120) {
    const port = Number(conn[2]);
    return { where: "server", server: port === 25565 ? conn[1] : `${conn[1]}:${port}` };
  }
  if (RE_STOP.test(line) && prev.where !== "menu") return MENU;
  return prev;
}
function versionLabel(p) {
  if (!p.mc) return "Minecraft";
  return p.loader && p.loader !== "vanilla" ? `${LOADER_LABEL[p.loader]} ${p.mc}` : p.mc;
}
function describePlaying(p) {
  const v = p.mc ? versionLabel(p) : p.game ?? "Minecraft";
  switch (p.where) {
    case "single":
      return `\u0418\u0433\u0440\u0430\u0435\u0442 \u0432 ${v} \xB7 ${p.world ? `\u043C\u0438\u0440 \xAB${p.world}\xBB` : "\u043E\u0434\u0438\u043D\u043E\u0447\u043D\u044B\u0439 \u043C\u0438\u0440"}`;
    case "server":
      return `\u0418\u0433\u0440\u0430\u0435\u0442 \u0432 ${v} \xB7 \u0441\u0435\u0440\u0432\u0435\u0440 ${p.server ?? ""}`.trim();
    case "lan":
      return `\u0418\u0433\u0440\u0430\u0435\u0442 \u0432 ${v} \xB7 \u043C\u0438\u0440 \u043E\u0442\u043A\u0440\u044B\u0442 \u0434\u043B\u044F \u0441\u0435\u0442\u0438${p.world ? ` (\xAB${p.world}\xBB)` : ""}`;
    default:
      return `\u0418\u0433\u0440\u0430\u0435\u0442 \u0432 ${v}`;
  }
}
var HOST_RE = /^[A-Za-z0-9]([A-Za-z0-9._-]{0,251}[A-Za-z0-9])?$/;
function parseHostPort(raw) {
  const m = /^([^:\s]+)(?::(\d{1,5}))?$/.exec(raw.trim());
  if (!m || !HOST_RE.test(m[1])) return null;
  const port = m[2] ? Number(m[2]) : 25565;
  return isPort(port) ? { host: m[1], port } : null;
}
function joinTarget(p) {
  if (!p) return null;
  if (p.where === "server" && p.server && publicServer(p.server)) return parseHostPort(p.server);
  if (p.where === "lan" && p.lan) return parseHostPort(p.lan);
  return null;
}
function publicServer(raw) {
  const target = parseHostPort(raw);
  if (!target) return false;
  const host = target.host.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || /\.(local|lan|internal|home|localhost)$/.test(host)) return false;
  const parts = host.split(".");
  if (parts.every((part) => /^\d+$/.test(part))) {
    if (parts.length !== 4 || parts.some((p) => Number(p) > 255 || p.length > 1 && p.startsWith("0")))
      return false;
    const [a, b] = parts.map(Number);
    return a !== 0 && a !== 10 && a !== 127 && a < 224 && !(a === 169 && b === 254) && !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && b === 168) && !(a === 100 && b >= 64 && b <= 127);
  }
  return !/^(?:0x[0-9a-f]+|[0-9]+)(?:\.(?:0x[0-9a-f]+|[0-9]+))*$/i.test(host);
}
function parseModActivity(raw, startedAt, now = Date.now()) {
  if (!raw || typeof raw !== "object") return null;
  const a = raw;
  if (typeof a.at !== "number" || a.at < startedAt || a.at < now - 5e3 || a.at > now + 1e3)
    return null;
  if (a.where === "menu") return MENU;
  if (a.where === "server" && typeof a.server === "string" && parseHostPort(a.server)) {
    return { where: "server", server: a.server.slice(0, 130) };
  }
  const world = typeof a.world === "string" ? a.world.trim().slice(0, 40) : void 0;
  const session = typeof a.session === "string" && /^[a-f0-9-]{36}$/.test(a.session) ? a.session : void 0;
  if (a.where === "single") return { where: "single", world, ...session ? { session } : {} };
  if (a.where === "lan" && typeof a.lanPort === "number" && isPort(a.lanPort))
    return { where: "lan", world, lanPort: a.lanPort, ...session ? { session } : {} };
  return null;
}
function sameLan(a, b) {
  const pa = a.split(".");
  const pb = b.split(".");
  if (pa.length !== 4 || pb.length !== 4) return false;
  return pa[0] === pb[0] && pa[1] === pb[1] && pa[2] === pb[2];
}
function buildStatus(inst, activity, share) {
  if (!inst) return { state: "online" };
  if (!share) return { state: "playing" };
  const out = {
    state: "playing",
    game: inst.name.slice(0, 80),
    mc: inst.mcVersion.slice(0, 20),
    loader: inst.loader
  };
  if (inst.loaderVersion) out["lv"] = inst.loaderVersion.slice(0, 40);
  if (inst.packProject) out["pack"] = inst.packProject.slice(0, 64);
  const a = activity ?? MENU;
  out["where"] = a.where;
  if (a.world) out["world"] = a.world.slice(0, 40);
  if (a.where === "server" && a.server && publicServer(a.server))
    out["server"] = a.server.slice(0, 130);
  if (a.where === "lan" && a.lanPort) out["lan"] = `127.0.0.1:${a.lanPort}`;
  return out;
}

// tests/activity.test.ts
(0, import_node_test.test)("\u043B\u043E\u0433: \u043E\u0434\u0438\u043D\u043E\u0447\u043D\u044B\u0439 \u043C\u0438\u0440, \u0441\u0435\u0440\u0432\u0435\u0440, \u043C\u0438\u0440 \u043F\u043E \u0441\u0435\u0442\u0438, \u0432\u044B\u0445\u043E\u0434", () => {
  let a = nextActivity(
    MENU,
    "[12:00:01] [Server thread/INFO]: Starting integrated minecraft server version 1.20.1"
  );
  import_strict.default.equal(a.where, "single");
  a = nextActivity(a, "[12:05:00] [Render thread/INFO]: [CHAT] Local game hosted on port [51234]");
  import_strict.default.deepEqual([a.where, a.lanPort], ["lan", 51234]);
  a = nextActivity(a, "[12:09:00] [Server thread/INFO]: Stopping server");
  import_strict.default.equal(a.where, "menu");
  a = nextActivity(a, "[12:10:00] [Render thread/INFO]: Connecting to play.example.com, 25565");
  import_strict.default.deepEqual([a.where, a.server], ["server", "play.example.com"]);
  a = nextActivity(a, "[12:11:00] [Render thread/INFO]: Connecting to 10.0.0.5, 25570");
  import_strict.default.equal(a.server, "10.0.0.5:25570");
});
(0, import_node_test.test)("\u043B\u043E\u0433: \u043F\u043E\u0441\u0442\u043E\u0440\u043E\u043D\u043D\u0438\u0435 \u0441\u0442\u0440\u043E\u043A\u0438 \u0441\u043E\u0441\u0442\u043E\u044F\u043D\u0438\u0435 \u043D\u0435 \u043C\u0435\u043D\u044F\u044E\u0442", () => {
  const a = nextActivity(MENU, "Loading mods");
  import_strict.default.equal(a, MENU);
});
(0, import_node_test.test)("\u0430\u0434\u0440\u0435\u0441 \u0434\u043B\u044F \u0432\u0445\u043E\u0434\u0430 \u043F\u0440\u043E\u0432\u0435\u0440\u044F\u0435\u0442\u0441\u044F", () => {
  import_strict.default.deepEqual(parseHostPort("play.example.com"), { host: "play.example.com", port: 25565 });
  import_strict.default.deepEqual(parseHostPort("192.168.0.4:51234"), { host: "192.168.0.4", port: 51234 });
  import_strict.default.equal(parseHostPort("x y"), null);
  import_strict.default.equal(parseHostPort("host:99999"), null);
  import_strict.default.equal(parseHostPort("--server evil"), null);
  import_strict.default.equal(parseHostPort("-bad.host"), null);
});
(0, import_node_test.test)("\u043F\u0440\u0438\u0441\u043E\u0435\u0434\u0438\u043D\u0438\u0442\u044C\u0441\u044F \u043C\u043E\u0436\u043D\u043E \u0442\u043E\u043B\u044C\u043A\u043E \u043D\u0430 \u0441\u0435\u0440\u0432\u0435\u0440 \u0438\u043B\u0438 \u0432 \u043C\u0438\u0440 \u043F\u043E \u0441\u0435\u0442\u0438", () => {
  import_strict.default.equal(joinTarget({ where: "single" }), null);
  import_strict.default.equal(joinTarget({ where: "menu" }), null);
  import_strict.default.deepEqual(joinTarget({ where: "server", server: "a.b:1234" }), {
    host: "a.b",
    port: 1234
  });
  import_strict.default.deepEqual(joinTarget({ where: "lan", lan: "192.168.1.2:4000" }), {
    host: "192.168.1.2",
    port: 4e3
  });
});
(0, import_node_test.test)("\u0441\u0442\u0430\u0442\u0443\u0441: \u043F\u0440\u0438\u0432\u0430\u0442\u043D\u043E\u0441\u0442\u044C \u0438 \u0441\u043E\u0434\u0435\u0440\u0436\u0438\u043C\u043E\u0435", () => {
  const inst = {
    name: "\u041C\u043E\u044F",
    mcVersion: "1.20.1",
    loader: "fabric",
    loaderVersion: "0.15",
    packProject: "abc"
  };
  import_strict.default.deepEqual(buildStatus(null, null, true), { state: "online" });
  import_strict.default.deepEqual(buildStatus(inst, null, false), { state: "playing" });
  const s = buildStatus(inst, { where: "server", server: "x.y" }, true);
  import_strict.default.equal(s["server"], "x.y");
  import_strict.default.equal(s["pack"], "abc");
  import_strict.default.equal(
    buildStatus(inst, { where: "lan", lanIp: "192.168.0.2", lanPort: 5 }, true)["lan"],
    "127.0.0.1:5"
  );
  import_strict.default.match(describePlaying({ ...s, game: "\u041C\u043E\u044F" }), /Fabric 1\.20\.1 · сервер x\.y/);
});
(0, import_node_test.test)("\u043E\u0434\u043D\u0430 \u0441\u0435\u0442\u044C", () => {
  import_strict.default.equal(sameLan("192.168.1.5", "192.168.1.77"), true);
  import_strict.default.equal(sameLan("192.168.1.5", "192.168.2.5"), false);
});
(0, import_node_test.test)("private IPs are not transmitted to friends", () => {
  for (const host of [
    "127.0.0.1",
    "10.0.0.5:25570",
    "169.254.2.3",
    "172.16.0.1",
    "192.168.1.1",
    "100.64.1.3",
    "foo.local",
    "localhost",
    "2130706433",
    "0x7f.0.0.1"
  ]) {
    import_strict.default.equal(publicServer(host), false, host);
    import_strict.default.equal(joinTarget({ where: "server", server: host }), null);
  }
  import_strict.default.ok(publicServer("play.example.com:25566"));
  import_strict.default.ok(publicServer("8.8.8.8"));
});
(0, import_node_test.test)("mod status is authoritative but only while fresh and in this game session", () => {
  import_strict.default.deepEqual(
    parseModActivity({ at: 1e4, where: "single", world: "\u041C\u043E\u0439 \u043C\u0438\u0440" }, 9e3, 10010),
    { where: "single", world: "\u041C\u043E\u0439 \u043C\u0438\u0440" }
  );
  import_strict.default.deepEqual(
    parseModActivity({ at: 1e4, where: "lan", world: "\u041C\u043E\u0439 \u043C\u0438\u0440", lanPort: 51234 }, 9e3, 10010),
    { where: "lan", world: "\u041C\u043E\u0439 \u043C\u0438\u0440", lanPort: 51234 }
  );
  import_strict.default.equal(parseModActivity({ at: 5e3, where: "single" }, 9e3, 10010), null);
  import_strict.default.equal(parseModActivity({ at: 1e4, where: "lan", lanPort: 99999 }, 9e3, 10010), null);
  import_strict.default.equal(parseModActivity({ at: 1e4, where: "menu" }, 9e3, 10010), MENU);
});
(0, import_node_test.test)("local session ID identifies the loaded world but is never published", () => {
  const session = "3ab9291e-e6ae-46c9-90dc-82a06bf7707a";
  const world = parseModActivity(
    { at: 1e4, where: "single", world: "\u041E\u0434\u0438\u043D", session },
    9e3,
    10010
  );
  import_strict.default.equal(world?.session, session);
  const published = buildStatus(
    { name: "Minecraft", mcVersion: "1.21.11", loader: "fabric", loaderVersion: "0.20.1" },
    world,
    true
  );
  import_strict.default.equal(published.session, void 0);
});
