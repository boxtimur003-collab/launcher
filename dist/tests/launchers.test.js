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

// tests/launchers.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));
var import_node_fs2 = __toESM(require("node:fs"));
var import_node_os = __toESM(require("node:os"));
var import_node_path2 = __toESM(require("node:path"));

// src/main/launchers.ts
var import_node_fs = __toESM(require("node:fs"));
var import_node_path = __toESM(require("node:path"));
var SKIP_WALK = /* @__PURE__ */ new Set([
  "assets",
  "libraries",
  "runtime",
  "java",
  "jre",
  "natives",
  "bin",
  "saves",
  "mods",
  "config",
  "logs",
  "resourcepacks",
  "shaderpacks",
  "screenshots"
]);
function isLauncherFile(dirName, name) {
  return /^(versions|libraries|assets|runtime|home|bin|java|jre|natives|instances|cache)$/i.test(name) || /^(launcher|tlauncher|richlauncher|webcache|usercache)/i.test(name) || /\.(exe|jar)$/i.test(name) || /(account|token|credential)/i.test(name) || name === `${dirName}.json`;
}
function entries(dir) {
  try {
    return import_node_fs.default.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}
function countMods(dir) {
  return entries(import_node_path.default.join(dir, "mods")).filter((e) => /\.jar$/i.test(e.name)).length;
}
function countWorlds(dir) {
  return entries(import_node_path.default.join(dir, "saves")).filter(
    (e) => import_node_fs.default.existsSync(import_node_path.default.join(dir, "saves", e.name, "level.dat"))
  ).length;
}
var MC = /(?<![\d.])(1\.\d{1,2}(\.\d{1,2})?|2[6-9]\.\d(\.\d)?)(?![\d.])/;
function fromJson(file) {
  try {
    const j = JSON.parse(import_node_fs.default.readFileSync(file, "utf8"));
    const out = {};
    const str = (...keys) => keys.map((k) => j[k]).find((v) => typeof v === "string" && v !== "");
    const libs = Array.isArray(j["libraries"]) ? j["libraries"] : [];
    const patterns = [
      ["fabric", /^net\.fabricmc:fabric-loader:(.+)$/],
      ["quilt", /^org\.quiltmc:quilt-loader:(.+)$/],
      ["neoforge", /^net\.neoforged:neoforge:([^:]+)/],
      ["forge", /^net\.minecraftforge:(?:forge|fmlloader):[\d.]+-([^:]+)/]
    ];
    for (const lib of libs) {
      for (const [loader, re] of patterns) {
        const m = lib.name?.match(re);
        if (m && !out.loader) {
          out.loader = loader;
          out.loaderVersion = m[1];
        }
      }
    }
    const args = JSON.stringify(j["arguments"] ?? "");
    const neo = args.match(/--fml\.neoForgeVersion","([^"]+)"/);
    if (neo) {
      out.loader = "neoforge";
      out.loaderVersion = neo[1];
    }
    const declared = str("loader", "modLoader", "loaderType")?.toLowerCase();
    if (!out.loader && declared) {
      const found = ["neoforge", "fabric", "quilt", "forge"].find(
        (l) => declared.includes(l)
      );
      if (found) out.loader = found;
    }
    out.loaderVersion ??= str("loaderVersion", "modLoaderVersion") ?? null;
    const version = str("inheritsFrom", "gameVersion", "mcVersion", "minecraftVersion", "jar");
    const mc = (version ?? str("id", "version"))?.match(MC)?.[0];
    if (mc) out.mcVersion = mc;
    return out;
  } catch {
    return {};
  }
}
function fromLog(dir) {
  try {
    const text = import_node_fs.default.readFileSync(import_node_path.default.join(dir, "logs", "latest.log"), "utf8").slice(0, 6e4);
    const fabric = text.match(/Loading Minecraft (\S+) with (Fabric|Quilt) Loader (\S+)/);
    if (fabric) {
      return {
        mcVersion: fabric[1] ?? null,
        loader: fabric[2] === "Quilt" ? "quilt" : "fabric",
        loaderVersion: fabric[3] ?? null
      };
    }
    const out = {};
    const mc = text.match(/--fml\.mcVersion, ([\d.]+)/) ?? text.match(/server version ([\d.]+)\s/);
    if (mc?.[1]) out.mcVersion = mc[1];
    const neo = text.match(/--fml\.neoForgeVersion, ([^,\]\s]+)/);
    const forge = text.match(/--fml\.forgeVersion, ([^,\]\s]+)/);
    if (neo?.[1]) Object.assign(out, { loader: "neoforge", loaderVersion: neo[1] });
    else if (forge?.[1]) Object.assign(out, { loader: "forge", loaderVersion: forge[1] });
    return out;
  } catch {
    return {};
  }
}
function detectVersion(dir) {
  const name = import_node_path.default.basename(dir);
  const found = [];
  for (const f of [`${name}.json`, "instance.json", "profile.json", "modpack.json"]) {
    for (const base of [dir, import_node_path.default.dirname(dir)]) {
      const file = import_node_path.default.join(base, f);
      if (import_node_fs.default.existsSync(file)) found.push(fromJson(file));
    }
  }
  found.push(fromLog(dir));
  const versions = import_node_path.default.join(dir, "versions");
  const newest = entries(versions).map((e) => import_node_path.default.join(versions, e.name, `${e.name}.json`)).filter((f) => import_node_fs.default.existsSync(f)).sort((a, b) => import_node_fs.default.statSync(b).mtimeMs - import_node_fs.default.statSync(a).mtimeMs)[0];
  if (newest) found.push(fromJson(newest));
  const lower = name.toLowerCase();
  found.push({
    mcVersion: name.match(MC)?.[0] ?? null,
    loader: ["neoforge", "fabric", "quilt", "forge"].find((l) => lower.includes(l))
  });
  const mcVersion = found.find((f) => f.mcVersion)?.mcVersion ?? null;
  const withLoader = found.find((f) => f.loader && (!f.mcVersion || f.mcVersion === mcVersion));
  return {
    mcVersion,
    loader: withLoader?.loader ?? (countMods(dir) > 0 ? "fabric" : "vanilla"),
    loaderVersion: withLoader?.loaderVersion ?? null
  };
}
function scanLauncher(root) {
  const out = [];
  const walk = (dir, depth) => {
    const worlds = countWorlds(dir);
    const mods = countMods(dir);
    const servers = import_node_fs.default.existsSync(import_node_path.default.join(dir, "servers.dat"));
    if (worlds || mods || servers) {
      const base = import_node_path.default.basename(dir);
      out.push({
        folder: dir,
        name: dir === root ? `${base.replace(/^\./, "")} (\u043E\u0431\u0449\u0430\u044F \u043F\u0430\u043F\u043A\u0430)` : base,
        ...detectVersion(dir),
        worlds,
        mods,
        servers
      });
    }
    if (depth >= 3 || out.length >= 100) return;
    for (const e of entries(dir)) {
      if (e.isDirectory() && !SKIP_WALK.has(e.name.toLowerCase())) {
        walk(import_node_path.default.join(dir, e.name), depth + 1);
      }
    }
  };
  walk(root, 0);
  return out;
}

// tests/launchers.test.ts
function put(root, rel, data = "") {
  const file = import_node_path2.default.join(root, rel);
  import_node_fs2.default.mkdirSync(import_node_path2.default.dirname(file), { recursive: true });
  import_node_fs2.default.writeFileSync(file, data);
}
(0, import_node_test.test)("\u043D\u0430\u0445\u043E\u0434\u0438\u0442 \u043E\u0431\u0449\u0443\u044E .minecraft \u0438 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u044B\u0435 \u0441\u0431\u043E\u0440\u043A\u0438 \u0441 \u0432\u0435\u0440\u0441\u0438\u0435\u0439 \u0438 \u0437\u0430\u0433\u0440\u0443\u0437\u0447\u0438\u043A\u043E\u043C", () => {
  const root = import_node_fs2.default.mkdtempSync(import_node_path2.default.join(import_node_os.default.tmpdir(), "mc-"));
  put(root, "servers.dat");
  put(root, "saves/W/level.dat");
  put(root, "versions/Pack/mods/a.jar");
  put(
    root,
    "versions/Pack/Pack.json",
    JSON.stringify({
      inheritsFrom: "1.20.1",
      libraries: [{ name: "net.minecraftforge:fmlloader:1.20.1-47.2.0" }]
    })
  );
  put(root, "home/fab/mods/b.jar");
  put(root, "home/fab/logs/latest.log", "Loading Minecraft 1.21.11 with Fabric Loader 0.18.1");
  const found = scanLauncher(root);
  const by = (n) => found.find((f) => f.name === n);
  import_strict.default.equal(found.length, 3);
  import_strict.default.deepEqual(
    [by("Pack")?.mcVersion, by("Pack")?.loader, by("Pack")?.loaderVersion],
    ["1.20.1", "forge", "47.2.0"]
  );
  import_strict.default.deepEqual(
    [by("fab")?.mcVersion, by("fab")?.loader, by("fab")?.loaderVersion],
    ["1.21.11", "fabric", "0.18.1"]
  );
});
(0, import_node_test.test)("\u0441\u043B\u0443\u0436\u0435\u0431\u043D\u044B\u0435 \u0444\u0430\u0439\u043B\u044B \u0438 \u0442\u043E\u043A\u0435\u043D\u044B \u043B\u0430\u0443\u043D\u0447\u0435\u0440\u0430 \u043D\u0435 \u043F\u0435\u0440\u0435\u043D\u043E\u0441\u044F\u0442\u0441\u044F", () => {
  for (const n of ["launcher_accounts.json", "versions", "TLauncher.exe", "x_token.dat"]) {
    import_strict.default.ok(isLauncherFile(".minecraft", n), n);
  }
  for (const n of ["saves", "servers.dat", "options.txt", "mods", "XaeroWaypoints"]) {
    import_strict.default.ok(!isLauncherFile(".minecraft", n), n);
  }
});
