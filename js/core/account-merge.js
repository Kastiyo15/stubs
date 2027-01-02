// Three-way merge for an account library: this device, the account and the copy
// both last agreed on. Edits to different details combine. Only a detail changed
// differently on both sides becomes a conflict, and it never holds up the rest.
// Decisions compare content, never clocks: a device with a wrong time can't win.
import { norm } from "./library.js";
import { normList } from "./lists.js";
import { canonical } from "./merge.js";
import { wire } from "./wire.js";

export const json = (v) => JSON.stringify(canonical(wire(v ?? null)));
const same = (a, b) => a === b || json(a) === json(b);
const object = (v) => !!v && typeof v === "object" && !Array.isArray(v);
// Agreed copies are never edited in place, so their text can be remembered.
const texts = new WeakMap();
const recordText = (r) => texts.get(r) ?? (texts.set(r, json(r)), texts.get(r));
const rev = (r) => Number(r?.u) || 0;
const index = (rows) => new Map((rows || []).map((r) => [String(r.id), r]));

// Details that only make sense together are decided together.
const GROUPS = {
  entries: { title: ["title", "kind", "year", "tmdb", "imdb"], watched: ["wl", "watched", "rewatch"], progress: ["status", "ongoing", "seasons", "eps", "sn"] },
  lists: {},
};
const MAPS = new Set(["epr", "epd", "eprev", "sr", "srev", "gp", "scores", "tagColors"]);
const SETS = new Set(["tags", "company"]);
// Looked-up facts, and the order things are planned in: not worth a question, so when
// both sides changed one, keep the account's.
const FACTS = new Set(["lbTitle", "lbYear", "genres", "cast", "castSource", "directors", "countries", "languages", "originalLanguage",
  "runtime", "bd", "po", "focus", "availableSeasons", "ns", "added", "tagColors", "prio", "upnext"]);
const REVISION = new Set(["id", "u", "repairBase"]);

// Editing one detail also tidies the others, so compare tidied versions.
const view = (collection, r) => ({ ...r, ...(collection === "entries" ? norm(r) : normList(r)) });
const groupOf = (collection, field) => Object.entries(GROUPS[collection]).find(([, f]) => f.includes(field))?.[0] || field;

function mergeMap(base = {}, a = {}, b = {}) {
  if (![base, a, b].every(object)) return null;
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b), ...Object.keys(base)])) {
    const ca = !same(a[k], base[k]), cb = !same(b[k], base[k]);
    if (ca && cb && !same(a[k], b[k])) return null;
    const v = ca ? a[k] : b[k];
    if (v !== undefined) out[k] = v;
  }
  return out;
}
export function mergeSet(base = [], a = [], b = []) {
  const had = new Set(base.map(json)), left = new Set(a.map(json)), right = new Set(b.map(json));
  return [...b.filter((x) => left.has(json(x)) || !had.has(json(x))), ...a.filter((x) => !had.has(json(x)) && !right.has(json(x)))];
}
// Two devices can add to or remove from the same list. Reordering on one is kept.
function mergeItems(base = [], a = [], b = []) {
  const key = (x) => x.kind + (x.tmdb ? "#" + x.tmdb : "|" + String(x.title).toLowerCase() + "|" + x.year);
  const [mb, ma, mr] = [base, a, b].map((rows) => new Map(rows.map((x) => [key(x), x])));
  if (mb.size !== base.length || ma.size !== a.length || mr.size !== b.length) return null;
  const shared = (rows) => rows.map(key).filter((k) => ma.has(k) && mr.has(k) && mb.has(k)).join("\n");
  const [o, x, y] = [base, a, b].map(shared);
  if (x !== o && y !== o && x !== y) return null;
  // Follow the order of the side that reordered; otherwise the account's.
  const [first, second, seen] = x !== o ? [a, b, ma] : [b, a, mr], out = [];
  for (const item of [...first, ...second.filter((i) => !seen.has(key(i)))]) {
    const k = key(item), old = mb.get(k), mine = ma.get(k), theirs = mr.get(k);
    if (mine && theirs) out.push(!same(mine, old) && same(theirs, old) ? mine : theirs);
    else if (!old || !same(item, old)) out.push(item); // removed on one side, untouched on the other: leave it out
  }
  return out;
}

