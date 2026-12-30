// Deleting an account: the shipped SQL on a real PostgreSQL engine (PGlite), and
// the app's service with the real pinned SDK and a simulated server.
import test from "node:test";
import assert from "node:assert/strict";
import { authServer } from "./support/auth-server.js";
import { A, B, cld3a, cld3b, clientFor, open, sql } from "./support/database.js";
import { createSupabaseProvider } from "../js/services/supabase-provider.js";

/* ---------- database ---------- */
const now = () => Math.floor(Date.now() / 1000);
const call = (db, user, amr, role = "authenticated") => db.transaction(async (tx) => {
  const claims = JSON.stringify({ sub: user, role, ...(amr === undefined ? {} : { amr }) });
  await tx.exec(`set local role ${role}; select set_config('request.jwt.claim.sub', '${user}', true), set_config('request.jwt.claims', '${claims}', true)`);
  await tx.query("select public.stubs_delete_account()");
});
const count = async (db, table, user) => (await db.query(`select count(*)::int as n from public.${table} where user_id = '${user}'`)).rows[0].n;

test("A recent password deletes the caller's account and nobody else's", async () => {
  const db = await open(cld3b), film = { id: "a", title: "Heat", kind: "film", u: 1 };
  await db.exec(`update auth.users set email = case when id = '${A}' then 'Anna@example.com' else 'ben@example.com' end;
    insert into public.stubs_invites (email) values ('anna@example.com'), ('ben@example.com')`);
  for (const id of [A, B]) {
    const cloud = createSupabaseProvider(clientFor(db, id), id);
    await cloud.push({ entries: [film], lists: [{ id: "l", name: "L", items: [] }], tomb: {} }, await cloud.pull());
    await cloud.saveSettings({ version: 1 }, 0);
  }
  await call(db, A, [{ method: "password", timestamp: now() - 5 }]);
  for (const table of ["stubs_records", "stubs_lists", "stubs_preferences", "stubs_sync_state"])
    assert.deepEqual([await count(db, table, A), await count(db, table, B)], [0, 1], table);
  assert.deepEqual((await db.query("select id from auth.users")).rows, [{ id: B }]);
  assert.deepEqual((await db.query("select email from stubs_invites")).rows, [{ email: "ben@example.com" }]);
  // A device that hasn't noticed yet can't bring anything back.
  const late = createSupabaseProvider(clientFor(db, A), A);
  await assert.rejects(late.push({ entries: [film], lists: [], tomb: {} }, { data: { entries: [], lists: [], tomb: {} }, version: null }));
  assert.equal(await count(db, "stubs_records", A), 0);
});

test("Without a recent password nothing is deleted", async () => {
  const db = await open(cld3b);
  for (const amr of [undefined, [], ["password"], [{ method: "password", timestamp: now() - 301 }], [{ method: "recovery", timestamp: now() }], [{ method: "password" }]])
    await assert.rejects(call(db, A, amr), /stubs_recent_signin/, JSON.stringify(amr));
  await assert.rejects(call(db, A, [{ method: "password", timestamp: now() }], "anon"), /permission denied/);
  await assert.rejects(call(db, "", [{ method: "password", timestamp: now() }]), /Sign in required/);
  assert.equal((await db.query("select count(*)::int as n from auth.users")).rows[0].n, 2);
});

test("The shipped deletion script passes and leaves nothing behind", async () => {
  const db = await open(cld3b);
  await db.exec("delete from auth.users");
  await db.exec(await sql("tests/cld3b_deletion.sql"));
  assert.equal((await db.query("select (select count(*) from auth.users)::int + (select count(*) from stubs_invites)::int as n")).rows[0].n, 0);
});

test("The migration stops if the project doesn't allow deleting accounts", async () => {
  const db = await open(cld3a);
  await db.exec("create role limited; grant all on schema public to limited; grant usage on schema auth to limited; set role limited");
  await assert.rejects(db.exec(await sql("migrations/202612280004_cld3b.sql")), /may not delete accounts on this project/);
  await db.exec("rollback; reset role");
  assert.equal((await db.query("select count(*)::int as n from pg_proc where proname = 'stubs_delete_account'")).rows[0].n, 0);
});

