// Keeps an open account library in step with the cloud. There is no separate
// queue that could fall out of step: what is waiting is always the difference
// between the saved diary and the last copy both sides agreed on, so an edit
// that reached this device's storage can't be forgotten, even after a crash.
import { countWaiting, identical, json, mergeAccount, openConflicts, outgoing } from "../core/account-merge.js";
import { setImportant } from "../core/cached-details.js";
import { mergeProfiles } from "../core/preference-sync.js";
import { scopedKey } from "../core/library-scope.js";
import { isJsonPreference, preferenceProfile, writePreference, writePreferenceRaw } from "../core/preference-store.js";
import { appState } from "../core/state.js";
import { canWriteStore, persist, saveCfg, stored } from "../core/storage.js";
import { snapshot } from "./backups.js";
import { getSyncBaseline, putSyncBaseline } from "./sync-baseline.js";

const CONFLICTS = scopedKey("conflicts");
export const accountBaselineKey = (id) => JSON.stringify(["supabase", id]);
// { data, version, profile, sent } or null before the first sync.
let base, loaded = "";

export function readConflicts() {
  try {
    const v = JSON.parse(localStorage.getItem(CONFLICTS) || "[]");
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
export function writeConflicts(items) {
  if (items.length) setImportant(CONFLICTS, JSON.stringify(items));
  else if (localStorage.getItem(CONFLICTS) !== null) localStorage.removeItem(CONFLICTS);
}
function addConflicts(found) {
  const saved = readConflicts(), known = new Set(saved.map((c) => c.key));
  const fresh = found.filter((c) => !known.has(c.key));
  if (!fresh.length) return;
  try { writeConflicts([...saved, ...fresh.map((c) => ({ ...c, at: Date.now() }))]); }
  catch { throw new Error("This browser is out of storage, so changes couldn’t be combined safely."); }
}
export async function loadBase(key) {
  if (loaded !== key) {
    const found = await getSyncBaseline(key);
    base = found?.version && found.data ? found : null;
    loaded = key;
  }
  return base;
}
// Another tab may have synced since this one last looked.
export function forgetBase() { base = undefined; loaded = ""; }
// null until this library has synced once in this browser.
export const waiting = () => (base ? countWaiting(appState.store, base.data) : null);

async function saveBase(key, next) {
  if (!(await putSyncBaseline(key, next))) throw new Error("This browser couldn’t record what has synced. Check its storage.");
  base = next;
}

// Resolves "deferred" when the diary must not change right now, otherwise "done".
// `busy()` is true while a form is open whose save would replace a whole entry.
export async function syncAccount(provider, { valid, busy, render }) {
  const key = provider.baselineKey(), may = () => valid() && canWriteStore();
  await loadBase(key);
  let pulled = base, moved = false;
  for (let attempt = 0; ; attempt++) {
    pulled = await provider.pull(pulled);
    if (!may() || busy()) return "deferred";
    const version = pulled.version || { rev: 0, entries: {}, lists: {} };
    // Revisions only ever grow. Fewer means the account was reset or replaced.
    if (base && version.rev < base.version.rev)
      throw new Error("This account was deleted or its data was reset, so syncing stopped to protect this copy. Export a backup before continuing.");
    const news = !base || version.rev !== base.version.rev;
    moved ||= news;
    if (!news && !base.sent && identical(appState.store, base.data)) break;
    const old = appState.store, { data, conflicts, removed } = mergeAccount(old, pulled.data, base?.data, { sent: base?.sent });
    // Keep the other version before the diary changes, so a crash can't lose it.
    addConflicts(conflicts);
    if (!identical(data, old, json)) {
      snapshot(old, removed >= 10 ? "Before sync removals" : undefined);
      appState.store = data;
      if (!persist()) { appState.store = old; throw new Error("Changes from your account couldn’t be saved in this browser. Check its storage."); }
      render();
    }
    if (!(await stored())) throw new Error("Changes from your account couldn’t be stored in this browser yet.");
    if (!may()) return "deferred";
    if (news || base.sent) {
      // The account's changes are now part of this diary, so later ones are
      // compared with this copy and not with an older one.
      await saveBase(key, { data: pulled.data, version, profile: base?.profile });
      if (!may()) return "deferred";
    }
    // A copy, because editing continues while this uploads.
    const sending = structuredClone(appState.store), sent = outgoing(sending, base.data);
    if (Object.keys(sent).length) {
      if (!(await stored())) return "deferred";
      await saveBase(key, { ...base, sent });
      if (!may()) return "deferred";
    }
    const result = await provider.push(sending, pulled);
    if (!valid()) return "deferred";
    if (!result.conflict) {
      if ((result.sent || base.sent) && (await stored())) await saveBase(key, { data: sending, version: result.version, profile: base.profile });
      break;
    }
    if (attempt >= 5) throw new Error("Your account is changing on another device. Trying again shortly.");
  }
  if (!may()) return "deferred";
  await syncPreferences(provider, key, moved, render);
  const open = readConflicts(), left = openConflicts(open, appState.store);
  if (left.length !== open.length) writeConflicts(left);
  return "done";
}

async function syncPreferences(provider, key, moved, render) {
  for (let i = 0; i < 4; i++) {
    const mine = preferenceProfile(appState.config);
    if (!moved && base.profile && !mergeProfiles(mine, base.profile, base.profile).remote) return;
    const { data, rev } = await provider.settings();
    const { local, remote, agreed } = mergeProfiles(mine, data.profile, base.profile);
    // Everything else in this row, such as an unfinished copy, is left as it is.
    if (remote && !(await provider.saveSettings({ version: 1, ...data, profile: remote }, rev))) { moved = true; continue; }
    if (local) {
      for (const [k, v] of Object.entries(local.values)) (isJsonPreference(k) ? writePreference : writePreferenceRaw)(k, v);
      const { region, home } = local.settings;
      const next = { ...(/^[A-Z]{2}$/.test(region) ? { region } : {}), ...(typeof home === "boolean" ? { home } : {}) };
      if (Object.keys(next).length) {
        appState.config = { ...appState.config, ...next };
        saveCfg();
      }
      render();
    }
    return saveBase(key, { ...base, profile: agreed });
  }
}
