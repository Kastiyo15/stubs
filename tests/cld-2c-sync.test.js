// Automatic sync between simulated devices, on the shipped SQL and sync code.
import test from "node:test";
import assert from "node:assert/strict";
import { A, B, cld2a, clientFor, open } from "./support/database.js";
import { Device } from "./support/device.js";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";
import { wireText } from "../js/core/wire.js";

const film = (id, more) => ({ id, title: "Title " + id, kind: "film", year: 2000, watched: "2024-01-01", wl: false, rating: 3, review: "", tags: [], ...more });
const show = (id, more) => film(id, { kind: "tv", status: "watching", ongoing: true, eps: { 1: [1, 2] }, sn: { 1: 10 }, ...more });
const item = (n) => ({ title: "Item " + n, kind: "film", year: 2000 });
const list = (id, names, more) => ({ id, name: "List " + id, desc: "", ranked: true, items: names.map(item), ...more });
const texts = (s) => JSON.stringify([...s.entries.map(wireText).sort(), ...s.lists.map(wireText).sort(), Object.keys(s.tomb).sort()]);
const account = async (db, user = A) => (await createSupabaseProvider(clientFor(db, user), user).pull()).data;
async function settle(db, devices, user = A) {
  for (let i = 0; i < 3; i++) for (const d of devices) assert.equal(await d.sync(), "done");
  const cloud = texts(await account(db, user));
  for (const d of devices) {
    assert.equal(texts(d.store), cloud);
    assert.equal(d.app.waiting(), 0);
    assert.equal(texts(JSON.parse(d.disk.get(`stubs:@proj.${user}:v2`) || '{"entries":[],"lists":[],"tomb":{}}')), cloud);
  }
}
async function pair(...records) {
  const db = await open(cld2a), one = new Device(db, A, { skew: 9e8 }), two = new Device(db, A, { skew: -9e8 });
  for (const r of records) (r.items ? one.app.saveList : one.app.saveEntry)(r);
  await settle(db, [one, two]);
  return { db, one, two };
}

test("Edits to different details combine, whatever the clocks say", async () => {
  const { db, one, two } = await pair(film("a", { tags: ["x", "y"] }), show("t"), list("l", [1, 2, 3]));
  one.edit("a", { rating: 5, tags: ["y", "z"] });
  two.edit("a", { review: "Loved it", tags: ["x", "y", "w"], genres: ["Drama"] });
  one.edit("t", { epr: { "1.1": 4 }, sr: { 1: 5 } });
  two.edit("t", { epr: { "1.2": 2 }, eps: { 1: [1, 2, 3] } });
  one.app.saveList(list("l", [3, 1, 2]));
  two.app.saveList(list("l", [1, 2, 3, 4], { name: "Renamed" }));
  assert.equal(two.app.waiting(), 3);
  await settle(db, [two, one]);
  assert.deepEqual([one.choices(), two.choices()], [[], []]);
  const a = one.entry("a"), t = one.entry("t"), l = one.store.lists[0];
  assert.equal(a.rating, 5); assert.equal(a.review, "Loved it"); assert.deepEqual([...a.tags].sort(), ["w", "y", "z"]); assert.deepEqual(a.genres, ["Drama"]);
  assert.deepEqual(t.epr, { "1.1": 4, "1.2": 2 }); assert.deepEqual(t.eps, { 1: [1, 2, 3] }); assert.deepEqual(t.sr, { 1: 5 });
  assert.equal(l.name, "Renamed"); assert.deepEqual(l.items.map((i) => i.title), ["Item 3", "Item 1", "Item 2", "Item 4"]);
});

