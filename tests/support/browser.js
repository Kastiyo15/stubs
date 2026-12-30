// A simulated browser for storage tests: localStorage with a size limit, an
// IndexedDB whose transactions really are all-or-nothing, and an app that can be
// closed at any moment. Several tabs can share one browser.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../js/", import.meta.url));
const { outputFiles: [{ text }] } = await build({
  stdin: { resolveDir: root, contents: `
    export * as storage from "./core/storage.js";
    export * as writes from "./services/writes.js";
    export * as base from "./services/sync-baseline.js";
    export * as copy from "./services/library-copy.js";
    export { removeLeftovers } from "./core/library-store.js";
    export { connectSync } from "./services/sync.js";
    export { appState } from "./core/state.js";` },
  bundle: true, write: false, format: "iife", globalName: "app", logLevel: "silent", external: ["../vendor/*"],
});
const run = new Function("globalThis", "localStorage", "indexedDB", "document", "matchMedia", "navigator", "location", "window", "setTimeout", text + "\nreturn app;");
const node = () => new Proxy(function () {}, { get: (_, k) => k === Symbol.toPrimitive ? () => "" : k === "open" ? false : k === "length" ? 0 : k === Symbol.iterator ? function* () {} : node(), apply: () => node(), set: () => true });
export const wait = (ms = 0) => new Promise((done) => setTimeout(done, ms));

export class Browser {
  constructor() { Object.assign(this, { disk: new Map(), dbs: new Map(), room: Infinity, down: false, failWrites: false, spoil: null, holder: null, tabs: new Set() }); }
  used() { let n = 0; for (const [k, v] of this.disk) n += k.length + v.length; return n; }
  slots(name = "stubs-library") { return this.dbs.get(name); }
  // `at(step)` is called before each stage of a write; returning "close" shuts the tab there.
  async open({ at = () => {} } = {}) {
    const self = this, tab = { alive: true, notices: [], kept: [], ready: 0, events: {} }, { disk } = this;
    const step = (name) => { if (tab.alive && at(name) === "close") tab.close(); return tab.alive; };
    const localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null,
      removeItem: (k) => { if (tab.alive) disk.delete(k); },
      setItem: (k, v) => {
        if (!step("local " + k)) throw new Error("closed");
        v = String(v);
        if (self.used() - (disk.has(k) ? k.length + disk.get(k).length : 0) + k.length + v.length > self.room) throw new Error("QuotaExceededError");
        disk.set(k, v);
        for (const other of self.tabs) if (other !== tab) other.events.storage?.({ key: k, storageArea: other.localStorage });
      } };
    tab.localStorage = localStorage;
    const indexedDB = {
      databases: async () => [...self.dbs.keys()].map((name) => ({ name })),
      deleteDatabase: (name) => void self.dbs.delete(name),
      open(name) {
        if (self.down) throw new Error("IndexedDB is blocked");
        const request = {};
        setImmediate(() => {
          if (!tab.alive) return;
          if (!self.dbs.has(name)) self.dbs.set(name, new Map());
          request.result = database(name);
          request.onupgradeneeded?.();
          request.onsuccess?.();
        });
        return request;
      },
    };
    const queue = new Map();
    function database(name) {
      let closed = false;
      return { createObjectStore() {}, close() { closed = true; }, transaction(_, mode = "readonly") {
        if (closed) throw new Error("InvalidStateError");
        const ops = [], tx = { error: null, abort() { dead = true; } };
        let dead = false;
        const add = (kind, k, v) => { const r = {}; ops.push({ kind, k, v, r }); return r; };
        const store = { get: (k) => add("get", k), getAllKeys: () => add("keys"), getAll: () => add("all"), clear: () => add("clear"),
          put: (v, k) => add("put", k ?? v.key, structuredClone(v)), delete: (k) => add("delete", k) };
        tx.objectStore = () => store;
        const work = async () => {
          await new Promise(setImmediate);
          if (self.hang) return new Promise(() => {});
          const rows = self.dbs.get(name) || new Map(), draft = new Map(rows);
          for (let i = 0; i < ops.length && !dead; i++) {
            const { kind, k, v, r } = ops[i];
            if (!tab.alive) return;
            if (kind === "get") r.result = structuredClone(draft.get(k));
            if (kind === "keys") r.result = [...draft.keys()];
            if (kind === "all") r.result = [...draft.values()];
            if (kind === "clear") draft.clear();
            if (kind === "delete") draft.delete(k);
            if (kind === "put") { if (self.failWrites) { tx.error = new Error("QuotaExceededError"); dead = true; break; } draft.set(k, self.spoil ? self.spoil(k, v) : v); }
            if (kind !== "get" && !step("disk " + kind + " " + k)) return;
            r.onsuccess?.();
          }
          if (!tab.alive) return;
          if (dead) return tx.onabort?.();
          if (mode === "readwrite") self.dbs.set(name, draft);
          if (!step("committed " + name)) return;
          tx.oncomplete?.();
        };
        const next = (queue.get(name) || Promise.resolve()).then(work);
        queue.set(name, next);
        return tx;
      } };
    }
    const locks = { async request(name, options, action) {
      if (self.holder) return action(null);
      self.holder = tab;
      try { return await action({ name }); } finally { if (self.holder === tab) self.holder = null; }
    }, query: async () => ({ held: [] }) };
    const window = { addEventListener: (k, f) => (tab.events[k] = f) };
    const page = new Proxy(node(), { get: (t, k) => (k === "hidden" ? false : t[k]) });
    const app = run({ localStorage, indexedDB, navigator: { locks }, location: { protocol: "https:" } }, localStorage, indexedDB, page, () => ({ matches: false, addEventListener() {} }), { onLine: true, locks }, { protocol: "https:", href: "", reload() {} }, window,
      (f, ms) => { const t = setTimeout(() => tab.alive && f(), ms === 5000 && self.quick ? 5 : ms); t.unref(); return t; });
    let died;
    const dead = new Promise((done) => (died = done));
    tab.close = () => { died(); tab.alive = false; self.tabs.delete(tab); if (self.holder === tab) self.holder = null; };
    self.tabs.add(tab);
    Object.assign(tab, { app, ...app.storage });
    app.storage.connectStore({ keep: async (data, label) => void tab.kept.push([label, structuredClone(data)]), splitBase: app.base.splitSyncBaseline, dropBase: app.base.dropSyncBaselines, notice: (k) => tab.notices.push(k) });
    app.writes.initWrites(() => {});
    app.connectSync(() => {}, () => {});
    const opening = app.storage.openStore();
    app.appState.store = await Promise.race([opening, dead]);
    if (!tab.alive) return tab;
    app.appState.config = app.storage.loadCfg();
    app.storage.initStoreCoordination(() => tab.ready++, () => {});
    await wait(15);
    return tab;
  }
  text(key = "stubs:v2") { return this.disk.has(key) ? JSON.parse(this.disk.get(key)) : null; }
}
