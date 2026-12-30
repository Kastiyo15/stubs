// Where a library lives. The main copy is one complete record in IndexedDB, with
// the save before it kept in a second slot. The "old copy" in localStorage is
// still written on every save while it fits, so the version before FIX-5A can open
// the library, and so a save counts even if the browser closes a moment later.
//
// Every save has a number (rev) and an id. The old copy carries both in `copy`,
// which older versions drop when they save. That is how their edits are noticed.
import { databaseFor, libraryPrefix } from "./library-scope.js";
import { setImportant } from "./cached-details.js";
import { merge } from "./merge.js";

const SLOTS = "slots", WAIT = 5000, NOTE_RECORDS = 200;
export const NOTE_ROOM = 20000;
export const databaseName = (library) => databaseFor("stubs-library", library);
export const oldKey = (library) => libraryPrefix(library) + "v2";
// Says whether the old copy has stopped, and holds changes not yet confirmed.
export const noteKey = (library) => libraryPrefix(library) + "store";
export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/* ---------- content ---------- */
const plainObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
export function readDiary(s) {
  if (!plainObject(s) || !Array.isArray(s.entries) || (s.lists !== undefined && !Array.isArray(s.lists)) || (s.tomb !== undefined && !plainObject(s.tomb))) return null;
  return { entries: s.entries, lists: (s.lists || []).filter((l) => l && l.id), tomb: s.tomb || {} };
}
export const emptyDiary = () => ({ entries: [], lists: [], tomb: {} });
export function parseDiary(text) {
  try { return readDiary(JSON.parse(text)); } catch { return null; }
}
export function readStamp(text) {
  const m = /^\{"copy":\{"rev":(\d+),"id":"(\w+)"\}/.exec(text || "");
  return m && { rev: Number(m[1]), id: m[2] };
}
export const stamped = ({ rev, id }, { entries, lists, tomb }) => JSON.stringify({ copy: { rev, id }, entries, lists, tomb });
// Recognises an old copy that has no stamp but was already taken into account.
export function fingerprint(text) {
  if (text === null) return "";
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return text.length + ":" + h;
}
export const sameDiary = (a, b) => ["entries", "lists", "tomb"].every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));

/* ---------- the note of unconfirmed changes ---------- */
export function readNote(text) {
  try { const n = JSON.parse(text); return plainObject(n) ? n : null; } catch { return null; }
}
// Padded, so the space it needs later is already its own.
export const noteText = (note) => JSON.stringify(note).padEnd(NOTE_ROOM);
// What changed between two diaries, or null when it is too much for a note.
export function changesBetween(before, after) {
  const out = { put: {}, gone: {}, tomb: {} };
  let count = 0;
  for (const name of ["entries", "lists"]) {
    const had = new Map(before[name].map((r) => [r.id, r]));
    out.put[name] = [];
    for (const r of after[name]) {
      const old = had.get(r.id);
      had.delete(r.id);
      if (old === r || (old && JSON.stringify(old) === JSON.stringify(r))) continue;
      out.put[name].push(r);
      if (++count > NOTE_RECORDS) return null;
    }
    out.gone[name] = [...had.keys()];
    count += had.size;
  }
  for (const id of new Set([...Object.keys(before.tomb), ...Object.keys(after.tomb)]))
    if (before.tomb[id] !== after.tomb[id]) { out.tomb[id] = after.tomb[id] ?? 0; count++; }
  return count > NOTE_RECORDS ? null : out;
}
export function applyChanges(data, changes) {
  const out = { tomb: { ...data.tomb } };
  for (const name of ["entries", "lists"]) {
    const gone = new Set(changes.gone[name]), put = new Map(changes.put[name].map((r) => [r.id, r]));
    out[name] = data[name].filter((r) => !gone.has(r.id)).map((r) => { const next = put.get(r.id) || r; put.delete(r.id); return next; });
    out[name].push(...put.values());
  }
  for (const [id, t] of Object.entries(changes.tomb)) { if (t) out.tomb[id] = t; else delete out.tomb[id]; }
  return out;
}

