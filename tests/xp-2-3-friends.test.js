// XP-2 and XP-3: the monthly missions, and who can see a level, on the shipped SQL and in the app.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { A, B, clientFor, open, sql, stat4, xp3 } from "./support/database.js";

const disk = new Map();
globalThis.localStorage = { get length() { return disk.size; }, key: (i) => [...disk.keys()][i] ?? null, getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) };
globalThis.document = { documentElement: { dataset: {} }, querySelector: () => null, addEventListener() {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { norm } = await import("../js/core/library.js");
const { allMissions, missionsOf } = await import("../js/core/missions.js");
const { episodeViewings } = await import("../js/core/viewing-log.js");
const { gained, levelFor, sharedXp, workOutXp } = await import("../js/core/levels.js");
const { theirLevel } = await import("../js/components/their-level.js");
const { MISSIONS, levelPage, levelUp, monthTable, pictures, xpMessage } = await import("../js/components/picture-part.js");
const { friendHash, parseRoute } = await import("../js/core/routes.js");

/* ---------- missions ---------- */
let id = 0;
const film = (x) => norm({ id: "f" + ++id, title: "Film " + id, kind: "film", tmdb: id, year: 2020, runtime: 100, watched: "2027-01-05", added: Date.parse("2027-02-01"), originalLanguage: "en", ...x });
const show = (x) => norm({ id: "s" + ++id, title: "Show " + id, kind: "tv", tmdb: id, year: 2020, status: "watching", ...x });
// Every mission with its progress, for the month it first comes round.
const first = new Map();
for (let n = 0; n < 24; n++) for (const m of missionsOf(n)) if (!first.has(m)) first.set(m, n);
const monthOf = (n) => (2027 + Math.floor(n / 12)) + "-" + String(n % 12 + 1).padStart(2, "0");
function progress(name, make) {
  const n = first.get(name), month = monthOf(n), rows = make((day) => month + "-" + String(day).padStart(2, "0"), month).filter((e) => !e.wl);
  const m = allMissions(rows, episodeViewings(rows), month)[n].find((x) => x.id === name);
  return [m.have, m.of, m.date.slice(8)];
}

test("Three different missions a month, the same for everyone, and each has words and a picture", () => {
  assert.deepEqual(missionsOf(0), ["old", "films", "watchlist"]);
  const art = pictures();
  for (let n = 0; n < 240; n++) {
    const now = missionsOf(n);
    assert.equal(new Set(now).size, 3);
    assert.equal(now.filter((m) => missionsOf(n + 1).includes(m)).length, 0, "nothing comes two months running");
    for (const m of now) assert.ok(art.includes('id="bdg-p-' + MISSIONS[m][1] + '"'), m);
  }
  assert.equal(first.size, Object.keys(MISSIONS).length, "every mission is used");
});

test("Past months stay as they were, and nothing before the first month counts", () => {
  assert.deepEqual([allMissions([], [], "2026-12").length, allMissions([], [], "2027-01").length, allMissions([], [], "2028-02").length], [0, 1, 14]);
  const rows = [1, 2, 3].map((d) => film({ watched: "2026-12-0" + d, year: 1960 }));
  assert.ok(allMissions(rows, [], "2027-03").flat().every((m) => !m.have));
  const jan = [1, 2, 3].map((d) => film({ watched: "2027-01-0" + d }));
  assert.equal(allMissions(jan, [], "2027-06")[0].find((m) => m.id === "films").have, 3);
});

test("Each mission counts what it says, at its edge", () => {
  const p = (name, make) => progress(name, make);
  assert.deepEqual(p("films", (d) => { const a = film({ watched: d(1) }); return [a, norm({ ...a, id: "again", watched: d(2) }), film({ watched: d(3) })]; }), [2, 3, ""], "the same film twice is one film");
  assert.deepEqual(p("films", (d) => [1, 2, 9, 12].map((n) => film({ watched: d(n) }))), [3, 3, "09"]);
  assert.deepEqual(p("days", (d) => [film({ watched: d(1) }), film({ watched: d(1) }), film({ watched: d(4) }), show({ eps: { 1: [1, 2] }, epd: { 1.1: d(6), 1.2: d(8) } })]), [4, 4, "08"]);
  assert.deepEqual(p("ratings", (d) => [film({ watched: d(1), rating: 3 }), film({ watched: d(2) }), film({ watched: d(3), rating: 5 })]), [2, 3, ""]);
  assert.deepEqual([p("old", (d) => [film({ watched: d(1), year: 1990 }), film({ watched: d(1), year: 0 })]), p("old", (d) => [film({ watched: d(2), year: 1989 })])], [[0, 1, ""], [1, 1, "02"]]);
  const added = (d, n) => new Date(d(n) + "T12:00").getTime();
  assert.deepEqual(p("watchlist", (d) => [film({ watched: d(5), added: added(d, 5) }), film({ watched: d(5), added: added(d, 1), rewatch: true }), film({ wl: true, added: added(d, 1) })]), [0, 1, ""]);
  assert.deepEqual(p("watchlist", (d) => [film({ watched: d(5), added: added(d, 4) })]), [1, 1, "05"]);
  assert.deepEqual(p("country", (d) => [film({ watched: "", countries: ["Spain"] }), film({ watched: d(2), countries: ["Spain"] }), film({ watched: "2026-05-05", countries: ["Japan"] }), film({ watched: d(3), countries: ["Japan"] })]), [0, 1, ""]);
  assert.deepEqual(p("country", (d) => [film({ watched: d(2), countries: ["Peru", "Chile"] })]), [1, 1, "02"]);
  assert.deepEqual(p("country", (d) => [show({ countries: ["Korea"], eps: { 1: [1] }, epd: { 1.1: d(7) } })]), [1, 1, "07"], "a show still being watched has only its episodes' dates");
  assert.deepEqual([p("again", (d) => [film({ watched: d(2) })]), p("again", (d) => { const a = film({ watched: "" }); return [a, norm({ ...a, id: "b", watched: d(3) })]; })], [[0, 1, ""], [1, 1, "03"]]);
  assert.deepEqual([p("long", (d) => [film({ watched: d(2), runtime: 149 })]), p("long", (d) => [film({ watched: d(2), runtime: 150 })])].map((x) => x[0]), [0, 1]);
  assert.deepEqual(p("finish", (d) => [show({ status: "watching", watched: d(1) }), show({ status: "completed", watched: d(3) })]), [1, 1, "03"]);
  assert.deepEqual(p("decades", (d) => [1985, 1989, 1990, 2001].map((year, i) => film({ watched: d(i + 1), year }))), [3, 3, "04"]);
  assert.deepEqual([p("language", (d) => [film({ watched: d(2) }), film({ watched: d(2), originalLanguage: "" })]), p("language", (d) => [film({ watched: d(4), originalLanguage: "ko" })])].map((x) => x[0]), [0, 1]);
  for (const [name, genre] of [["animation", "Animation"], ["documentary", "Documentary"]]) assert.deepEqual(p(name, (d) => [film({ watched: d(4), genres: [genre] })]), [1, 1, "04"]);
  assert.deepEqual(p("genres", (d) => [film({ watched: d(1), genres: ["Crime", "Drama"] }), film({ watched: d(2), genres: ["Drama", "War", "Comedy"] })]), [4, 5, ""]);
  assert.deepEqual(p("review", (d) => [film({ watched: d(1), review: " " }), film({ watched: d(6), review: "Good" })]), [1, 1, "06"]);
});

test("A finished mission gives 200 XP once, says so, and is taken back with the entry", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-20T12:00") });
  const two = [film(), film({ watched: "2027-01-06" })], three = [...two, film({ watched: "2027-01-07" })], four = [...three, film({ watched: "2027-01-08" })];
  const [x2, x3, x4] = [two, three, four].map(workOutXp), won = gained(x2, x3);
  assert.deepEqual([x2.from.missions, x3.from.missions, x4.from.missions], [0, 200, 200]);
  assert.deepEqual([won.mission, gained(x3, x4).mission, x3.done], ["films", "", ["2027-01:films"]]);
  assert.equal(x3.months["2027-01"], x3.total);
  assert.match(xpMessage(won, false), /Mission done: Watch three films/);
  assert.match(levelUp(won), /Mission done: Watch three films/);
  const page = levelPage(x3, levelFor(x3.total), "2027-01", "Only you.");
  assert.match(page, /January’s missions.*<li class="done">.*Watch three films.*Done.*0 of 1/s);
  assert.doesNotMatch(page, /NaN|undefined|null/);
});

/* ---------- what friends may see ---------- */
test("Only what is shared counts towards the level friends get", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-01-20T12:00") });
  const rows = [film(), film({ priv: true, watched: "2027-01-06" }), film({ watched: "2026-01-06" }), film({ watched: "" }), film({ wl: true })];
  assert.deepEqual(sharedXp(rows, null), { total: 300, month: "2027-01", gained: 100 });
  assert.deepEqual(sharedXp(rows, "2027-01-01"), { total: 100, month: "2027-01", gained: 100 });
  assert.equal(workOutXp(rows).total, 400, "your own level has all of them");
});