const blank = (collection, id) => (collection === "entries" ? { id, title: "", kind: "film" } : { id, name: "", items: [] });
const conflict = (collection, record, type, groups) => ({
  key: json([collection, String(record.id), type, groups?.map((g) => [g.name, g.mine])]), collection, id: String(record.id),
  name: record.title || record.name || "Untitled", type, ...(groups ? { groups, record } : {}),
});

function mergeRecord(collection, base, local, remote, now) {
  // Without a shared copy, an empty detail gives way to a filled-in one.
  const o = view(collection, base || blank(collection, local.id)), a = view(collection, local), b = view(collection, remote);
  if (!base && collection === "lists") delete o.name;
  const out = { ...remote }, groups = [], names = new Set();
  let took = false;
  for (const f of new Set([...Object.keys(o), ...Object.keys(a), ...Object.keys(b)])) if (!REVISION.has(f)) names.add(groupOf(collection, f));
  for (const name of names) {
    const fields = GROUPS[collection][name] || [name];
    const pick = (r) => Object.fromEntries(fields.filter((f) => r[f] !== undefined).map((f) => [f, r[f]]));
    const mine = pick(a), theirs = pick(b), old = pick(o);
    if (same(mine, theirs) || same(mine, old)) continue;
    let next = mine;
    if (!same(theirs, old)) {
      if (FACTS.has(name)) continue;
      // When in doubt a viewing stays private.
      if (name === "priv") { out.priv = true; took ||= theirs.priv !== true; continue; }
      const v = MAPS.has(name) ? mergeMap(o[name], a[name], b[name]) : SETS.has(name) ? mergeSet(o[name], a[name], b[name])
        : name === "items" ? mergeItems(o.items, a.items, b.items) : null;
      if (v === null) { groups.push({ name, mine, theirs }); continue; }
      next = { [name]: v };
    }
    for (const f of fields) if (f in next) out[f] = next[f]; else delete out[f];
    took = true;
  }
  delete out.repairBase;
  const merged = took ? { ...out, u: Math.max(now, rev(local) + 1, rev(remote) + 1) } : remote;
  return { merged, conflict: groups.length ? conflict(collection, merged, "edited", groups) : null };
}

const sentKey = (collection, id) => collection + ":" + id;
// What an upload is about to send. If its reply is lost, this is how the next
// pull recognises this device's own change instead of calling it a conflict.
export function outgoing(store, base) {
  const sent = {};
  for (const c of ["entries", "lists"]) {
    const old = index(base[c]), now = index(store[c]);
    for (const [id, r] of now) if (!old.has(id) || json(r) !== recordText(old.get(id))) sent[sentKey(c, id)] = r;
    for (const id of old.keys()) if (!now.has(id) && store.tomb[id]) sent[sentKey(c, id)] = null;
  }
  return sent;
}