/* ---------- IndexedDB ---------- */
const within = (work, ms = WAIT) => {
  let timer;
  return Promise.race([work, new Promise((_, no) => { timer = setTimeout(() => no(new Error("Storage didn’t answer.")), ms); })]).finally(() => clearTimeout(timer));
};
export function connect(library) {
  return within(new Promise((resolve, reject) => {
    const open = globalThis.indexedDB.open(databaseName(library), 1);
    open.onupgradeneeded = () => open.result.createObjectStore(SLOTS);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      // Lets another tab remove this library's copy.
      db.onversionchange = () => db.close();
      resolve(db);
    };
  }));
}
function run(db, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SLOTS, mode, { durability: "strict" });
    let request, reason;
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = tx.onerror = () => reject(reason || tx.error || new Error("Storage failed."));
    request = action(tx.objectStore(SLOTS), (error) => { reason = error; tx.abort(); });
  });
}
const otherSlot = (slot) => (slot === "a" ? "b" : "a");
const usable = (s) => !!s && Number.isFinite(s.rev) && !!readDiary(s.data) && s.data.entries.length === s.counts?.[0] && s.data.lists.length === s.counts?.[1];
const slotOf = ({ rev, id, mirrored, plain, unstamped, data }) => ({ rev, id, mirrored, plain, unstamped, at: Date.now(), counts: [data.entries.length, data.lists.length], data });

// `older` means the latest save could not be read and the one before it was used.
export async function readSaved(db) {
  const get = (key) => within(run(db, "readonly", (s) => s.get(key)));
  const head = (await get("head")) || null;
  if (!head) return { head };
  for (const slot of [head.slot, otherSlot(head.slot)]) {
    const saved = await get(slot).catch(() => null);
    if (usable(saved) && (slot !== head.slot || saved.id === head.id)) return { head, saved, older: slot !== head.slot };
  }
  return { head, saved: null, older: true };
}
// One transaction: either the new save and the pointer to it both land, or neither.
// Refused with code "changed" when another tab has saved since `head`.
export async function writeSaved(db, record, head) {
  const next = { slot: head ? otherSlot(head.slot) : "a", rev: record.rev, id: record.id };
  let landed = false;
  try {
    await within(run(db, "readwrite", (s, abort) => {
      const now = s.get("head");
      now.onsuccess = () => {
        const id = now.result?.id ?? null;
        if (id === (head?.id ?? null)) return;
        landed = id === next.id; // an earlier attempt that did finish
        abort(Object.assign(new Error("Saved in another tab."), { code: "changed" }));
      };
      s.put(slotOf(record), next.slot);
      s.put(next, "head");
    }), 30000);
  } catch (e) { if (!landed) throw e; }
  return next;
}
// The first copy only counts once it has been read back and compared. Until then
// there is no pointer to it, so an interrupted move simply starts again.
export async function writeChecked(db, record, head) {
  const slot = head ? otherSlot(head.slot) : "a", want = readDiary(record.data);
  await within(run(db, "readwrite", (s) => s.put(slotOf(record), slot)), 60000);
  const back = await within(run(db, "readonly", (s) => s.get(slot)), 60000);
  if (!usable(back) || !sameDiary(want, back.data)) {
    await run(db, "readwrite", (s) => s.delete(slot)).catch(() => {});
    throw Object.assign(new Error("The copy didn’t match."), { code: "mismatch" });
  }
  const next = { slot, rev: record.rev, id: record.id };
  await within(run(db, "readwrite", (s, abort) => {
    const now = s.get("head");
    now.onsuccess = () => { if ((now.result?.id ?? null) !== (head?.id ?? null)) abort(Object.assign(new Error("Saved in another tab."), { code: "changed" })); };
    return s.put(next, "head");
  }));
  return next;
}
// Can this browser hold it? Written and removed again.
export async function tryRoom(db, data) {
  await within(run(db, "readwrite", (s) => s.put(data, "room")), 60000);
  await run(db, "readwrite", (s) => s.delete("room"));
}