/* ---------- app ---------- */
const KEY = "stubs:cloud:auth:proj", COPY = `stubs:@proj.${A}:`, map = new Map(), notes = new Map(), deleted = [];
const store = (m) => ({ get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k) });
globalThis.localStorage = store(map);
globalThis.sessionStorage = store(notes);
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.indexedDB = { deleteDatabase: (name) => void deleted.push(name) };
globalThis.document = { addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], visibilityState: "visible", documentElement: { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} } } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.history = { replaceState() {} };
let reloads = 0, server, lose = "";
globalThis.location = { protocol: "https:", hostname: "t.example", origin: "https://t.example", pathname: "/stubs/", search: "", hash: "", href: "https://t.example/stubs/", reload: () => reloads++ };
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input.url || input)), headers = new Headers(init.headers || input.headers);
  const before = lose && url.pathname.endsWith("stubs_delete_account") && lose === "request";
  if (before) throw new TypeError("Failed to fetch");
  const r = server.answer(init.method || "GET", url, init.body ? JSON.parse(init.body) : null, headers.get("authorization")?.replace("Bearer ", ""));
  if (lose === "reply" && url.pathname.endsWith("stubs_delete_account")) throw new TypeError("Failed to fetch");
  return new Response(r.body === null ? null : JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json", "x-supabase-api-version": "2024-01-01" } });
};
const realError = console.error; console.error = () => {}; // SDK logs simulated outages
test.after(() => { console.error = realError; setImmediate(() => process.exit()); });
const wait = async (until) => { for (let i = 0; i < 150 && !until(); i++) await new Promise((r) => setTimeout(r, 20)); };
let copy = 0;
async function load(arrive) {
  const cloud = await import("../js/services/cloud-account.js?l" + ++copy);
  const found = cloud.initCloudAccount(() => {}, arrive);
  await wait(() => cloud.cloudState().ready && !cloud.cloudState().busy);
  return Object.assign({ found }, cloud);
}
test.beforeEach(() => {
  map.clear(); notes.clear(); deleted.length = 0; reloads = 0; lose = ""; server = authServer();
  server.add(A, "anna@example.com", "old password"); server.add(B, "ben@example.com", "ben password");
  map.set("stubs:cloud:connection", JSON.stringify({ url: "https://proj.supabase.co", key: "sb_publishable_test" }));
  map.set("stubs:v2", "device diary"); map.set(COPY + "v2", '{"entries":[]}'); map.set(COPY + "conflicts", "[1]"); map.set(COPY + "draft-1", "x");
  map.set(`stubs:@proj.${B}:v2`, "another account");
});
const signIn = (id) => map.set(KEY, JSON.stringify(server.begin(server.users.get(id))));
const keys = () => [...map.keys()].filter((k) => k.startsWith("stubs:") && !k.startsWith("stubs:cloud:")).sort();

test("Deleting needs the right password, then removes only that account's copy", async () => {
  signIn(A);
  const cloud = await load();
  await wait(() => cloud.cloudState().live);
  const before = keys();
  assert.equal(await cloud.deleteCloudAccount("wrong"), false);
  assert.match(cloud.cloudState().status, /password is incorrect\. Nothing was deleted/);
  assert.deepEqual([keys(), reloads, server.users.has(A), cloud.cloudState().signedIn], [before, 0, true, true]);
  assert.equal(await cloud.deleteCloudAccount("old password"), true);
  assert.deepEqual([server.users.has(A), server.users.has(B), reloads, map.has(KEY)], [false, true, 1, false]);
  // The page reloads, then clears the closed copy, unsynced or not.
  const after = await load();
  await wait(() => !map.has("stubs:cloud:remove"));
  assert.match(after.cloudState().status, /have been deleted/);
  assert.deepEqual(keys(), [`stubs:@proj.${B}:v2`, "stubs:v2"]);
  assert.deepEqual(deleted.sort(), ["stubs-history", "stubs-library-copy", "stubs-library", "stubs-sync-baseline"].map((n) => `${n}@proj.${A}`));
});

test("A lost connection never looks like success, and a lost reply is noticed", async () => {
  signIn(A);
  const cloud = await load(), before = keys();
  await wait(() => cloud.cloudState().live);
  lose = "request";
  assert.equal(await cloud.deleteCloudAccount("old password"), false);
  assert.match(cloud.cloudState().status, /Unable to reach.*Nothing on this device was removed/);
  assert.deepEqual([keys(), reloads, server.users.has(A), cloud.cloudState().signedIn], [before, 0, true, true]);
  lose = "reply";
  assert.equal(await cloud.deleteCloudAccount("old password"), true);
  assert.deepEqual([server.users.has(A), reloads], [false, 1]);
});

test("Without the CLD-3B SQL, deleting says so and changes nothing", async () => {
  signIn(A);
  const { answer } = server, before = keys();
  server.answer = (method, url, ...rest) => url.pathname.endsWith("stubs_delete_account") ? { status: 404, body: { code: "PGRST202", message: "no function" } } : answer(method, url, ...rest);
  const cloud = await load();
  await wait(() => cloud.cloudState().live);
  assert.equal(await cloud.deleteCloudAccount("old password"), false);
  assert.match(cloud.cloudState().status, /Run the CLD-3B SQL file/);
  assert.deepEqual([keys(), reloads], [before, 0]);
});

test("Only signing in counts as arriving, not reopening the page or a failed try", async () => {
  let arrivals = 0;
  const cloud = await load(() => arrivals++);
  assert.deepEqual(cloud.found, { notice: "", link: false });
  await cloud.authenticateCloud("signin", "anna@example.com", "wrong");
  await cloud.authenticateCloud("signup", "new@example.com", "long enough"); // must confirm first
  assert.equal(arrivals, 0);
  await cloud.authenticateCloud("signin", "anna@example.com", "old password");
  assert.equal(arrivals, 1);
  await cloud.checkCloud();
  const again = await load(() => arrivals++);
  await wait(() => again.cloudState().live);
  assert.equal(arrivals, 1);
  assert.equal(reloads, 0, "the service opens nothing by itself");
});