test("The same detail changed twice keeps both versions and holds up nothing else", async () => {
  const { db, one, two } = await pair(film("a"), film("b"), show("t"));
  one.edit("a", { review: "From one", rating: 5 }); two.edit("a", { review: "From two", rating: 5 });
  one.edit("t", { status: "completed", ongoing: false }); two.edit("t", { eps: { 1: [9] } });
  two.edit("b", { rating: 1 });
  await settle(db, [one, two]);
  assert.equal(one.choices().length, 0);
  assert.equal(one.entry("b").rating, 1);
  const [a, t] = two.choices();
  assert.equal(two.entry("a").review, "From one");
  assert.deepEqual(a.groups, [{ name: "review", mine: { review: "From two" }, theirs: { review: "From one" } }]);
  assert.equal(t.groups[0].name, "progress"); // a finished show with half-watched seasons makes no sense
  assert.deepEqual(two.entry("t").eps, { 1: [1, 2] });
  // Choosing this device's version reaches the other device; closing the app first loses nothing.
  two.kill();
  assert.equal(two.choices().length, 2);
  two.app.saveEntry(two.app.resolveConflict(two.choices()[0], "mine", two.entry("a")));
  await settle(db, [two, one]);
  assert.equal(one.entry("a").review, "From two");
  assert.equal(two.choices().length, 1);
  // Clearing a detail is a choice as well.
  one.edit("a", { review: "Again" }); two.edit("a", { review: "" });
  await settle(db, [one, two]);
  assert.equal(two.choices().filter((c) => c.id === "a").length, 1);
});

test("An edit beats a deletion on either side, and an untouched title is deleted", async () => {
  const { db, one, two } = await pair(film("a"), film("b"), film("c"), film("d"));
  one.app.removeEntry("a"); two.edit("a", { rating: 1 });
  two.app.removeEntry("b"); one.edit("b", { rating: 2 });
  one.app.removeEntry("c");
  one.app.removeEntry("d"); two.app.removeEntry("d");
  await settle(db, [one, two]);
  assert.deepEqual(one.store.entries.map((e) => e.id).sort(), ["a", "b"]);
  assert.deepEqual([...one.choices(), ...two.choices()].map((c) => c.type + c.id).sort(), ["deleted-therea", "deleted-hereb"].sort());
  // Putting a deleted title back works even with a slow clock.
  two.app.saveEntry(film("c", { review: "Back" }));
  two.store.entries.find((e) => e.id === "c").u = 5;
  await settle(db, [two, one]);
  assert.equal(one.entry("c").review, "Back");
});

test("A version awaiting a choice survives a later deletion elsewhere", async () => {
  const { db, one, two } = await pair(film("a"));
  one.edit("a", { review: "One" }); two.edit("a", { review: "Two" });
  await settle(db, [one, two]);
  one.app.removeEntry("a");
  await settle(db, [one, two]);
  const [c] = two.choices();
  two.app.saveEntry(two.app.resolveConflict(c, "mine", undefined));
  await settle(db, [two, one]);
  assert.equal(one.entry("a").review, "Two");
});

test("Shutting the app at any step loses nothing and invents no conflicts", async () => {
  for (let at = 0, finished = false; !finished; at++) {
    const { db, one, two } = await pair(film("a"), film("b"), film("c"));
    one.edit("a", { rating: 5 }); one.app.removeEntry("b"); await one.sync();
    two.edit("a", { review: "Mine" }); two.edit("c", { rating: 1 }); two.app.saveEntry(film("new"));
    let n = 0;
    two.step = () => { if (n++ === at) { two.step = null; two.life = null; } };
    finished = (await two.sync()) === "done";
    two.step = null;
    if (!finished) { two.boot(); two.edit("a", { review: "Mine, longer" }); two.edit("c", { rating: 2 }); }
    await settle(db, [two, one]);
    assert.deepEqual(one.choices().concat(two.choices()), [], "step " + at);
    assert.deepEqual([one.entry("a").rating, one.entry("a").review, one.entry("b"), one.entry("c").rating, !!one.entry("new")],
      [5, finished ? "Mine" : "Mine, longer", undefined, finished ? 1 : 2, true], "step " + at);
    assert.ok(at < 60);
    if (finished) assert.ok(at > 8);
    await db.close();
  }
});