// -> { data, conflicts, removed }. `data` is what this device should now hold and
// what the account should be brought to. Conflicting details show the account's
// version until the person chooses; `mine` keeps this device's version.
// `base` is null when the two have never synced; only then are clocks consulted,
// and only to decide whether a deletion or a surviving copy is newer.
export function mergeAccount(local, remote, base, { sent = {}, now = Date.now() } = {}) {
  const data = { entries: [], lists: [], tomb: {} }, conflicts = [], live = new Set();
  let removed = 0;
  for (const c of ["entries", "lists"]) {
    const left = index(local[c]), right = index(remote[c]), old = index(base?.[c]);
    const keep = (r) => { data[c].push(r); live.add(String(r.id)); };
    // Records from the account are copied so that nothing here shares them.
    const take = (b, a) => keep(a && json(a) === recordText(b) ? a : structuredClone(b));
    for (const id of new Set([...left.keys(), ...right.keys(), ...old.keys()])) {
      const a = left.get(id), b = right.get(id), mine = sent[sentKey(c, id)];
      const gone = Number(local.tomb[id]) || 0, goneThere = Number(remote.tomb[id]) || 0;
      let o = old.get(id);
      if (mine && b && same(mine, b)) o = mine;
      else if (mine === null && !b && goneThere) o = undefined;
      const changed = (r) => r !== o && (!o || (json(r) !== recordText(o) &&
        !same({ ...view(c, r), u: 0, repairBase: 0 }, { ...view(c, o), u: 0, repairBase: 0 })));
      if (a && b) {
        if (!changed(a)) take(b, a);
        else if (o && !changed(b)) keep(a);
        else {
          const r = mergeRecord(c, o, a, b, now);
          if (r.merged === b) take(b, a); else keep(structuredClone(r.merged));
          if (r.conflict) conflicts.push(r.conflict);
        }
      } else if (b) {
        // Missing here without a deletion mark is lost data, not a deletion.
        if (!gone) take(b);
        // The deletion had already synced, so another device has put the title back.
        else if (!o && (base ? base.tomb[id] : gone <= rev(b))) take(b);
        else if (o ? changed(b) : base) { take(b); conflicts.push(conflict(c, b, "deleted-here")); }
        else removed++;
      } else if (a) {
        if (o && !changed(a)) removed++;
        else if (!base && goneThere > rev(a)) removed++;
        else if (!o) keep(goneThere ? { ...a, u: Math.max(rev(a), goneThere + 1) } : a);
        else {
          keep({ ...a, u: Math.max(now, rev(a) + 1, goneThere + 1) });
          if (goneThere) conflicts.push(conflict(c, a, "deleted-there"));
        }
      }
    }
  }
  for (const tomb of [local.tomb, remote.tomb])
    for (const [id, t] of Object.entries(tomb)) if (!live.has(id) && Number.isFinite(t) && t > 0) data.tomb[id] = Math.max(data.tomb[id] || 0, Math.floor(t));
  return { data, conflicts, removed };
}

// Whether two copies are exactly equal, in any order. The second is an agreed
// copy unless `text` says otherwise.
export function identical(store, base, text = recordText) {
  if (["entries", "lists"].some((c) => store[c].length !== base[c].length) || json(store.tomb) !== json(base.tomb)) return false;
  return ["entries", "lists"].every((c) => {
    const old = index(base[c]);
    return store[c].every((r) => old.has(String(r.id)) && json(r) === text(old.get(String(r.id))));
  });
}
// How many entries and lists still have to reach the account. Every saved edit
// has a new revision, so this stays quick enough to run after each one.
export function countWaiting(store, base) {
  let n = 0;
  const live = new Set();
  for (const c of ["entries", "lists"]) {
    const old = index(base[c]);
    for (const r of store[c]) {
      const o = old.get(String(r.id));
      live.add(String(r.id));
      if (!o || rev(o) !== rev(r)) n++;
    }
  }
  for (const id of Object.keys(store.tomb)) if (!live.has(id) && !base.tomb[id]) n++;
  return n;
}

// The record to save for a choice: null means delete it, undefined means there is
// nothing to do because the live copy already shows that choice.
export function resolveConflict(item, choice, record) {
  if (item.type !== "edited") return choice === "delete" && record ? null : undefined;
  if (choice !== "mine") return undefined;
  // Deleted elsewhere since: bring the title back with this device's version.
  const next = structuredClone(record || item.record);
  for (const g of item.groups) for (const f of new Set([...Object.keys(g.theirs), ...Object.keys(g.mine)])) {
    if (f in g.mine) next[f] = g.mine[f]; else delete next[f];
  }
  return next;
}
// Drop choices that no longer matter: a deletion that has since happened anyway,
// or a version that already matches. This device's own version outlives a later
// deletion elsewhere, because that device never saw it.
export function openConflicts(items, store) {
  const rows = { entries: index(store.entries), lists: index(store.lists) };
  return items.filter((c) => {
    const r = rows[c.collection].get(c.id);
    if (c.type !== "edited") return !!r;
    if (!r) return true;
    const v = view(c.collection, r);
    return c.groups.some((g) => [...new Set([...Object.keys(g.mine), ...Object.keys(g.theirs)])].some((f) => !same(v[f], g.mine[f])));
  });
}
