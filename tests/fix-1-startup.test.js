import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createHash, webcrypto } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";

const file = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const scope = "https://example.test/stubs/", source = await file("sw.js");
const tag = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);

// A release on a pretend host, and a service worker running against it.
function release(name) {
  const js = "script " + name, css = "style " + name, a = "generated/app.js?v=" + tag(js), b = "generated/app.css?v=" + tag(css);
  return { files: { "index.html": `<link href="${b}"><script src="${a}">${name}`, [a]: js, [b]: css, "assets/x.svg": "svg " + name }, a, b };
}
function worker(host, listed, version, stores = new Map()) {
  const on = {}, asked = [];
  const fetch = async (r) => {
    const url = typeof r === "string" ? r : r.url; asked.push(url.slice(scope.length));
    if (host.silent?.(url)) return new Promise(() => {});
    if (host.down) throw new TypeError("offline");
    const path = url.slice(scope.length) || "index.html", body = host.files[path];
    return new Response(body ?? "missing", { status: body === undefined ? 404 : 200 });
  };
  const caches = {
    keys: async () => [...stores.keys()], delete: async (k) => stores.delete(k),
    open: async (k) => { if (!stores.has(k)) stores.set(k, new Map()); const m = stores.get(k);
      return { match: async (u) => (m.has(u) ? new Response(m.get(u)) : undefined), put: async (u, r) => void m.set(u, await r.text()) }; },
  };
  const self = { registration: { scope }, addEventListener: (n, f) => (on[n] = f), skipWaiting: async () => {}, clients: { claim: async () => {} } };
  vm.runInNewContext(source, { self, caches, fetch, URL, Response, TextEncoder, Uint8Array, Error, crypto: webcrypto,
    Request: class { constructor(url, o) { Object.assign(this, { url, ...o }); } }, setTimeout: (f, ms, v) => setTimeout(f, ms / 50, v),
    shellVersion: version, shellFiles: listed, importScripts() {} });
  const run = async (name) => { let p; on[name]({ waitUntil: (x) => (p = x) }); return p; };
  const get = async (path, mode = "no-cors") => { let p; on.fetch({ request: { method: "GET", url: scope + path, mode, headers: new Headers() }, respondWith: (x) => (p = x), waitUntil() {} }); return p && (await p).text(); };
  return { run, get, asked, stores };
}

test("A connection that never answers opens the saved app", async () => {
  const one = release("one"), host = { files: one.files }, w = worker(host, Object.keys(one.files), "1");
  await w.run("install"); await w.run("activate");
  host.silent = () => true;
  assert.equal(await w.get("", "navigate"), one.files["index.html"]);
  assert.equal(await w.get(one.a), "script one");
  assert.equal(await w.get("assets/x.svg"), "svg one");
  host.silent = null; host.down = true;
  assert.equal(await w.get("index.html", "navigate"), one.files["index.html"]);
});

test("Saved files aren't asked for again, and a new release opens on the first visit", async () => {
  const one = release("one"), two = release("two"), host = { files: one.files }, w = worker(host, Object.keys(one.files), "1");
  await w.run("install"); w.asked.length = 0;
  await w.get("", "navigate"); await w.get(one.a); await w.get(one.b);
  assert.deepEqual(w.asked, [""]);
  host.files = two.files;
  assert.equal(await w.get("", "navigate"), two.files["index.html"]);
  host.down = true;
  assert.equal(await w.get(two.a), "script two");
});

test("A new page is held back until its script has arrived", async () => {
  const one = release("one"), two = release("two"), host = { files: one.files }, w = worker(host, Object.keys(one.files), "1");
  await w.run("install");
  host.files = two.files; host.silent = (url) => url.includes("app.js");
  assert.equal(await w.get("", "navigate"), one.files["index.html"]);
  // Half-finished upload: the new page with the old script under its new address.
  host.silent = null; host.files = { ...two.files, [two.a]: "script one" };
  assert.equal(await w.get("", "navigate"), one.files["index.html"]);
});

test("A mixed release is never installed, and the old one stays", async () => {
  const one = release("one"), two = release("two"), first = worker({ files: one.files }, Object.keys(one.files), "1");
  await first.run("install");
  for (const files of [{ ...two.files, [two.a]: "script one" }, { ...two.files, "index.html": one.files["index.html"] }])
    await assert.rejects(worker({ files }, Object.keys(two.files), "2", first.stores).run("install"));
  assert.equal(await first.get(one.a), "script one");
  const next = worker({ files: two.files }, Object.keys(two.files), "2", first.stores);
  await next.run("install"); await next.run("activate");
  assert.equal(first.stores.size, 1);
  // Saved line endings don't matter.
  const crlf = release("a\nb"); crlf.files[crlf.a] = crlf.files[crlf.a].replace("\n", "\r\n");
  await worker({ files: crlf.files }, Object.keys(crlf.files), "3").run("install");
});

test("Signed requests and other sites are left alone", async () => {
  const one = release("one"), w = worker({ files: one.files }, Object.keys(one.files), "1");
  assert.equal(await w.get("data.json"), undefined);
});

test("The page loads only its own generated files, and every stylesheet is joined", async () => {
  const html = await file("index.html"), joined = await file("css/app.css");
  assert.deepEqual([...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1].split("?")[0]), ["generated/app.js"]);
  assert.deepEqual([...html.matchAll(/rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1].split("?")[0]), ["generated/app.css"]);
  assert.doesNotMatch(html, /fonts\.g/);
  for (const name of await readdir(new URL("../css/", import.meta.url))) if (name !== "app.css") assert.ok(joined.includes(`"./${name}"`), name);
  for (const [, name] of (await file("css/fonts.css")).matchAll(/url\("\.\.\/([^"]+)"/g)) assert.ok((await file("generated/shell.js")).includes(name), name);
});

test("Requests stop waiting, with a plain message", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { net, accountFetch } = await import("../js/services/network.js"), real = globalThis.fetch;
  globalThis.fetch = (url, { signal }) => new Promise((_, no) => signal.addEventListener("abort", () => no(signal.reason)));
  try {
    const slow = net("https://x.test", {}, "the film lookup service"), account = accountFetch("https://x.test");
    const checks = [assert.rejects(slow, /^Error: The film lookup service took too long to answer/), assert.rejects(account, /took too long/)];
    t.mock.timers.tick(30000); t.mock.timers.tick(120000);
    await Promise.all([...checks]);
    const mine = new AbortController(), stopped = accountFetch("https://x.test", { signal: mine.signal });
    mine.abort(new Error("mine")); await assert.rejects(stopped, /mine/);
    globalThis.fetch = async () => { throw new TypeError("no"); };
    await assert.rejects(net("https://x.test", {}, "TMDB"), /Couldn’t reach TMDB/);
  } finally { globalThis.fetch = real; }
});
