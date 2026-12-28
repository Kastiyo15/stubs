// Copies the open device library into the signed-in account. The device library
// is only ever read. A job is saved in this browser before anything is sent, so
// closing the page, losing the connection or a failed request can be resumed.
import { addMissing, newTombstones } from "../core/library-copy.js";
import { wireText, wire } from "../core/wire.js";
import { identical } from "../core/account-merge.js";
import { setImportant } from "../core/cached-details.js";
import { libraryPrefix } from "../core/library-scope.js";
import { fillProfile } from "../core/preference-sync.js";
import { applyPreferenceProfile } from "../core/preference-store.js";

export class CopyError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const EMPTY = { entries: [], lists: [], tomb: {} };
const collections = ["entries", "lists"];
const size = (job) => job.records.entries.length + job.records.lists.length;

/* ---------- saved job ---------- */
function jobStore(library, mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("stubs-library-copy@" + library.project + "." + library.id, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("jobs");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction("jobs", mode), request = action(tx.objectStore("jobs"));
      tx.oncomplete = () => { db.close(); resolve(request.result ?? null); };
      tx.onabort = tx.onerror = () => { db.close(); reject(tx.error); };
    };
  });
}
export const readJob = (library) => jobStore(library, "readonly", (s) => s.get("job"));
export const saveJob = (library, job) => jobStore(library, "readwrite", (s) => s.put(job, "job"));
export const clearJob = (library) => jobStore(library, "readwrite", (s) => s.delete("job"));

/* ---------- this browser's copy of the account library ---------- */
export function readLocalCopy(library, storage = localStorage) {
  const text = storage.getItem(libraryPrefix(library) + "v2");
  if (text === null) return null;
  let v = null;
  try { v = JSON.parse(text); } catch {}
  if (!Array.isArray(v?.entries)) throw new CopyError("local", "This browser’s copy of the account library is unreadable. Nothing was changed.");
  return { entries: v.entries, lists: v.lists || [], tomb: v.tomb || {} };
}
function writeLocalCopy(library, data, key = "v2", storage = localStorage) {
  try { setImportant(libraryPrefix(library) + key, JSON.stringify(data), storage); }
  catch { throw new CopyError("room", "This browser doesn’t have room for a second copy of the library. Your device library is unchanged."); }
}
function checkRoom(library, data) {
  try { writeLocalCopy(library, data, "room-check"); }
  finally { localStorage.removeItem(libraryPrefix(library) + "room-check"); }
}
function applyExtras(library, profile, keys = {}) {
  const prefix = libraryPrefix(library);
  try {
    applyPreferenceProfile(profile, prefix);
    const { region, home } = profile?.settings || {};
    const saved = JSON.parse(localStorage.getItem(prefix + "cfg") || "null");
    const wanted = { ...(/^[A-Z]{2}$/.test(region) ? { region } : {}), ...(typeof home === "boolean" ? { home } : {}) };
    const next = { ...(saved || wanted) };
    for (const name of ["tmdb", "omdb"]) if (keys[name] && !next[name]) next[name] = keys[name];
    if (Object.keys(next).length) localStorage.setItem(prefix + "cfg", JSON.stringify(next));
  } catch {} // Preferences are a convenience; the diary itself is already safe.
}

/* ---------- removing this browser's copy ---------- */
function lastSynced(library) {
  return new Promise((resolve) => {
    const open = indexedDB.open("stubs-sync-baseline@" + library.project + "." + library.id, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("bases");
    open.onerror = () => resolve(null);
    open.onsuccess = () => {
      const db = open.result, request = db.transaction("bases").objectStore("bases").get(JSON.stringify(["supabase", library.id]));
      const finish = () => { db.close(); resolve(request.result?.data || null); };
      request.onsuccess = finish;
      request.onerror = finish;
    };
  });
}
// Removes the copy only if the account already has everything in it. Resolves
// true when it is gone (or never existed), false when it was kept. `force` is for
// a deleted account, or someone who chose to give up unsynced changes.
export async function removeLocalCopy(library, { force = false, storage = localStorage } = {}) {
  const prefix = libraryPrefix(library), keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k) => k?.startsWith(prefix));
  if (force) indexedDB.deleteDatabase("stubs-library-copy@" + library.project + "." + library.id);
  if (!keys.length) return true;
  if (!force && keys.some((k) => k === prefix + "conflicts" || k.startsWith(prefix + "draft-"))) return false;
  if (!force) try {
    const local = readLocalCopy(library, storage), synced = local && await lastSynced(library);
    if (local && !(synced && identical(local, synced))) return false;
  } catch { return false; }
  for (const k of keys) storage.removeItem(k);
  for (const name of ["stubs-history", "stubs-sync-baseline"]) indexedDB.deleteDatabase(name + "@" + library.project + "." + library.id);
  return true;
}

/* ---------- account state ---------- */
export async function readAccount(provider) {
  const pulled = await provider.pull();
  const { data } = await provider.settings();
  return { pulled, library: data.library || null, profile: data.profile || null };
}
async function mark(provider, change) {
  for (let i = 0; i < 4; i++) {
    const { data, rev } = await provider.settings();
    if (await provider.saveSettings({ version: 1, ...data, ...change(data) }, rev)) return;
  }
  throw new CopyError("busy", "Your account is busy on another device. Try again in a moment.");
}

