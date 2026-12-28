// Invitations, account limits and closed-off tables, on a real PostgreSQL engine
// (PGlite) with simulated sign-in. It is not a live Supabase project.
import test from "node:test";
import assert from "node:assert/strict";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";
import { LIMITS, overLimit } from "../js/core/account-limits.js";
import { A, B, cld2a, cld3a, clientFor, open, sql } from "./support/database.js";

const film = (id, more) => ({ id, title: "Title " + id, kind: "film", u: 1700000000000, ...more });
const empty = () => ({ entries: [], lists: [], tomb: {} });
const rows = async (db, query) => (await db.query(query)).rows;
const usage = async (db, user = A) => (await rows(db, `select entries, lists, bytes::int from stubs_sync_state where user_id = '${user}'`))[0];
// What the running totals must always equal.
const actual = async (db, user = A) => (await rows(db, `select
  (select count(*)::int from stubs_records where user_id = '${user}' and deleted_u is null) as entries,
  (select count(*)::int from stubs_lists where user_id = '${user}' and deleted_u is null) as lists,
  (select coalesce(sum(size), 0)::int from (select size, user_id from stubs_records union all select size, user_id from stubs_lists) s where user_id = '${user}') as bytes`))[0];
const as = (db, role, query, user = A) => db.transaction(async (tx) => {
  await tx.exec(`set local role ${role}; select set_config('request.jwt.claim.sub', '${user}', true)`);
  return (await tx.query(query)).rows;
});
const ask = async (db, email) => (await as(db, "supabase_auth_admin", `select public.stubs_check_invite('${JSON.stringify({ user: { email } })}') as r`))[0].r;

test("Only invited addresses pass the sign-up check, however they were typed", async () => {
  const db = await open(cld3a);
  assert.equal((await ask(db, "friend@example.com")).error.http_code, 403, "an empty list lets nobody in");
  await db.exec("insert into stubs_invites (email, note) values (E'  Friend@Example.com \\n', 'Sam')");
  assert.deepEqual(await ask(db, "friend@example.com"), {});
  assert.deepEqual(await ask(db, "FRIEND@example.com"), {});
  for (const email of ["friend@example.co", "friend+1@example.com", "%", "", null])
    assert.match((await ask(db, email)).error.message, /invitation list/);
  assert.equal((await as(db, "supabase_auth_admin", "select public.stubs_check_invite('{}') as r"))[0].r.error.http_code, 403);
  await assert.rejects(db.exec("insert into stubs_invites (email) values ('friend@EXAMPLE.com')"), /duplicate key/);
  await assert.rejects(db.exec("insert into stubs_invites (email) values ('not an address')"), /check constraint/);
  await db.exec("delete from stubs_invites");
  assert.equal((await ask(db, "friend@example.com")).error.http_code, 403);
});

test("App users can't see the invitation list, call the check or change their totals", async () => {
  const db = await open(cld3a);
  for (const role of ["anon", "authenticated"]) for (const query of ["select * from stubs_invites", "insert into stubs_invites (email) values ('a@b.c')",
    "select public.stubs_check_invite('{}')", "update stubs_sync_state set entries = -5", "delete from stubs_sync_state"])
    await assert.rejects(as(db, role, query), /permission denied/, role + ": " + query);
  await assert.rejects(as(db, "supabase_auth_admin", "insert into stubs_invites (email) values ('a@b.c')"), /permission denied/);
  await assert.rejects(as(db, "supabase_auth_admin", "select * from stubs_records"), /permission denied/);
});

test("Unused tables can be read by their owner but not written", async () => {
  const db = await open(cld3a);
  for (const table of ["stubs_profiles", "stubs_titles", "stubs_tv_progress", "stubs_list_items", "stubs_tombstones"]) {
    await as(db, "authenticated", "select * from " + table);
    for (const query of [`insert into ${table} (user_id) values ('${A}')`, `update ${table} set user_id = user_id`, `delete from ${table}`])
      await assert.rejects(as(db, "authenticated", query), /permission denied/);
  }
});

test("Totals follow every save, edit, deletion and restore, separately for each account", async () => {
  const db = await open(cld3a), cloud = createSupabaseProvider(clientFor(db, A), A), other = createSupabaseProvider(clientFor(db, B), B);
  const data = { entries: [film("a"), film("b", { review: "Línea 🎬" })], lists: [{ id: "l", name: "Best", items: [] }], tomb: {} };
  const save = async (next) => { assert.equal((await cloud.push(next, await cloud.pull())).conflict, false); assert.deepEqual(await usage(db), await actual(db)); };
  await save(data);
  assert.deepEqual({ ...(await usage(db)), bytes: 0 }, { entries: 2, lists: 1, bytes: 0 });
  await other.push({ ...empty(), entries: [film("a")] }, await other.pull());
  await save({ ...data, entries: [film("a", { review: "longer than before" }), data.entries[1]] });
  await save({ entries: [data.entries[1]], lists: [], tomb: { a: 1800000000000, l: 1800000000000 } });
  assert.equal((await usage(db)).entries, 1);
  await save({ entries: [film("a", { u: 1900000000000 }), data.entries[1]], lists: [], tomb: { l: 1800000000000 } });
  assert.equal((await usage(db)).entries, 2);
  assert.deepEqual(await usage(db, B), await actual(db, B));
  await db.exec(`delete from stubs_records where user_id = '${A}' and record_id = 'b'`);
  assert.deepEqual(await usage(db), await actual(db), "a row the owner removes in the dashboard is counted too");
  // A refused save changes neither the rows nor the totals.
  const before = await usage(db);
  await assert.rejects(as(db, "authenticated", `insert into stubs_records (user_id, record_id, record_data) values ('${A}', 'z', '{"id":"z"}'), ('${B}', 'z', '{"id":"z"}')`), /row-level security/);
  assert.deepEqual(await usage(db), before);
});