/* ---------- which copy to open ---------- */
// Pure. `stored` is what readSaved found, or null when IndexedDB can't be used.
//   data      the library to show, or null when nothing readable was found
//   rev, id   its number and id, when it already has them
//   plain     fingerprint of the last old copy without a stamp that was used
//   keep      copies to put in Backups before anything is written
//   resave    write it again: "main" (IndexedDB only) or "both"
//   move      first copy into IndexedDB, checked before it is used
//   dropBase  it may be older than what was last synced, so sync must start afresh
//   locked    show it, but don't allow edits
//   notice    what to tell the person: "old-version", "combined", "earlier", "lost-last"
export function choose({ stored, text, note }) {
  const stamp = readStamp(text), stopped = !!note?.stopped, old = () => (text === null ? null : parseDiary(text));
  const finish = (r) => {
    if (!note?.changes && !note?.tooBig) return r;
    if (!(note.rev > r.rev)) return r;
    r = { ...r, mirrored: r.mirrored && !stopped };
    if (!note.changes) return { ...r, dropBase: true, resave: "both", notice: "lost-last" };
    return { ...r, data: applyChanges(r.data, note.changes), rev: note.rev, id: note.id, resave: r.resave || "main" };
  };
  if (!stored) {
    if (stopped) return { data: old() || emptyDiary(), rev: stamp?.rev || 0, mirrored: false, locked: true };
    return { data: text === null ? emptyDiary() : old(), rev: stamp?.rev || 0, mirrored: true };
  }
  const { head, saved, older } = stored;
  if (!saved) {
    const data = text === null ? emptyDiary() : old(), rev = Math.max(stamp?.rev || 0, stopped ? 0 : note?.rev || 0);
    if (!data) return { data, rev, mirrored: true };
    // Something was there before and is gone, so this copy may be out of date.
    const lost = stopped || (!!head && (stamp?.rev || 0) < head.rev);
    if (lost) return finish({ data, rev, mirrored: true, dropBase: true, resave: "both", notice: "earlier" });
    return head ? { data, rev, id: stamp?.id, mirrored: true, resave: "both" } : { data, rev, id: stamp?.id, mirrored: true, move: text !== null };
  }
  // `unstamped`: the old copy has not been written since the move, and that is fine.
  const { rev, id, mirrored, plain } = saved;
  const main = { data: readDiary(saved.data), rev, id, mirrored, plain, ...(older ? { dropBase: true, resave: "both", notice: "earlier" } : {}) };
  // Browsers write localStorage to disk a few seconds late, so after a crash the
  // old copy can be missing, or from before our latest saves. Then bring it back up.
  const behind = older || !mirrored || stopped ? main : { ...main, resave: "both" };
  if (stamp?.id === id) return finish(main);
  if (text === null || (stamp ? stamp.rev < rev : plain === fingerprint(text))) return finish(text !== null && saved.unstamped ? main : behind);
  const other = old();
  if (!other) return finish(main);
  // A save that IndexedDB never confirmed: the old copy has it.
  if (stamp && stamp.rev > rev) return finish({ data: other, rev: stamp.rev, id: stamp.id, mirrored: !stopped, plain, resave: "main",
    ...(stamp.rev < head.rev ? { dropBase: true, resave: "both", notice: "earlier" } : {}) });
  // Edited by the version before FIX-5A. The newest version of each title wins, so
  // it makes no difference if this old copy is itself from before our latest saves.
  // Sync starts afresh, because an account can hand back a version dated earlier.
  const mine = finish(main), data = combine(mine.data, other), known = { rev: mine.rev, id: mine.id, plain: fingerprint(text), resave: "both" };
  if (!stamp && mirrored && !older && !stopped) {
    if (sameDiary(combine(mine.data, mine.data), data)) return { ...main, ...known };
    return { data, ...known, mirrored: true, dropBase: true, keep: [[main.data, "Before edits in older version"]], notice: "old-version" };
  }
  return { data, ...known, mirrored: false, dropBase: true,
    keep: [[mine.data, "Before combining: newer copy"], [other, "Before combining: older copy"]], notice: "combined" };
}
// Merging goes by id, so carry over any old record that never had one.
function combine(a, b) {
  const out = merge(a, b);
  for (const name of ["entries", "lists"]) {
    const loose = new Map([...a[name], ...b[name]].filter((r) => r && !r.id).map((r) => [JSON.stringify(r), r]));
    out[name].push(...loose.values());
  }
  return out;
}