test("Lost replies are not mistaken for another device", async () => {
  const { db, one, two } = await pair(film("a"), film("b"));
  let lose = true;
  one.hooks.after = (name) => { if (lose && name === "stubs_push") { lose = false; throw 0; } };
  one.edit("a", { review: "v1" }); one.app.removeEntry("b");
  assert.match(await one.sync(), /^error: Couldn’t reach/);
  assert.equal(one.app.waiting(), 2);
  one.edit("a", { review: "v2" }); one.app.saveEntry(film("b", { review: "undone" }));
  await settle(db, [one, two]);
  assert.deepEqual(one.choices(), []);
  assert.equal(two.entry("a").review, "v2"); assert.equal(two.entry("b").review, "undone");
});

test("Editing continues while a sync is running", async () => {
  const { db, one, two } = await pair(film("a"));
  one.hooks.before = (name) => { if (name === "stubs_push") { one.hooks.before = null; one.edit("a", { rating: 1 }); } };
  one.edit("a", { rating: 2 });
  assert.equal(await one.sync(), "done");
  assert.equal(one.app.waiting(), 1);
  await settle(db, [one, two]);
  assert.equal(two.entry("a").rating, 1);
  assert.deepEqual(one.choices(), []);
  // An open form defers everything rather than changing underneath the person.
  two.edit("a", { review: "x" }); await two.sync();
  assert.equal(await one.sync({ busy: () => true }), "deferred");
  assert.equal(one.entry("a").review, "");
});

test("Full storage and a reset account stop safely", async () => {
  const { db, one, two } = await pair(film("a"), film("b"));
  one.edit("a", { review: "y".repeat(500) }); await one.sync();
  const before = texts(two.store);
  two.room = 400;
  assert.match(await two.sync(), /couldn’t be saved/);
  assert.equal(texts(two.store), before);
  two.room = Infinity;
  await settle(db, [two, one]);
  await db.exec("alter table stubs_sync_state disable trigger all; update stubs_sync_state set rev = 1");
  assert.match(await two.sync(), /reset/);
  assert.equal(two.store.entries.length, 2);
});

test("A device that never synced keeps its own unsent edits", async () => {
  const { db, one } = await pair(film("a"), film("b"));
  const three = new Device(db, A);
  three.disk.set(`stubs:@proj.${A}:v2`, JSON.stringify({ entries: [{ ...film("a", { review: "Offline note" }), u: 1 }, { ...film("b", { rating: 5 }), u: 1 }, { ...film("z"), u: 1 }], lists: [], tomb: {} }));
  three.boot();
  assert.equal(three.app.waiting(), null);
  await settle(db, [three, one]);
  assert.equal(one.entry("a").review, "Offline note");
  assert.ok(one.entry("z"));
  assert.deepEqual(three.choices().map((c) => [c.id, c.groups[0].mine.rating]), [["b", 5]]);
});

test("Preferences follow the account, device layouts and keys do not", async () => {
  const { db, one, two } = await pair(film("a"));
  const p = createSupabaseProvider(clientFor(db, A), A), s = await p.settings();
  await p.saveSettings({ ...s.data, library: { state: "ready", job: "j" } }, s.rev);
  one.app.appState.config = { ...one.app.appState.config, region: "US", tmdb: "SECRETKEY", token: "SECRETTOKEN" };
  one.app.writePreference("nope", ["n1"]); one.app.writePreferenceRaw("layout", "poster"); one.app.writePreferenceRaw("sort", "rating");
  two.app.writePreference("nope", ["n2"]);
  await settle(db, [one, two]);
  assert.deepEqual(one.app.readPreference("nope").sort(), ["n1", "n2"]);
  assert.deepEqual(two.app.readPreference("nope").sort(), ["n1", "n2"]);
  assert.equal(two.app.appState.config.region, "US");
  assert.equal(two.app.readPreferenceRaw("sort"), "rating");
  assert.equal(two.app.readPreferenceRaw("layout"), null);
  const { data } = await p.settings();
  assert.deepEqual(data.library, { state: "ready", job: "j" });
  const dump = JSON.stringify((await db.query("select * from stubs_preferences")).rows) + JSON.stringify([...two.disk]);
  assert.ok(!dump.includes("SECRET"));
});

