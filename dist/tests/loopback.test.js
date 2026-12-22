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

// tests/loopback.test.ts
var import_node_test = require("node:test");
var import_strict = __toESM(require("node:assert/strict"));

// src/main/loopbackLogin.ts
var import_node_http = __toESM(require("node:http"));
var import_node_crypto = __toESM(require("node:crypto"));
var MAX_BODY = 64 * 1024;
var PAGE = (text) => `<!doctype html><meta charset="utf-8"><title>\u0422\u0438\u043C\u043E\u0440 \u043B\u0430\u0443\u043D\u0447\u0435\u0440</title><body style="font-family:system-ui,sans-serif;background:#121216;color:#eee;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2>\u0422\u0438\u043C\u043E\u0440 \u043B\u0430\u0443\u043D\u0447\u0435\u0440</h2><p>${text}</p></div></body>`;
function sameState(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && import_node_crypto.default.timingSafeEqual(x, y);
}
function parseLoginBody(body, state) {
  const p = new URLSearchParams(body);
  if (!sameState(p.get("state") ?? "", state)) return null;
  const idToken = p.get("idToken");
  if (!idToken) return null;
  return { idToken, accessToken: p.get("accessToken") || null };
}
function startLoopbackLogin(opts) {
  let cancelled = false;
  let cancel = () => {
    cancelled = true;
  };
  const promise = (async () => {
    const state = import_node_crypto.default.randomBytes(24).toString("base64url");
    const server = import_node_http.default.createServer();
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const port = server.address().port;
    if (cancelled) {
      server.close();
      throw new Error("\u0412\u0445\u043E\u0434 \u043E\u0442\u043C\u0435\u043D\u0451\u043D.");
    }
    return new Promise((resolve, reject) => {
      const done = (fn) => {
        clearTimeout(timer);
        server.close();
        server.closeAllConnections();
        fn();
      };
      const timer = setTimeout(
        () => done(() => reject(new Error("\u0412\u0440\u0435\u043C\u044F \u0432\u0445\u043E\u0434\u0430 \u0432\u044B\u0448\u043B\u043E. \u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439\u0442\u0435 \u0435\u0449\u0451 \u0440\u0430\u0437."))),
        opts.timeoutMs ?? 3 * 6e4
      );
      cancel = () => done(() => reject(new Error("\u0412\u0445\u043E\u0434 \u043E\u0442\u043C\u0435\u043D\u0451\u043D.")));
      server.on("request", (req, res) => {
        if (req.method !== "POST" || (req.url ?? "/").split("?")[0] !== "/") {
          res.writeHead(req.method === "POST" ? 404 : 405).end();
          return;
        }
        let body = "";
        let tooBig = false;
        req.setEncoding("utf8");
        req.on("data", (c) => {
          body += c;
          if (body.length > MAX_BODY && !tooBig) {
            tooBig = true;
            res.writeHead(413).end();
            req.destroy();
          }
        });
        req.on("end", () => {
          if (tooBig) return;
          const tokens = parseLoginBody(body, state);
          res.writeHead(tokens ? 200 : 400, { "Content-Type": "text/html; charset=utf-8" });
          if (!tokens) {
            res.end(PAGE("\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0432\u043E\u0439\u0442\u0438. \u0417\u0430\u043A\u0440\u043E\u0439\u0442\u0435 \u0432\u043A\u043B\u0430\u0434\u043A\u0443 \u0438 \u043F\u043E\u043F\u0440\u043E\u0431\u0443\u0439\u0442\u0435 \u0435\u0449\u0451 \u0440\u0430\u0437 \u0432 \u043B\u0430\u0443\u043D\u0447\u0435\u0440\u0435."));
            return;
          }
          res.end(PAGE("\u0413\u043E\u0442\u043E\u0432\u043E, \u043C\u043E\u0436\u043D\u043E \u0437\u0430\u043A\u0440\u044B\u0442\u044C \u0432\u043A\u043B\u0430\u0434\u043A\u0443 \u0438 \u0432\u0435\u0440\u043D\u0443\u0442\u044C\u0441\u044F \u0432 \u043B\u0430\u0443\u043D\u0447\u0435\u0440."));
          done(() => resolve(tokens));
        });
      });
      opts.onReady?.(port, state);
      opts.open(opts.pageUrl(port, state)).catch((e) => done(() => reject(e)));
    });
  })();
  return { promise, cancel: () => cancel() };
}

// tests/loopback.test.ts
(0, import_node_test.test)("\u0432\u0445\u043E\u0434 Google: state \u0441\u0440\u0430\u0432\u043D\u0438\u0432\u0430\u0435\u0442\u0441\u044F \u0441\u0442\u0440\u043E\u0433\u043E", () => {
  import_strict.default.equal(sameState("abc", "abc"), true);
  import_strict.default.equal(sameState("abc", "abd"), false);
  import_strict.default.equal(sameState("abc", "abcd"), false);
});
(0, import_node_test.test)("\u0432\u0445\u043E\u0434 Google: \u0440\u0430\u0437\u0431\u043E\u0440 \u0442\u0435\u043B\u0430 \u0444\u043E\u0440\u043C\u044B", () => {
  import_strict.default.deepEqual(parseLoginBody("state=s1&idToken=I&accessToken=A", "s1"), {
    idToken: "I",
    accessToken: "A"
  });
  import_strict.default.equal(parseLoginBody("state=s1&idToken=I&accessToken=", "s1")?.accessToken, null);
  import_strict.default.equal(parseLoginBody("state=bad&idToken=I", "s1"), null);
  import_strict.default.equal(parseLoginBody("state=s1", "s1"), null);
});
function run(timeoutMs) {
  let resolveReady;
  const ready = new Promise((r) => resolveReady = r);
  const handle = startLoopbackLogin({
    pageUrl: (port, state) => `https://example.test/?port=${port}&state=${state}`,
    open: async () => void 0,
    timeoutMs,
    onReady: (port, state) => resolveReady({ port, state })
  });
  return { ready, handle };
}
var post = (port, body) => fetch(`http://127.0.0.1:${port}/`, {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body
});
(0, import_node_test.test)("\u0432\u0445\u043E\u0434 Google: \u0447\u0443\u0436\u043E\u0439 state \u043D\u0435 \u043E\u0431\u0440\u044B\u0432\u0430\u0435\u0442 \u0432\u0445\u043E\u0434, \u0432\u0435\u0440\u043D\u044B\u0439 \u043F\u0440\u0438\u043D\u0438\u043C\u0430\u0435\u0442\u0441\u044F", async () => {
  const { ready, handle } = run();
  const { port, state } = await ready;
  import_strict.default.equal((await post(port, "state=wrong&idToken=X")).status, 400);
  import_strict.default.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 405);
  const ok = await post(port, `state=${state}&idToken=ID&accessToken=AC`);
  import_strict.default.equal(ok.status, 200);
  import_strict.default.deepEqual(await handle.promise, { idToken: "ID", accessToken: "AC" });
});
(0, import_node_test.test)("\u0432\u0445\u043E\u0434 Google: \u043E\u0442\u043C\u0435\u043D\u0430 \u0438 \u0442\u0430\u0439\u043C\u0430\u0443\u0442", async () => {
  const a = run();
  await a.ready;
  a.handle.cancel();
  await import_strict.default.rejects(a.handle.promise, /отменён/);
  const b = run(50);
  await import_strict.default.rejects(b.handle.promise, /вышло/);
});
