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

// tests/fixes.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));
var import_node_fs3 = __toESM(require("node:fs"));
var import_node_os = __toESM(require("node:os"));
var import_node_path2 = __toESM(require("node:path"));

// src/main/lines.ts
var import_node_string_decoder = require("node:string_decoder");
function lineSplitter(onLine) {
  const decoder = new import_node_string_decoder.StringDecoder("utf8");
  let rest = "";
  const emit = (line) => {
    const clean = line.replace(/\r$/, "");
    if (clean) onLine(clean);
  };
  return {
    push(buf) {
      const parts = (rest + decoder.write(buf)).split("\n");
      rest = parts.pop() ?? "";
      parts.forEach(emit);
    },
    end() {
      emit(rest + decoder.end());
      rest = "";
    }
  };
}

// src/main/neoforge.ts
function neoForgePrefix(mc) {
  const legacy = mc.startsWith("1.");
  const [major, minor, patch] = (legacy ? mc.slice(2) : mc).split(".");
  return legacy ? `${major}.${minor ?? "0"}.` : `${major}.${minor ?? "0"}.${patch ?? "0"}.`;
}

// src/main/shared-task.ts
function sharedTasks() {
  const tasks = /* @__PURE__ */ new Map();
  return {
    has: (key) => tasks.has(key),
    run(key, listener, start) {
      let task = tasks.get(key);
      if (!task) {
        const listeners = /* @__PURE__ */ new Set([listener]);
        const promise = Promise.resolve().then(() => start((...args) => listeners.forEach((l) => l(...args)))).finally(() => tasks.delete(key));
        task = { promise, listeners };
        tasks.set(key, task);
      } else {
        task.listeners.add(listener);
      }
      return task.promise;
    }
  };
}

// src/main/managed-mods.ts
var import_node_fs = __toESM(require("node:fs"));
var import_node_path = __toESM(require("node:path"));
function dropManagedMods(gameDir) {
  const mods = import_node_path.default.join(gameDir, "mods");
  if (!import_node_fs.default.existsSync(mods)) return;
  for (const name of import_node_fs.default.readdirSync(mods)) {
    if (/(mcwifipnp|customskinloader).*\.jar(\.timor-off)?$/i.test(name)) {
      import_node_fs.default.rmSync(import_node_path.default.join(mods, name), { force: true });
    }
  }
}

// src/main/atomic.ts
var import_node_fs2 = __toESM(require("node:fs"));
function writeFileAtomic(file, data) {
  const tmp = `${file}.tmp`;
  import_node_fs2.default.writeFileSync(tmp, data);
  import_node_fs2.default.renameSync(tmp, file);
}

// tests/fixes.test.ts
(0, import_node_test.test)("\u0441\u0442\u0440\u043E\u043A\u0438 \u043B\u043E\u0433\u0430 \u0441\u043A\u043B\u0435\u0438\u0432\u0430\u044E\u0442\u0441\u044F \u0438\u0437 \u043A\u0443\u0441\u043A\u043E\u0432, \u0431\u0443\u043A\u0432\u044B \u043D\u0435 \u0440\u0432\u0443\u0442\u0441\u044F", () => {
  const got = [];
  const s = lineSplitter((l) => got.push(l));
  const bytes = Buffer.from("\u043C\u0438\u0440\r\n\u0441\u0435\u0440\u0432\u0435\u0440\n\u0445\u0432\u043E\u0441\u0442");
  for (const b of bytes) s.push(Buffer.from([b]));
  s.end();
  import_strict.default.deepEqual(got, ["\u043C\u0438\u0440", "\u0441\u0435\u0440\u0432\u0435\u0440", "\u0445\u0432\u043E\u0441\u0442"]);
});
(0, import_node_test.test)("\u043D\u0430\u0447\u0430\u043B\u043E \u043D\u043E\u043C\u0435\u0440\u0430 NeoForge", () => {
  import_strict.default.equal(neoForgePrefix("1.21"), "21.0.");
  import_strict.default.equal(neoForgePrefix("1.21.1"), "21.1.");
  import_strict.default.equal(neoForgePrefix("26.1"), "26.1.0.");
  import_strict.default.equal(neoForgePrefix("26.1.2"), "26.1.2.");
});
(0, import_node_test.test)("\u0432\u0442\u043E\u0440\u0430\u044F \u0443\u0441\u0442\u0430\u043D\u043E\u0432\u043A\u0430 \u0436\u0434\u0451\u0442 \u043F\u0435\u0440\u0432\u0443\u044E, \u043F\u043E\u0441\u043B\u0435 \u043E\u0448\u0438\u0431\u043A\u0438 \u043C\u043E\u0436\u043D\u043E \u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C", async () => {
  const tasks = sharedTasks();
  let starts = 0;
  const seen = [];
  const start = async (report) => {
    starts++;
    await Promise.resolve();
    report("\u0438\u0434\u0451\u0442");
    return starts;
  };
  const a = tasks.run("x", (m) => seen.push(`a ${m}`), start);
  const b = tasks.run("x", (m) => seen.push(`b ${m}`), start);
  import_strict.default.deepEqual(await Promise.all([a, b]), [1, 1]);
  import_strict.default.deepEqual(seen, ["a \u0438\u0434\u0451\u0442", "b \u0438\u0434\u0451\u0442"]);
  await import_strict.default.rejects(
    tasks.run(
      "x",
      () => void 0,
      () => Promise.reject(new Error("\u043D\u0435\u0442"))
    )
  );
  import_strict.default.equal(tasks.has("x"), false);
});
(0, import_node_test.test)("\u043F\u043E\u0441\u043B\u0435 \u0441\u043C\u0435\u043D\u044B \u0432\u0435\u0440\u0441\u0438\u0438 \u0443\u0431\u0438\u0440\u0430\u044E\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u0441\u0432\u043E\u0438 \u043C\u043E\u0434\u044B; \u0437\u0430\u043F\u0438\u0441\u044C \u0430\u0442\u043E\u043C\u0430\u0440\u043D\u0430", () => {
  const dir = import_node_fs3.default.mkdtempSync(import_node_path2.default.join(import_node_os.default.tmpdir(), "timor-"));
  const mods = import_node_path2.default.join(dir, "mods");
  import_node_fs3.default.mkdirSync(mods);
  for (const n of [
    "mcwifipnp-1.jar",
    "CustomSkinLoader_2.jar",
    "sodium.jar",
    "mcwifipnp.jar.disabled"
  ]) {
    import_node_fs3.default.writeFileSync(import_node_path2.default.join(mods, n), "x");
  }
  dropManagedMods(dir);
  import_strict.default.deepEqual(import_node_fs3.default.readdirSync(mods).sort(), ["mcwifipnp.jar.disabled", "sodium.jar"]);
  writeFileAtomic(import_node_path2.default.join(dir, "a.json"), "1");
  writeFileAtomic(import_node_path2.default.join(dir, "a.json"), "2");
  import_strict.default.equal(import_node_fs3.default.readFileSync(import_node_path2.default.join(dir, "a.json"), "utf8"), "2");
  import_strict.default.deepEqual(import_node_fs3.default.readdirSync(dir).sort(), ["a.json", "mods"]);
  import_node_fs3.default.rmSync(dir, { recursive: true, force: true });
});