export function createJob({ records, device, account, profile = null, keys = {} }) {
  const before = {};
  for (const name of collections) {
    const live = new Map(account.pulled.data[name].map((r) => [String(r.id), r]));
    for (const r of records[name]) {
      const id = String(r.id);
      if (live.has(id)) before[name + ":" + id] = { rev: account.pulled.version[name][id], record: live.get(id) };
      else if (account.pulled.data.tomb[id]) before[name + ":" + id] = { deleted: account.pulled.data.tomb[id] };
    }
  }
  return { id: crypto.randomUUID(), created: Date.now(), records: wire(records), before,
    tomb: newTombstones(device, account.pulled.data, account.pulled.version), profile, keys, sent: 0 };
}

const REVIEW = "Your account changed on another device since you reviewed this copy. The newer changes there were kept. Review the copy again.";
// Work out what still has to be sent. Repeating this after any interruption finds
// only the missing records, because every record keeps its own ID.
function remaining(job, pulled) {
  const changes = [], { data, version } = pulled;
  for (const c of collections) {
    const live = new Map(data[c].map((r) => [String(r.id), r]));
    for (const record of job.records[c]) {
      const id = String(record.id), there = live.get(id);
      if (there && wireText(there) === wireText(record)) continue;
      const old = job.before[c + ":" + id];
      if (there ? old?.rev !== version[c][id] : old?.record || (data.tomb[id] || 0) !== (old?.deleted || 0)) throw new CopyError("review", REVIEW);
      changes.push({ c, id, base: version?.[c][id] || 0, data: record });
    }
  }
  for (const [id, deleted] of Object.entries(job.tomb))
    if (!version?.entries[id] && !version?.lists[id]) changes.push({ c: "entries", id, base: 0, deleted: Math.floor(deleted) });
  return changes;
}

// Resolves { stopped: true } when paused, otherwise { copied, account }.
export async function runJob(provider, library, job, { onProgress = () => {}, keepGoing = () => true, takeOver = false } = {}) {
  const total = size(job);
  const start = await provider.pull();
  const local = readLocalCopy(library) || EMPTY;
  const mine = new Set(collections.flatMap((c) => job.records[c].map((r) => String(r.id))));
  checkRoom(library, addMissing(addMissing(local, start.data).data, { ...job.records, tomb: {} }, mine).data);
  const changes = remaining(job, start);
  await mark(provider, (now) => {
    if (now.library?.state === "importing" && now.library.job !== job.id && !takeOver)
      throw new CopyError("other", "A copy to this account hasn’t finished.");
    return { library: { state: "importing", job: job.id, total, at: Date.now() } };
  });
  const records = changes.filter((c) => c.data).length, already = total - records;
  onProgress({ stage: "copying", done: already, total });
  if (!keepGoing()) return { stopped: true };
  const result = await provider.apply(changes, start.version || { rev: 0, entries: {}, lists: {} }, (sent) => {
    onProgress({ stage: "copying", done: already + Math.min(sent, records), total });
    return keepGoing();
  });
  if (result.conflict) throw new CopyError("review", REVIEW);
  if (result.stopped || !keepGoing()) return { stopped: true };

  // Read everything back from the server and compare it with what was meant.
  onProgress({ stage: "checking", done: total, total });
  const end = await provider.pull();
  for (const c of collections) {
    const live = new Map(end.data[c].map((r) => [String(r.id), wireText(r)]));
    const wrong = job.records[c].filter((r) => live.get(String(r.id)) !== wireText(r)).length;
    if (wrong) throw new CopyError("verify", wrong + (wrong === 1 ? " item doesn’t" : " items don’t") + " match after copying. Your device library is unchanged. Resume to try again.");
  }
  if (!keepGoing()) return { stopped: true };
  writeLocalCopy(library, addMissing(local, end.data, mine).data);
  applyExtras(library, job.profile, job.keys);
  await mark(provider, (now) => ({ library: { state: "ready", at: Date.now() }, ...(job.profile ? { profile: fillProfile(now.profile, job.profile) } : {}) }));
  await clearJob(library);
  return { copied: total, account: end.data };
}

// Undo a copy that never finished: remove what it added and put back what it
// replaced. Anything edited elsewhere since then is left alone.
export async function undoJob(provider, library, job) {
  const { data: settings } = await provider.settings();
  if (settings.library?.job === job.id) {
    const { data, version } = await provider.pull();
    const changes = [];
    for (const c of collections) {
      const live = new Map(data[c].map((r) => [String(r.id), r]));
      for (const record of job.records[c]) {
        const id = String(record.id), there = live.get(id), old = job.before[c + ":" + id];
        if (!there || wireText(there) !== wireText(record)) continue;
        changes.push({ c, id, base: version[c][id], ...(old?.record ? { data: wire(old.record) } : { deleted: old?.deleted || 0 }) });
      }
    }
    const result = await provider.apply(changes, version || { rev: 0, entries: {}, lists: {} });
    if (result.conflict) throw new CopyError("busy", "Your account changed while cancelling. Try cancelling again.");
    const remains = data.entries.length + data.lists.length > changes.filter((c) => !c.data).length;
    await mark(provider, () => ({ library: remains ? { state: "ready", at: Date.now() } : null }));
  }
  await clearJob(library);
}

// Fetch the account library into this browser before opening it.
export async function prepareLocalCopy(provider, library, { allowPartial = false } = {}) {
  const account = await readAccount(provider);
  if (account.library?.state === "importing" && !allowPartial)
    throw new CopyError("partial", "A copy to this account hasn’t finished.");
  const local = readLocalCopy(library) || EMPTY;
  const { data, differing } = addMissing(local, account.pulled.data);
  writeLocalCopy(library, data);
  applyExtras(library, account.profile);
  return { entries: data.entries.length, lists: data.lists.length, differing };
}
