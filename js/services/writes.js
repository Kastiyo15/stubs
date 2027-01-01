import { patchEntryDomain, splitEntryDomains, joinEntryDomains } from "../core/entry-domains.js";
import { toast } from "../components/toast.js";
import { appState } from "../core/state.js";
import { persist } from "../core/storage.js";

import { snapshot } from "./backups.js";
import { markDirty, schedule } from "./sync.js";

// Each edit has the same failure policy for titles and lists. Deferred edits
// belong to a transaction, which persists or rolls back the whole batch.
// onSaved gets the entries as they were before each change.
let offerUndo, saved = () => {};
function initWrites(onUndo, onSaved = () => {}) {
  offerUndo = onUndo;
  saved = onSaved;
}

function saveRecord(collection, record, defer, repairBase) {
  const { tomb } = appState.store;
  const records = appState.store[collection];
  const { id } = record;
  const index = records.findIndex((item) => item.id === id);
  const previous = records[index];
  const removedAt = tomb[id];
  const before = !defer && collection === "entries" ? records.slice() : null;
  const parts=collection==="entries" ? splitEntryDomains(record) : null;
  const content=parts ? joinEntryDomains({...parts,extra:{...(previous?splitEntryDomains(previous).extra:{}),...parts.extra}}) : record;
  const next = { ...content, u: Math.max(Date.now(), (Number(previous?.u) || 0) + 1, (Number(removedAt) || 0) + 1) };
  delete next.repairBase;
  if (collection === "entries" && Number.isFinite(repairBase)) {
    next.repairBase = repairBase;
    next.u = Math.max(next.u, repairBase + 1);
  }

  if (index < 0) records.push(next);
  else records[index] = next;
  delete tomb[id];
  if (defer) return true;

  if (!persist()) {
    if (index < 0) records.pop();
    else records[index] = previous;
    if (removedAt !== undefined) tomb[id] = removedAt;
    return false;
  }
  markDirty();
  schedule();
  if (before) saved(before);
  return true;
}

function removeRecord(collection, id) {
  const prior = structuredClone(appState.store);
  appState.store[collection] = appState.store[collection].filter((item) => item.id !== id);
  // Keep a deletion timestamp so another device cannot resurrect an older copy.
  appState.store.tomb[id] = Math.max(Date.now(), (Number(prior[collection].find(x=>x.id===id)?.u) || 0)+1, (Number(prior.tomb[id]) || 0)+1);
  if (!persist()) {
    appState.store = prior;
    return false;
  }
  offerUndo(prior, "Removed");
  snapshot(prior, "Before removal");
  markDirty();
  schedule();
  return true;
}

const saveEntry = (entry, defer) => saveRecord("entries", entry, defer);
// Only progress fields are written; a long-lived episode panel cannot
// overwrite an entry changed by sync or a different editor.
function saveProgress(id, patch, expectedRevision) {
  const current = appState.store.entries.find(e=>String(e.id)===String(id));
  if (!current || current.wl || current.kind!=="tv" || (expectedRevision!==undefined && (Number(current.u)||0)!==expectedRevision)) {
    toast("This TV entry changed. Reopen it before editing progress.");
    return false;
  }
  return saveRecord("entries",patchEntryDomain(current,"progress",patch),false);
}
const saveRepair = (entry, base) => saveRecord("entries", entry, true, base);
const saveList = (list, defer) => saveRecord("lists", list, defer);
const removeEntry = (id) => removeRecord("entries", id);
const removeList = (id) => removeRecord("lists", id);

// Library changes use a single local write and preserve sync tombstones.
function transaction(write, label) {
  const snap = structuredClone(appState.store);
  try {
    write();
    if (!persist()) throw Error("Storage full");
  } catch {
    appState.store = snap;
    return false;
  }
  if (label) {
    snapshot(snap, "Before " + label);
    offerUndo(snap, label);
  }
  markDirty();
  schedule();
  saved(snap.entries);
  return true;
}

export { initWrites, removeEntry, removeList, saveEntry, saveList, saveProgress, saveRepair, transaction };