test("A full account refuses more entries, and still takes edits and deletions", async () => {
  const db = await open(cld3a), cloud = createSupabaseProvider(clientFor(db, A), A);
  await db.exec(`insert into stubs_records (user_id, record_id, record_data) select '${A}', 'e' || g, jsonb_build_object('id', 'e' || g, 'title', 'T', 'kind', 'film') from generate_series(1, ${LIMITS.entries}) g`);
  const pulled = await cloud.pull(), data = structuredClone(pulled.data);
  data.entries.push(film("extra"));
  await assert.rejects(cloud.push(data, pulled), /can hold 20,000 entries\. Your changes are safe/);
  assert.equal((await usage(db)).entries, LIMITS.entries);
  // The new entry comes first in the library, and the deletion still makes room.
  const swapped = { entries: [film("extra"), ...pulled.data.entries.filter((e) => e.id !== "e1").map((e) => (e.id === "e2" ? { ...e, review: "edited" } : e))], lists: [], tomb: { e1: 1800000000000 } };
  assert.equal((await cloud.push(swapped, await cloud.pull())).conflict, false);
  assert.deepEqual(await usage(db), await actual(db));
  assert.equal((await usage(db)).entries, LIMITS.entries);
  const started = Date.now();
  await db.exec(`delete from auth.users where id = '${A}'`);
  assert.ok(Date.now() - started < 5000, "deleting a full account stays quick");
  assert.deepEqual(await actual(db), { entries: 0, lists: 0, bytes: 0 });
});

test("Lists and total size are limited however rows are saved", async () => {
  const db = await open(cld3a), cloud = createSupabaseProvider(clientFor(db, A), A);
  await assert.rejects(as(db, "authenticated", `insert into stubs_lists (user_id, list_id, list_data) select '${A}', 'l' || g, '{}' from generate_series(1, ${LIMITS.lists + 1}) g`), /stubs_limit_lists/);
  // 60 rows of 900 KB is more than 50 MB. The rows compress, so this stays quick.
  await assert.rejects(as(db, "authenticated", `insert into stubs_records (user_id, record_id, record_data) select '${A}', 'r' || g, jsonb_build_object('id', 'r' || g, 'x', repeat('x', 900000)) from generate_series(1, 60) g`), /stubs_limit_size/);
  await as(db, "authenticated", `insert into stubs_records (user_id, record_id, record_data) select '${A}', 'r' || g, jsonb_build_object('id', 'r' || g, 'title', 'T', 'x', repeat('x', 900000)) from generate_series(1, 58) g`);
  const pulled = await cloud.pull();
  await assert.rejects(cloud.push({ ...pulled.data, entries: [...pulled.data.entries, film("big", { review: "x".repeat(900000) })] }, pulled), /can hold 50 MB/);
  const smaller = pulled.data.entries.map((e, i) => (i ? e : { ...e, x: "" }));
  assert.equal((await cloud.push({ ...pulled.data, entries: smaller }, pulled)).conflict, false, "making an entry smaller always works");
  assert.deepEqual(await usage(db), await actual(db));
});

test("Installing over existing data counts it and changes no row, even above the limit", async () => {
  const db = await open(cld2a), cloud = createSupabaseProvider(clientFor(db, A), A);
  await cloud.push({ entries: [film("a"), film("b")], lists: [{ id: "l", name: "L", items: [] }], tomb: {} }, await cloud.pull());
  await cloud.push({ entries: [film("a")], lists: [{ id: "l", name: "L", items: [] }], tomb: { b: 1800000000000 } }, await cloud.pull());
  await db.exec(`insert into stubs_lists (user_id, list_id, list_data) select '${B}', 'l' || g, jsonb_build_object('id', 'l' || g, 'name', 'L') from generate_series(1, ${LIMITS.lists + 5}) g`);
  const content = "select user_id, record_id as id, record_data as data, rev, deleted_u, updated_at from stubs_records union all select user_id, list_id, list_data, rev, deleted_u, updated_at from stubs_lists order by 1, 2";
  const before = await rows(db, content);
  await db.exec(await sql("migrations/202612280003_cld3a.sql"));
  assert.deepEqual(await rows(db, content), before);
  for (const user of [A, B]) assert.deepEqual(await usage(db, user), await actual(db, user));
  const theirs = createSupabaseProvider(clientFor(db, B), B), pulled = await theirs.pull(), [first, second, ...rest] = pulled.data.lists;
  assert.equal((await theirs.push({ ...pulled.data, lists: [{ ...first, name: "Edited and longer" }, ...rest], tomb: { [second.id]: 1800000000000 } }, pulled)).conflict, false);
});

test("The shipped isolation script passes and leaves nothing behind", async () => {
  const db = await open(cld3a);
  await db.exec("delete from auth.users");
  await db.exec(await sql("tests/cld3a_isolation.sql"));
  assert.equal((await rows(db, "select (select count(*) from auth.users)::int + (select count(*) from stubs_invites)::int as n"))[0].n, 0);
});

test("The copy preview warns before a copy that can't fit", () => {
  const many = (n, from = 0) => Array.from({ length: n }, (_, i) => ({ id: "e" + (i + from) }));
  assert.equal(overLimit({ entries: many(5), lists: [] }, { entries: many(LIMITS.entries), lists: [] }), "", "replacing entries adds none");
  assert.match(overLimit({ entries: many(1, LIMITS.entries), lists: [] }, { entries: many(LIMITS.entries), lists: [] }), /20,001 entries/);
  assert.match(overLimit({ entries: [], lists: many(LIMITS.lists + 1) }, empty()), /2,001 lists/);
});
