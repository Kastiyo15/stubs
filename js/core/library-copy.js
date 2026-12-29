// Pure comparison between a device library and an account library. It decides
// nothing risky by itself: anything that differs, repeats or was deleted before
// is reported for the person to choose. Records are never rewritten or re-keyed.
import { wireText, contentText } from "./wire.js";
import { norm } from "./library.js";
import { keyer } from "./title-identity.js";

const MAX_ENTRY = 900000, MAX_LIST = 4000000;
const revision = (r) => Number(r?.u) || 0;
const index = (rows) => new Map(rows.map((r) => [String(r.id), r]));
const identity = (rows) => {
  const key = keyer(rows);
  return (e) => key(e) + "|" + e.watched + "|" + e.wl;
};
const PERSONAL = ["rating", "review", "note", "liked", "fav", "rewatch", "tags", "status", "seasons", "eps", "epr", "epd", "sr", "srev", "gp", "place", "via", "company", "prio"];
const personal = (e) => contentText(Object.fromEntries(PERSONAL.map((k) => [k, e[k]])));

// Each item: { type, collection, record, account?, newer?, differs?, deleted? }
//   same       identical apart from the save time
//   add        only on this device
//   differ     same ID, different content
//   duplicate  another ID, but the same title, date and kind of entry
//   deleted    removed from the account after this copy was last saved
//   blocked    cannot be stored (no usable ID, repeated ID or too large)
export function compareLibraries(device, account) {
  const items = [];
  const normal = (rows) => rows.filter((r) => typeof r.title === "string").map(norm);
  const deviceRows = normal(device.entries), accountRows = normal(account.entries);
  const key = identity([...deviceRows, ...accountRows]);
  const present = new Map(accountRows.map((e) => [key(e), e]));
  const lists = new Map(account.lists.map((l) => [contentText({ ...l, id: "" }), l]));
  for (const collection of ["entries", "lists"]) {
    const live = index(account[collection]), seen = new Set();
    for (const record of device[collection]) {
      const id = record?.id == null ? "" : String(record.id), push = (type, more) => items.push({ type, collection, record, ...more });
      const named = collection === "lists" || typeof record?.title === "string";
      if (!id || id.length > 512 || seen.has(id) || !named || JSON.stringify(record).length > (collection === "lists" ? MAX_LIST : MAX_ENTRY)) {
        push("blocked");
        continue;
      }
      seen.add(id);
      const other = live.get(id), removed = Number(account.tomb[id]) || 0;
      if (other) {
        if (contentText(other) === contentText(record)) push("same");
        else push("differ", { account: other, newer: revision(record) > revision(other) ? "device" : revision(record) < revision(other) ? "account" : "" });
      } else if (removed > revision(record)) push("deleted", { deleted: removed });
      else if (collection === "lists") {
        const twin = lists.get(contentText({ ...record, id: "" }));
        push(twin ? "duplicate" : "add", twin && { account: twin, differs: false });
      } else {
        const row = norm(record), twin = present.get(key(row));
        push(twin ? "duplicate" : "add", twin && { account: twin, differs: personal(row) !== personal(twin) });
      }
    }
  }
  return items;
}

// Deletions this device knows about. They only travel for IDs the account has
// never held, so copying a library can never remove something from the account.
export function newTombstones(device, account, version) {
  const known = new Set([...Object.keys(version?.entries || {}), ...Object.keys(version?.lists || {}), ...Object.keys(account.tomb)]);
  const live = new Set([...device.entries, ...device.lists].map((r) => String(r?.id)));
  return Object.fromEntries(Object.entries(device.tomb).filter(([id, t]) => id && id.length <= 512 && Number.isFinite(t) && t > 0 && !known.has(id) && !live.has(id)));
}

// Turn the person's choices into the exact records to store.
export function chosenRecords(items, picked) {
  const out = { entries: [], lists: [] };
  items.forEach((item, i) => {
    if (item.type !== "add" && !(["differ", "duplicate", "deleted"].includes(item.type) && picked.has(i))) return;
    let { record } = item;
    // It must be newer than the deletion, or the next sync would remove it again.
    if (item.type === "deleted") record = { ...record, u: Math.max(revision(record), item.deleted + 1) };
    if (item.type === "differ") record = { ...record, u: Math.max(revision(record), revision(item.account) + 1) };
    out[item.collection].push(structuredClone(record));
  });
  return out;
}

// Bring cloud records into this browser's copy of the account library. Anything
// already here is kept as it is, including edits that were never uploaded.
export function addMissing(local, cloud, preferCloud = new Set()) {
  const out = { entries: [], lists: [], tomb: { ...local.tomb } };
  let differing = 0;
  for (const name of ["entries", "lists"]) {
    const rows = index(local[name]);
    for (const record of cloud[name]) {
      const id = String(record.id), mine = rows.get(id);
      if (mine && !preferCloud.has(id)) {
        if (contentText(mine) !== contentText(record)) differing++;
      } else if (mine || preferCloud.has(id) || !(local.tomb[id] > revision(record))) {
        rows.set(id, record);
        delete out.tomb[id];
      }
    }
    out[name] = [...rows.values()];
  }
  const live = new Set([...out.entries, ...out.lists].map((r) => String(r.id)));
  for (const [id, t] of Object.entries(cloud.tomb)) if (!live.has(id)) out.tomb[id] = Math.max(out.tomb[id] || 0, t);
  return { data: out, differing };
}