const C = "c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3", JAN = "2027-01";
const xp = (total, got = 0, month = JAN) => ({ total, month, gained: got });
async function setup(from = xp3) {
  const db = await open(from), people = {};
  await db.exec(`insert into auth.users values ('${C}')`);
  for (const [name, uid] of [["max", A], ["ben", B], ["cat", C]]) {
    const client = clientFor(db, uid), call = async (fn, args) => { const r = await client.rpc(fn, args); if (r.error) throw new Error(r.error.message); return r.data; };
    const save = (changes) => call("stubs_save_profile", { changes }), { public_id: pid } = await save({ username: name, name });
    people[name] = { id: pid, call, save, client, uid, act: (p, action) => call("stubs_connect", { person: p.id, action }), see: (p) => call("stubs_view_person", { person: p.id }),
      level: (earned, level, day = null) => call("stubs_save_level", { earned, choices: { level, from: day } }), table: (month = JAN) => call("stubs_friends_levels", { in_month: month }) };
  }
  await people.ben.act(people.max, "ask"); await people.max.act(people.ben, "accept");
  return { db, ...people };
}
const kept = async (p) => (await p.client.from("stubs_profiles").select("xp").eq("user_id", p.uid).maybeSingle()).data.xp;

test("A level starts private and nothing is kept until it is shared", async () => {
  const { max, ben, cat } = await setup();
  for (const level of ["me", "friends", null]) assert.equal(await max.level(xp(500), level), false);
  assert.equal(await kept(max), null);
  for (const p of [ben, cat]) assert.equal("xp" in (await p.see(max)), false);
  assert.deepEqual(await ben.table(), []);
});

