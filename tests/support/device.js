// A simulated browser running the shipped sync code: its own storage, clock and
// memory. Several can run at once against one database, and any can be killed.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { clientFor } from "./database.js";

const root = fileURLToPath(new URL("../../js/", import.meta.url));
const { outputFiles: [{ text }] } = await build({
  stdin: { resolveDir: root, contents: `
    export { syncAccount, readConflicts, writeConflicts, waiting, loadBase, accountBaselineKey } from "./services/account-sync.js";
    export { createSupabaseProvider } from "./services/supabase-provider.js";
    export { openConflicts, resolveConflict } from "./core/account-merge.js";
    export { saveEntry, saveList, removeEntry, removeList, initWrites } from "./services/writes.js";
    export { connectSync } from "./services/sync.js";
    export { loadStore, loadCfg } from "./core/storage.js";
    export { writePreference, readPreference, writePreferenceRaw, readPreferenceRaw } from "./core/preference-store.js";
    export { appState } from "./core/state.js";` },
  bundle: true, write: false, format: "iife", globalName: "app", logLevel: "silent", external: ["../vendor/*"],
});
const run = new Function("globalThis", "localStorage", "indexedDB", "document", "matchMedia", "navigator", "location", "window", "Date", "setTimeout", text + "\nreturn app;");
const node = () => new Proxy(function () {}, { get: (_, k) => k === Symbol.toPrimitive ? () => "" : k === "open" ? false : k === "length" ? 0 : k === Symbol.iterator ? function* () {} : node(), apply: () => node(), set: () => true });

export class Device {
  constructor(db, user, { skew = 0, project = "proj", hooks = {} } = {}) {
    Object.assign(this, { db, user, skew, hooks, disk: new Map([["stubs:library", JSON.stringify({ project, id: user, email: "" })]]), bases: new Map(), room: Infinity });
    this.boot();
  }
  // Starts the app from what is on disk. Anything still running is cut off.
  boot() {
    const life = (this.life = {}), self = this, { disk, skew } = this;
    const alive = () => { if (self.life !== life) throw new Error("closed"); };
    const localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null,
      removeItem: (k) => { alive(); disk.delete(k); },
      setItem: (k, v) => { alive(); if (String(v).length > self.room) throw new Error("QuotaExceededError"); disk.set(k, String(v)); self.step?.("local " + k); alive(); } };
    const indexedDB = { open(name) {
      const request = {}, rows = self.bases.get(name) || self.bases.set(name, new Map()).get(name);
      queueMicrotask(() => {
        request.result = { createObjectStore() {}, close() {}, transaction() {
          const tx = { objectStore: () => ({
            get: (k) => { const r = { result: structuredClone(rows.get(k)) }; queueMicrotask(() => r.onsuccess?.()); return r; },
            getAll: () => { const r = { result: [...rows.values()] }; queueMicrotask(() => r.onsuccess?.()); return r; },
            put: (v, k) => { if (self.life === life) { rows.set(k ?? v.key, structuredClone(v)); self.step?.("disk " + name); } return {}; },
            delete: (k) => (rows.delete(k), {}) }) };
          setImmediate(() => self.life === life && tx.oncomplete?.());
          return tx;
        } };
        request.onsuccess?.();
      });
      return request;
    } };
    class Clock extends Date { constructor(...a) { a.length ? super(...a) : super(Date.now() + skew); } static now() { return Date.now() + skew; } }
    this.app = run({ localStorage }, localStorage, indexedDB, node(), () => ({ matches: false, addEventListener() {} }), { onLine: true }, { protocol: "file:", href: "" }, node(), Clock, () => 0);
    this.app.connectSync(() => {}, () => {});
    this.app.initWrites(() => {});
    this.app.appState.store = this.app.loadStore();
    this.app.appState.config = this.app.loadCfg();
    const check = (when) => async (name) => { alive(); await self.hooks[when]?.(name); self.step?.(when + " " + name); alive(); };
    this.provider = this.app.createSupabaseProvider(clientFor(this.db, this.user, { before: check("before"), after: check("after") }), this.user);
  }
  get store() { return this.app.appState.store; }
  entry(id) { return this.store.entries.find((e) => e.id === id); }
  edit(id, patch) { return this.app.saveEntry({ ...structuredClone(this.entry(id)), ...patch }); }
  // Resolves the result, "closed" if the app was shut mid-way, or the error text.
  async sync(options = {}) {
    const life = this.life;
    const closed = new Promise((done) => { const wait = () => (this.life === life ? this.done !== true && setTimeout(wait, 5).unref() : done("closed")); wait(); });
    const work = this.app.syncAccount(this.provider, { valid: () => this.life === life, busy: () => false, render() {}, ...options }).catch((e) => (this.life === life ? "error: " + e.message : "closed"));
    return Promise.race([work, closed]);
  }
  kill() { this.life = null; this.boot(); }
  choices() { return this.app.openConflicts(this.app.readConflicts(), this.store); }
}