test("Two accounts on one database never mix", async () => {
  const { db, one } = await pair(film("a"));
  const other = new Device(db, B);
  other.app.saveEntry(film("a", { review: "Someone else" }));
  await settle(db, [other], B);
  await settle(db, [one]);
  assert.equal(one.entry("a").review, "");
  assert.equal(other.store.entries.length, 1);
});

test("An idle sync writes nothing", async () => {
  const { db, one, two } = await pair(film("a"), list("l", [1]));
  const rev = async () => (await db.query("select rev from stubs_sync_state")).rows[0].rev;
  const before = await rev(), calls = [];
  one.hooks.before = (n) => void calls.push(n);
  await one.sync();
  assert.deepEqual(calls, ["select stubs_sync_state"]);
  await two.sync();
  assert.equal(await rev(), before);
});

// Every value typed on any device must end up in the account, wait in a choice on
// the device it was typed on, or have been replaced by someone who could see it.
const seeds = process.env.SYNC_SEEDS ? process.env.SYNC_SEEDS.split(",").map(Number) : Array.from({ length: 12 }, (_, i) => i + 1);
test("Random edits, deletions, crashes and lost connections always converge", async (t) => {
  for (const seed of seeds) await t.test("seed " + seed, async () => {
    let x = seed * 2654435761 >>> 0;
    const rnd = () => ((x = (Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9) >>> 0), ((x ^ (x >>> 13)) >>> 0) / 4294967296);
    const pick = (a) => a[Math.floor(rnd() * a.length)], db = await open(cld2a);
    const devices = [0, 4e9, -4e9].map((skew) => new Device(db, A, { skew }));
    const open_ = new Set(); let token = 0, name = 0;
    const value = () => { const v = "v" + ++token + "."; open_.add(v); return v; };
    const seen = (r) => { for (const v of JSON.stringify(r).match(/v\d+\./g) || []) open_.delete(v); };
    const change = (d, r, f, v) => { seen(r[f] ?? ""); return d.edit(r.id, { [f]: v }); };
    function act(d) {
      const r = pick(d.store.entries), l = pick(d.store.lists), k = rnd();
      if (!r || k < 0.2) return d.app.saveEntry((rnd() < 0.7 ? film : show)("e" + ++name, { review: value() }));
      if (k < 0.45) return change(d, r, "review", value());
      if (k < 0.6 && r.kind === "tv") {
        // Only the season being written about is replaced.
        const n = pick([1, 2]);
        seen(r.srev?.[n] ?? "");
        return d.edit(r.id, { srev: { ...r.srev, [n]: value() } });
      }
      if (k < 0.7) return d.edit(r.id, { tags: [...(r.tags || []), value()] });
      if (k < 0.8) { seen(r); return d.app.removeEntry(r.id); }
      if (!l || k < 0.84) return d.app.saveList(list("l" + ++name, [1, 2, 3], { desc: value() }));
      if (k < 0.88) { seen(l); return d.app.removeList(l.id); }
      const next = structuredClone(l);
      if (k < 0.93) next.items.push({ ...item(value()) });
      else if (k < 0.96) next.items.reverse();
      else { seen(l.desc); next.desc = value(); }
      return d.app.saveList(next);
    }
    for (const d of devices) {
      const flaky = () => { if (rnd() < 0.12) throw 0; };
      d.hooks = { before: flaky, after: flaky };
    }
    const running = new Map();
    for (let i = 0; i < 160; i++) {
      const d = pick(devices), k = rnd();
      if (k < 0.6) act(d);
      else if (k < 0.92) { if (!running.has(d)) running.set(d, d.sync().finally(() => running.delete(d))); }
      else if (k < 0.96) { d.kill(); running.delete(d); }
      else await running.get(d);
      if (rnd() < 0.5) await new Promise((r) => setImmediate(r));
    }
    await Promise.all(running.values());
    for (const d of devices) d.hooks = {};
    await settle(db, devices);
    const cloud = JSON.stringify(await account(db)), choices = JSON.stringify(devices.map((d) => d.choices()));
    assert.deepEqual([...open_].filter((v) => !cloud.includes(v) && !choices.includes(v)), []);
    await db.close();
  });
});