test("Friends, everyone, a stranger and a blocked person each get the right answer", async () => {
  const { max, ben, cat } = await setup();
  await max.save({ sharing: { level: "friends" } });
  assert.equal("xp" in (await ben.see(max)), false, "nothing to show until the app has sent it");
  assert.equal(await max.level(xp(500, 120), "friends"), true);
  const v = await ben.see(max);
  assert.deepEqual(v.xp, { total: 500 }, "the month is only for the friends' table");
  assert.equal("xp" in (await cat.see(max)), false);
  assert.deepEqual(await ben.table(), [{ id: max.id, name: "max", total: 500, gained: 120 }]);
  assert.deepEqual((await ben.table("2027-02")).map((r) => r.gained), [0], "a new month starts again");
  assert.deepEqual([await cat.table(), await max.table()], [[], []]);
  assert.deepEqual(["xp" in (await max.call("stubs_preview_profile", { friend: true })), "xp" in (await max.call("stubs_preview_profile", { friend: false }))], [true, false]);
  await max.save({ sharing: { level: "everyone" } });
  assert.equal("xp" in (await cat.see(max)), false, "a wider choice starts empty until the app saves again");
  await max.level(xp(500, 120), "everyone");
  assert.deepEqual([(await cat.see(max)).xp, await cat.table()], [{ total: 500 }, []], "the table is for friends");
  await max.act(ben, "block");
  assert.deepEqual([await ben.see(max), await ben.table()], [null, []]);
});

