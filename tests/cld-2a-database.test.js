// Runs the shipped SQL on a real PostgreSQL engine (PGlite) with simulated
// sign-in. It is not a live Supabase project.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { createSupabaseProvider, wire } from "../js/services/supabase-provider.js";
import { canonical } from "../js/core/merge.js";

const sql = (path) => readFile(new URL("../supabase/" + path, import.meta.url), "utf8");
const A = "a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1", B = "b2b2b2b2-b2b2-4b2b-82b2-b2b2b2b2b2b2";
const same = (a, b) => assert.deepEqual(canonical(a), canonical(b));
const byId = (data) => ({ ...data, entries: data.entries.toSorted((a, b) => (a.id < b.id ? -1 : 1)) });

const shell = new PGlite();
await shell.exec(`create role anon; create role authenticated; create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  -- Supabase grants new tables and functions to both roles; the SQL must undo that.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;`);
await shell.exec(await sql("migrations/202612280001_cld1.sql"));
const cld1 = await shell.dumpDataDir("none");
await shell.exec(await sql("migrations/202612280002_cld2a.sql"));
await shell.exec(`insert into auth.users values ('${A}'), ('${B}')`);
const cld2a = await shell.dumpDataDir("none");
await shell.close();
// An open engine keeps the test process alive.
const opened = [];
const open = async (dump) => { const db = await PGlite.create({ loadDataDir: dump }); opened.push(db); return db; };
test.after(() => Promise.all(opened.map((db) => db.close())));

// The few query-builder calls the provider makes, run as that signed-in user.
// `max` imitates Supabase's cap on rows per response.
function clientFor(db, user, { max = 1000, beforeRpc } = {}) {
  const as = (query, params) => db.transaction(async (tx) => {
    await tx.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${user}', true)`);
    return (await tx.query(query, params)).rows;
  });
  const answer = (promise) => promise.then((data) => ({ data, error: null, status: 200 }),
    (e) => ({ data: null, error: { code: e.code, message: e.message }, status: 400 }));
  return {
    rpc: async (name, { changes }) => {
      await beforeRpc?.();
      return answer(as(`select public.${name}($1::jsonb) as r`, [JSON.stringify(changes)]).then((r) => r[0].r));
    },
    from(table) {
      let columns, where = [], params = [], tail = "", single = false;
      const add = (op) => (c, v) => { params.push(v); where.push(`${c} ${op} $${params.length}`); return q; };
      const q = {
        select: (c) => (columns = c, q), eq: add("="), gt: add(">"), lte: add("<="),
        order: (c) => (tail = " order by " + c, q), limit: (n) => (max = Math.min(n, max), q), maybeSingle: () => (single = true, q),
        then: (ok, bad) => answer(as(`select ${columns} from public.${table} where ${where.join(" and ")}${tail} limit ${max}`, params)
          .then((rows) => (single ? rows[0] || null : rows))).then(ok, bad),
      };
      return q;
    },
  };
}
const empty = () => ({ entries: [], lists: [], tomb: {} });
const film = (id, more) => ({ id, title: "Title " + id, kind: "film", u: 1700000000000, ...more });

test("The CLD-1 layout really had the faults CLD-2A removes", async () => {
  const db = await open(cld1);
  await db.exec(`insert into auth.users values ('${A}');
    insert into stubs_titles (user_id, title_key, media_type) values ('${A}', 'k', 'movie');
    insert into stubs_records (user_id, record_id, title_key, kind) values ('${A}', 'r', 'k', 'viewing');`);
  await assert.rejects(db.exec("update stubs_titles set title_key = 'linked'"), /foreign key/);
  await assert.rejects(db.exec(await sql("migrations/202612280002_cld2a.sql")), /already contains data/);
  await db.exec("rollback");
  assert.equal((await db.query("select title_key from stubs_records")).rows[0].title_key, "k", "a refused migration changes nothing");
  await db.exec("delete from stubs_titles");
  assert.equal((await db.query("select * from stubs_records")).rows.length, 0);
});

test("Both shipped isolation scripts pass on their own layout", async () => {
  await (await open(cld1)).exec(await sql("tests/cld1_isolation.sql"));
  const db = await open(cld2a);
  await db.exec("delete from auth.users");
  await db.exec(await sql("tests/cld2a_isolation.sql"));
});