/* ---------- a library that isn't open ---------- */
async function withDatabase(library, action) {
  let db = null;
  try { db = await connect(library); } catch { return action(null, null); }
  try {
    let stored = null;
    try { stored = await readSaved(db); } catch { return await action(null, null); }
    return await action(db, stored);
  } finally { db.close(); }
}
// An account library whose keys were all removed is gone, even if an older version
// that didn't know about this database left it behind.
export const removedEarlier = (library, storage) => !!library && storage.getItem(oldKey(library)) === null && storage.getItem(noteKey(library)) === null;

// null when this browser has no copy. Throws when it has one that can't be read.
export async function readLibrary(library, storage = localStorage) {
  if (removedEarlier(library, storage)) return null;
  return withDatabase(library, (db, stored) => {
    const found = choose({ stored, text: storage.getItem(oldKey(library)), note: readNote(storage.getItem(noteKey(library))) });
    if (!found.data || found.locked) throw new Error("Unreadable library");
    return found.data;
  });
}
// `splitBase` moves the sync history out of reach of older versions; see stopOld().
export async function saveLibrary(library, data, splitBase = async () => {}, storage = localStorage) {
  const text = storage.getItem(oldKey(library)), note = readNote(storage.getItem(noteKey(library)));
  await withDatabase(library, async (db, stored) => {
    const gone = removedEarlier(library, storage);
    const next = { rev: Math.max(stored?.head?.rev || 0, readStamp(text)?.rev || 0, note?.rev || 0) + 1, id: newId() };
    let mirrored = false;
    try { setImportant(oldKey(library), stamped(next, data), storage); mirrored = true; } catch (e) { if (!db) throw e; }
    if (!mirrored && !gone) await splitBase(library);
    const mark = () => setImportant(noteKey(library), noteText(mirrored ? { rev: next.rev } : { stopped: true, rev: next.rev, id: next.id, since: Date.now() }), storage);
    if (!db) return;
    try {
      await writeChecked(db, { ...next, mirrored, plain: text === null || readStamp(text) ? undefined : fingerprint(text), data }, stored.head);
      try { mark(); } catch (e) { if (!mirrored) throw e; }
    } catch (e) { if (!mirrored) throw e; }
  });
}
export async function checkLibraryRoom(library, data, storage = localStorage) {
  await withDatabase(library, async (db) => {
    if (db) return tryRoom(db, data);
    const key = libraryPrefix(library) + "room-check";
    try { setImportant(key, JSON.stringify(data), storage); } finally { storage.removeItem(key); }
  });
}
// An older version signing out removes an account library's keys but not this.
export async function removeLeftovers(active, storage = localStorage) {
  try {
    for (const { name } of await globalThis.indexedDB.databases()) {
      const [, project, id] = /^stubs-library@([a-z0-9]+)\.([0-9a-f-]{36})$/.exec(name) || [];
      if (id && id !== active?.id && removedEarlier({ project, id }, storage)) deleteLibraryDatabase({ project, id });
    }
  } catch {}
}
export const deleteLibraryDatabase = (library) => { try { globalThis.indexedDB.deleteDatabase(databaseName(library)); } catch {} };