test("Hiding a level removes it, and a device that is behind can't put it back", async () => {
  const { max, ben } = await setup();
  await max.save({ sharing: { level: "friends", badges: "friends" } });
  await max.level(xp(500, 120), "friends");
  await max.save({ bio: "Hi", sharing: { badges: "me" }, lists: { l1: "friends" } });
  assert.equal((await ben.see(max)).xp.total, 500, "other changes leave it alone");
  await max.save({ shared_from: "2027-01-01" });
  assert.equal(await kept(max), null);
  assert.equal(await max.level(xp(500, 120), "friends"), false, "worked out before the first day was set");
  assert.equal(await max.level(xp(120, 120), "friends", "2027-01-01"), true);
  await max.save({ sharing: { level: "me" } });
  assert.equal(await kept(max), null);
  assert.deepEqual(["xp" in (await ben.see(max)), await ben.table()], [false, []]);
});

test("Only three numbers are stored, bad ones are refused and nobody signed out gets in", async () => {
  const { db, max } = await setup();
  await max.save({ sharing: { level: "friends" } });
  await max.level({ ...xp(500, 10), note: "SECRET" }, "friends");
  assert.deepEqual(await kept(max), xp(500, 10));
  for (const bad of [null, [], {}, xp(-1), xp(1.5), xp("500"), xp(1e9), xp(5, 6), xp(5, 1, "2027-13"), xp(5, 1, "soon"), { total: 5, gained: 1 }]) await assert.rejects(max.level(bad, "friends"), /stubs_level_invalid/);
  await assert.rejects(max.save({ sharing: { level: "all" } }), /stubs_sharing_invalid/);
  for (const call of ["stubs_save_level('{}', '{}')", "stubs_friends_levels('2027-01')"]) await assert.rejects(db.transaction(async (tx) => { await tx.exec("set local role anon"); await tx.query("select public." + call); }), /permission denied/);
  await assert.rejects(db.transaction(async (tx) => { await tx.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${A}', true)`); await tx.query("update public.stubs_profiles set xp = '{}'"); }), /permission denied/);
});

test("The SQL keeps profiles that already exist as they were", async () => {
  const { db, max, ben } = await setup(stat4);
  await max.save({ bio: "Hi", sharing: { activity: "friends", badges: "friends", stats: "friends" }, lists: { l1: "friends" }, shared_from: "2024-01-01" });
  await max.call("stubs_save_badges", { earned: [{ id: "triple", n: "3×", name: "Triple bill", look: "gold" }], choices: { level: "friends", from: "2024-01-01", lists: { l1: "friends" } } });
  const before = await ben.see(max);
  assert.equal(before.badges.length, 1);
  await db.exec(await sql("migrations/202612280019_xp3.sql"));
  assert.deepEqual(await ben.see(max), before);
});

test("A friend's level is drawn only when it is shared and levels aren't hidden", () => {
  const shown = theirLevel({ xp: { total: 57350 } }, "FACE");
  assert.match(shown.line, /^<p class="lvl-line">.*Level 75.*Director.*57,350 XP<\/small><\/p>$/);
  assert.match(shown.face, /^<span class="lvl-face" style="--p:\d+"><svg.*FACE<svg class="lvl-globe"/);
  for (const v of [{}, { xp: null }, { xp: { total: "9<b>" } }, { xp: { total: -5 } }, { xp: { total: NaN } }]) assert.deepEqual(theirLevel(v, "FACE"), { face: "FACE" });
  disk.set("stubs:hidelevels", "1");
  assert.deepEqual(theirLevel({ xp: { total: 5 } }, "FACE"), { face: "FACE" });
  disk.clear();
});

test("The table names everyone, ends the year properly and copes with an empty month", () => {
  const row = (x) => ({ id: "p1", face: "", name: "Ann", gained: 0, level: 3, ...x });
  const html = monthTable([row({ gained: 400 }), row({ me: true, gained: 100 })], "2027-12", "Note.");
  assert.match(html, /December XP.*data-person="p1".*width:100\.0%.*400.*class="me".*You.*width:25\.0%.*Starts again on 1 January\. Note\./s);
  assert.doesNotMatch(monthTable([row({ me: true })], "2027-01", ""), /NaN|undefined/);
  assert.deepEqual(parseRoute(friendHash({ kind: "tab", id: "month" })), { view: "friends", page: { kind: "tab", id: "month" } });
});

test("Share image and levels draw from the script that loads later", async () => {
  const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8"), app = await read("generated/app.js"), part = await read("generated/badges.js");
  for (const words of ["Where your XP comes from", "Images from TMDB", "Mission done: "]) assert.deepEqual([app.includes(words), part.includes(words)], [false, true], words);
});