test("Every diary field, unknown fields and lists survive a cloud round trip", async () => {
  const db = await open(cld2a), cloud = createSupabaseProvider(clientFor(db, A), A);
  assert.equal((await cloud.pull()).version, null, "a new account is empty, not missing");
  const data = {
    entries: [
      film("a", { watched: "2024-02-29", rating: 4.5, review: "Línea\n\"quoted\" 🎬", tags: ["x"], tagColors: { x: "#fff" }, gp: { ending: "Good" }, fav: true, liked: true, tmdb: 949, futureField: { deep: [1, null] } }),
      { id: "b", title: "Show", kind: "tv", u: 5, status: "watching", eps: { 1: [1, 2] }, epr: { "1.2": 4 }, sr: { 1: 3.5 }, srev: { 1: "ok" } },
      film("w", { wl: true, watched: "2024-01-01", note: "why" }),
      film("odd", { watched: "2024-02-31", tmdb: 0 }),
    ],
    lists: [{ id: "l", name: "Ranked", ranked: true, items: [{ title: "Z" }, { title: "A" }], u: 3 }, { id: "s", name: "Smart", rule: { all: [] }, items: [], u: 4 }],
    tomb: { gone: 1700000000001 },
  };
  assert.equal((await cloud.push(data, await cloud.pull())).conflict, false);
  same(byId((await cloud.pull()).data), byId(data));
  const rows = (await db.query("select record_id, kind, media_type, tmdb_id, watched_on::text from stubs_records where deleted_u is null order by 1")).rows;
  assert.deepEqual(rows.map((r) => [r.record_id, r.kind, r.media_type, r.tmdb_id == null ? null : Number(r.tmdb_id), r.watched_on]), [
    ["a", "viewing", "film", 949, "2024-02-29"], ["b", "viewing", "tv", null, null],
    ["odd", "viewing", "film", null, null], ["w", "watchlist", "film", null, "2024-01-01"]]);
});

test("Large libraries are paged past the row limit, then only changes are fetched", async () => {
  const db = await open(cld2a), cloud = createSupabaseProvider(clientFor(db, A, { max: 70 }), A);
  const data = { ...empty(), entries: Array.from({ length: 450 }, (_, i) => film("e" + i)) };
  await cloud.push(data, await cloud.pull());
  const first = await cloud.pull();
  assert.equal(first.data.entries.length, 450);
  const edited = structuredClone(first.data);
  edited.entries.find((e) => e.id === "e7").review = "New";
  edited.entries = edited.entries.filter((e) => e.id !== "e9");
  edited.tomb.e9 = 1800000000000;
  await cloud.push(edited, first);
  const next = await cloud.pull(first);
  assert.ok(next.version.rev - first.version.rev <= 4);
  same(byId(next.data), byId(edited));
  assert.equal((await db.query("select record_data::text t from stubs_records where record_id = 'e9'")).rows[0].t, "{}", "deleted text is not kept");
});

test("Two devices: a stale edit is refused and a repeated upload is harmless", async () => {
  const db = await open(cld2a), one = createSupabaseProvider(clientFor(db, A), A), two = createSupabaseProvider(clientFor(db, A), A);
  await one.push({ ...empty(), entries: [film("a")] }, await one.pull());
  const p1 = await one.pull(), p2 = await two.pull();
  const phone = { ...empty(), entries: [film("a", { review: "Phone" })] };
  assert.equal((await one.push(phone, p1)).conflict, false);
  assert.equal((await one.push(phone, p1)).conflict, false, "reply lost, same upload retried");
  assert.equal((await db.query("select * from stubs_records")).rows.length, 1);
  assert.equal((await two.push({ ...empty(), entries: [film("a", { review: "Laptop" })] }, p2)).conflict, true);
  assert.equal((await two.push({ ...empty(), tomb: { a: 1800000000000 } }, p2)).conflict, true, "a stale deletion is refused too");
  assert.equal((await one.pull()).data.entries[0].review, "Phone");
});

test("Accounts stay separate even when entry IDs match", async () => {
  const db = await open(cld2a), a = createSupabaseProvider(clientFor(db, A), A), b = createSupabaseProvider(clientFor(db, B), B);
  await a.push({ ...empty(), entries: [film("same", { review: "Private to A" })] }, await a.pull());
  assert.equal((await b.pull()).version, null);
  assert.equal((await b.push({ ...empty(), entries: [film("same", { review: "B" })] }, await b.pull())).conflict, false);
  assert.equal((await a.pull()).data.entries[0].review, "Private to A");
  // B's session asking for A's library by ID gets nothing.
  assert.equal((await createSupabaseProvider(clientFor(db, B), A).pull()).version, null);
});

test("A half emoji or NUL character cannot block an upload", async () => {
  const db = await open(cld2a), cloud = createSupabaseProvider(clientFor(db, A), A);
  const data = { ...empty(), entries: [film("a", { review: "cut \ud83c", note: "x\u0000y" })] };
  await assert.rejects(db.query("select $1::jsonb", [JSON.stringify(data)]));
  await cloud.push(data, await cloud.pull());
  const pulled = await cloud.pull();
  assert.equal(pulled.data.entries[0].note, "xy");
  const version = pulled.version.rev;
  await cloud.push(data, pulled);
  assert.equal((await cloud.pull()).version.rev, version, "cleaned text is not uploaded again");
  assert.deepEqual(wire({ a: undefined, b: [1] }), { b: [1] });
});

test("Failures become clear messages, and an oversized entry is refused", async () => {
  const old = createSupabaseProvider(clientFor(await open(cld1), A), A);
  await assert.rejects(old.pull(), /Run the CLD-2A SQL file/);
  const cloud = createSupabaseProvider(clientFor(await open(cld2a), A), A);
  await assert.rejects(cloud.push({ ...empty(), entries: [film("a", { review: "x".repeat(1100000) })] }, await cloud.pull()), /too large/);
  const status = (n) => ({ from: () => { const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: null, error: { code: "" }, status: n }) }; return q; } });
  await assert.rejects(createSupabaseProvider(status(401), A).pull(), /Sign in again/);
  await assert.rejects(createSupabaseProvider(status(0), A).pull(), /reach the cloud/);
});
