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

// tests/library.test.ts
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

// src/renderer/lib/library.ts
var RELEASE_RE = /^\d+(\.\d+){1,2}$/;
function compareVersions(a, b) {
  const ra = RELEASE_RE.test(a);
  const rb = RELEASE_RE.test(b);
  if (ra && rb) {
    const pa = a.split(".").map(Number);
    const pb = b.split(".").map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] ?? 0) - (pb[i] ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  }
  if (ra !== rb) return ra ? 1 : -1;
  return a.localeCompare(b, void 0, { numeric: true });
}
function byName(a, b) {
  return a.name.localeCompare(b.name, void 0, { numeric: true, sensitivity: "base" });
}
function sortInstances(list, by, dir) {
  const sign = dir === "asc" ? 1 : -1;
  const primary = (a, b) => {
    switch (by) {
      case "name":
        return byName(a, b);
      case "version":
        return compareVersions(a.mcVersion, b.mcVersion);
      case "lastPlayed":
        return (a.lastPlayed ?? 0) - (b.lastPlayed ?? 0);
      case "created":
        return a.createdAt - b.createdAt;
    }
  };
  return [...list].sort((a, b) => sign * primary(a, b) || byName(a, b));
}
function matchesQuery(i, query) {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const hay = [i.name, i.mcVersion, LOADER_LABEL[i.loader], i.loaderVersion ?? "", i.group ?? ""].join(" ").toLowerCase();
  return tokens.every((t) => hay.includes(t));
}
function allGroupNames(instances, groupOrder) {
  const names = [...groupOrder];
  for (const i of instances) if (i.group && !names.includes(i.group)) names.push(i.group);
  return names;
}
function buildSections(instances, groupOrder, query, by, dir) {
  const q = query.trim();
  const filtered = q ? instances.filter((i) => matchesQuery(i, q)) : instances;
  const sections = allGroupNames(instances, groupOrder).map((name) => ({
    name,
    items: sortInstances(
      filtered.filter((i) => i.group === name),
      by,
      dir
    )
  }));
  sections.push({
    name: null,
    items: sortInstances(
      filtered.filter((i) => !i.group),
      by,
      dir
    )
  });
  return q ? sections.filter((s) => s.items.length > 0) : sections;
}
function moveGroup(names, moved, target) {
  const from = names.indexOf(moved);
  const to = names.indexOf(target);
  if (from === -1 || to === -1 || from === to) return names;
  const next = [...names];
  next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

// tests/library.test.ts
var mk = (p) => ({
  name: p.id,
  mcVersion: "1.20.1",
  loader: "fabric",
  loaderVersion: "0.15.0",
  versionId: null,
  installed: true,
  javaPath: "",
  ramMb: null,
  createdAt: 0,
  lastPlayed: null,
  source: "manual",
  group: null,
  ...p
});
(0, import_node_test.test)("compareVersions: \u0447\u0438\u0441\u043B\u043E\u0432\u043E\u0435 \u0441\u0440\u0430\u0432\u043D\u0435\u043D\u0438\u0435 \u0440\u0435\u043B\u0438\u0437\u043E\u0432", () => {
  import_strict.default.ok(compareVersions("1.20.4", "1.9.4") > 0);
  import_strict.default.ok(compareVersions("1.8", "1.8.9") < 0);
  import_strict.default.equal(compareVersions("1.20", "1.20.0"), 0);
  import_strict.default.ok(compareVersions("24w14a", "1.20.4") < 0);
});
(0, import_node_test.test)("sortInstances: \u0438\u043C\u044F \u0441 \u0447\u0438\u0441\u043B\u0430\u043C\u0438, \u0432\u0435\u0440\u0441\u0438\u044F, \u0434\u0430\u0442\u0430", () => {
  const l = [mk({ id: "Pack 10" }), mk({ id: "pack 2" }), mk({ id: "Alpha" })];
  import_strict.default.deepEqual(
    sortInstances(l, "name", "asc").map((i) => i.id),
    ["Alpha", "pack 2", "Pack 10"]
  );
  const v = [
    mk({ id: "a", mcVersion: "1.9.4" }),
    mk({ id: "b", mcVersion: "1.20.1" }),
    mk({ id: "c", mcVersion: "1.12.2" })
  ];
  import_strict.default.deepEqual(
    sortInstances(v, "version", "desc").map((i) => i.id),
    ["b", "c", "a"]
  );
  const d = [mk({ id: "x", lastPlayed: 5 }), mk({ id: "y", lastPlayed: 9 }), mk({ id: "z" })];
  import_strict.default.deepEqual(
    sortInstances(d, "lastPlayed", "desc").map((i) => i.id),
    ["y", "x", "z"]
  );
});
(0, import_node_test.test)("matchesQuery: \u043F\u043E \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u044E, \u0432\u0435\u0440\u0441\u0438\u0438, \u0437\u0430\u0433\u0440\u0443\u0437\u0447\u0438\u043A\u0443, \u0433\u0440\u0443\u043F\u043F\u0435", () => {
  const i = mk({ id: "Tech", mcVersion: "1.19.2", loader: "forge", group: "\u0414\u0440\u0443\u0437\u044C\u044F" });
  import_strict.default.ok(matchesQuery(i, "tech"));
  import_strict.default.ok(matchesQuery(i, "1.19 forge"));
  import_strict.default.ok(matchesQuery(i, "\u0434\u0440\u0443\u0437\u044C\u044F"));
  import_strict.default.ok(!matchesQuery(i, "fabric"));
});
(0, import_node_test.test)("buildSections: \u043F\u043E\u0440\u044F\u0434\u043E\u043A \u0433\u0440\u0443\u043F\u043F, \u043F\u0443\u0441\u0442\u044B\u0435 \u0433\u0440\u0443\u043F\u043F\u044B, \u043F\u043E\u0438\u0441\u043A", () => {
  const list = [
    mk({ id: "alpha", group: "B" }),
    mk({ id: "beta", group: "A" }),
    mk({ id: "gamma" }),
    mk({ id: "delta", group: "Ghost" })
  ];
  const s = buildSections(list, ["A", "B", "Empty"], "", "name", "asc");
  import_strict.default.deepEqual(
    s.map((x) => x.name),
    ["A", "B", "Empty", "Ghost", null]
  );
  const q = buildSections(list, ["A", "B", "Empty"], "gamma", "name", "asc");
  import_strict.default.deepEqual(
    q.map((x) => x.name),
    [null]
  );
});
(0, import_node_test.test)("moveGroup: \u0432\u043D\u0438\u0437 \u0438 \u0432\u0432\u0435\u0440\u0445", () => {
  import_strict.default.deepEqual(moveGroup(["A", "B", "C"], "A", "C"), ["B", "C", "A"]);
  import_strict.default.deepEqual(moveGroup(["A", "B", "C"], "C", "A"), ["C", "A", "B"]);
  import_strict.default.deepEqual(moveGroup(["A", "B"], "A", "A"), ["A", "B"]);
});
