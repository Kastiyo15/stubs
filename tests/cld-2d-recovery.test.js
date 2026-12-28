// Password recovery, account export and invitations: the real pinned SDK, simulated server.
import test from "node:test";
import assert from "node:assert/strict";
import { authServer } from "./support/auth-server.js";
import { A, B, cld3a, clientFor, open } from "./support/database.js";

const KEY = "stubs:cloud:auth:proj", map = new Map(), notes = new Map();
const store = (m) => ({ get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k) });
globalThis.localStorage = store(map);
globalThis.sessionStorage = store(notes);
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], visibilityState: "visible", documentElement: { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} } } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const addresses = [];
globalThis.history = { replaceState: (a, b, url) => { addresses.push(String(url)); if (String(url).includes("#")) location.hash = String(url).slice(String(url).indexOf("#")); } };
globalThis.location = { protocol: "https:", hostname: "t.example", origin: "https://t.example", pathname: "/stubs/", search: "", hash: "", href: "https://t.example/stubs/", reload() {} };
let server;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input.url || input)), headers = new Headers(init.headers);
  const r = server.answer(init.method || "GET", url, init.body ? JSON.parse(init.body) : null, headers.get("authorization")?.replace("Bearer ", ""));
  return new Response(r.body === null ? null : JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json", "x-supabase-api-version": "2024-01-01" } });
};
const realError = console.error; console.error = () => {}; // SDK logs simulated outages
test.after(() => { console.error = realError; setImmediate(() => process.exit()); });
const wait = async (until) => { for (let i = 0; i < 150 && !until(); i++) await new Promise((r) => setTimeout(r, 20)); };
let copy = 0;
async function load(hash = "") {
  location.hash = hash;
  const cloud = await import("../js/services/cloud-account.js?r" + ++copy);
  cloud.initCloudAccount(() => {});
  await wait(() => cloud.cloudState().ready && !cloud.cloudState().busy);
  return cloud;
}
test.beforeEach(() => {
  map.clear(); notes.clear(); addresses.length = 0; server = authServer();
  server.add(A, "anna@example.com", "old password"); server.add(B, "ben@example.com", "ben password");
  map.set("stubs:cloud:connection", JSON.stringify({ url: "https://proj.supabase.co", key: "sb_publishable_test" }));
});
const signIn = (id) => map.set(KEY, JSON.stringify(server.begin(server.users.get(id))));

test("Asking for a reset works for any address, in a form any browser can open", async () => {
  const cloud = await load();
  for (const email of ["anna@example.com", "nobody@example.com"]) {
    await cloud.requestPasswordReset(email);
    assert.equal(cloud.cloudState().status, `If ${email} has an account, a reset link is on its way. You can open it in any browser, but only once.`);
  }
  const { body, redirect } = server.log.find((l) => l.path === "POST /recover");
  assert.equal(redirect, "https://t.example/stubs/");
  assert.ok(!body.code_challenge); // a challenge would tie the link to this browser
  assert.equal(map.size, 1);
});

test("A reset link changes the password without signing anyone in", async () => {
  map.set("stubs:v2", "diary"); map.set(`stubs:@proj.${A}:v2`, "account copy");
  const anna = server.users.get(A);
  server.begin(anna);
  const cloud = await load(server.link(anna));
  await wait(() => cloud.cloudState().recovery?.email);
  assert.equal(addresses[0], "/stubs/#/settings"); // tokens leave the address at once
  assert.deepEqual(cloud.cloudState().recovery, { email: "anna@example.com" });
  assert.equal(cloud.cloudState().signedIn, false);
  await cloud.resetCloudPassword("old password");
  assert.match(cloud.cloudState().status, /already the password/);
  assert.ok(cloud.cloudState().recovery);
  await cloud.resetCloudPassword("new password");
  assert.equal(anna.password, "new password");
  assert.deepEqual([cloud.cloudState().recovery, cloud.cloudState().signedIn, cloud.cloudState().lastEmail], [null, false, "anna@example.com"]);
  assert.equal(server.sessions.size, 0); // the link and every other device
  assert.deepEqual([...map.keys()], ["stubs:cloud:connection", "stubs:v2", `stubs:@proj.${A}:v2`]);
  assert.ok(![...map.values(), ...notes.values()].join().includes("access_token"));
  await cloud.authenticateCloud("signin", "anna@example.com", "new password");
  assert.equal(cloud.cloudState().live, true);
});

test("Someone else's reset link never replaces the signed-in account", async () => {
  signIn(B);
  const cloud = await load(server.link(server.users.get(A)));
  await wait(() => cloud.cloudState().recovery?.email);
  await cloud.resetCloudPassword("new password");
  assert.equal(cloud.cloudState().email, "ben@example.com");
  assert.match(cloud.cloudState().status, /changed for anna@example.com.*still signed in as ben/);
  assert.equal(JSON.parse(map.get(KEY)).user.id, B);
});

test("Expired, used and unreachable links explain themselves", async () => {
  let cloud = await load("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid");
  assert.match(cloud.cloudState().status, /expired or was already used/);
  assert.equal(cloud.cloudState().recovery, null);
  const used = server.link(server.users.get(A));
  server.sessions.clear();
  cloud = await load(used);
  await wait(() => !cloud.cloudState().recovery);
  assert.match(cloud.cloudState().status, /expired or was already used/);
  const link = server.link(server.users.get(A));
  server.offline(true);
  cloud = await load(link);
  await wait(() => cloud.cloudState().status);
  assert.match(cloud.cloudState().status, /connection/);
  server.offline(false);
  await cloud.verifyRecovery();
  assert.equal(cloud.cloudState().recovery.email, "anna@example.com");
  cloud.cancelRecovery();
  assert.equal(server.users.get(A).password, "old password");
});

test("Ordinary addresses are left alone and other links never sign in", async () => {
  const { readAuthFragment } = await import("../js/services/cloud-password.js");
  for (const hash of ["", "#", "#/diary", "#/lists/custom/access_token=1&refresh_token=2&type=recovery"]) assert.equal(readAuthFragment(hash), null, hash);
  const cloud = await load(server.link(server.users.get(A)).replace("type=recovery", "type=magiclink"));
  assert.deepEqual([cloud.cloudState().recovery, cloud.cloudState().signedIn], [null, false]);
  assert.equal(location.hash, "#/settings");
});

test("Changing a password needs the current one and keeps this browser signed in", async () => {
  signIn(A); server.begin(server.users.get(A));
  const cloud = await load();
  await wait(() => cloud.cloudState().live);
  assert.equal(await cloud.changeCloudPassword("wrong", "new password"), false);
  assert.equal(cloud.cloudState().status, "Your current password is incorrect.");
  assert.equal(await cloud.changeCloudPassword("old password", "old password"), false);
  assert.match(cloud.cloudState().status, /already the password/);
  assert.equal(await cloud.changeCloudPassword("old password", "new password"), true);
  assert.equal(server.users.get(A).password, "new password");
  assert.equal(cloud.cloudState().live, true);
  assert.equal(server.sessions.size, 1);
  assert.ok(server.sessions.has(JSON.parse(map.get(KEY)).refresh_token));
});

test("An unconfirmed address can have its email sent again", async () => {
  server.add("u", "new@example.com", "password1", { confirmed: false });
  const cloud = await load();
  await cloud.authenticateCloud("signup", "new@example.com", "password1");
  assert.equal(cloud.cloudState().unconfirmed, "new@example.com");
  await cloud.authenticateCloud("signin", "new@example.com", "password1");
  assert.match(cloud.cloudState().status, /Confirm your email/);
  await cloud.resendConfirmation();
  assert.deepEqual([server.log.at(-1).path, server.log.at(-1).body.type, server.log.at(-1).body.email], ["POST /resend", "signup", "new@example.com"]);
  await cloud.authenticateCloud("signin", "anna@example.com", "old password");
  assert.equal(cloud.cloudState().unconfirmed, "");
});

test("A full export holds the whole account and restores into an empty library", async () => {
  const { createSupabaseProvider } = await import("../js/services/supabase-provider.js");
  const { preferenceProfile, applyPreferenceProfile } = await import("../js/core/preference-store.js");
  const { norm } = await import("../js/core/library.js");
  const { backupFile } = await import("../js/features/import-export.js");
  const { isImportDuplicate } = await import("../js/core/import-identity.js");
  const db = await open(cld3a), film = (i) => ({ id: "e" + i, title: "Film " + (i % 900), kind: "film", year: 2000, wl: false, watched: "2024-01-01", rating: 4, review: "Review " + i, tags: ["t"], unknownField: i, u: i + 1 });
  const p = createSupabaseProvider(clientFor(db, A), A);
  const data = { entries: Array.from({ length: 1100 }, (_, i) => film(i)), lists: [{ id: "l", name: "Best", items: [{ title: "Film 1", kind: "film", year: 2000 }], u: 1 }], tomb: { gone: 5 } };
  await p.push(data, await p.pull());
  await p.saveSettings({ version: 1, library: { state: "ready" }, profile: { version: 1, settings: { region: "US" }, values: { sort: "rating", nope: ["n"] } } }, 0);
  const other = createSupabaseProvider(clientFor(db, B), B);
  await other.push({ entries: [film(9999)], lists: [], tomb: {} }, await other.pull());
  // Another device edits while the export is being read.
  let edited = false;
  const reading = createSupabaseProvider(clientFor(db, A, { after: async (name) => {
    if (edited || name !== "select stubs_records") return;
    edited = true;
    const q = await p.pull();
    await p.push({ ...q.data, entries: q.data.entries.map((e) => (e.id === "e5" ? { ...e, review: "Edited during export", u: 9e12 } : e)) }, q);
  } }), A);
  const file = JSON.parse(JSON.stringify(backupFile({ type: "account", ...(await reading.everything()) })));
  assert.equal(edited, true);
  assert.equal(file.entries.length, 1100);
  assert.equal(new Set(file.entries.map((e) => e.id)).size, 1100);
  assert.equal(file.entries.find((e) => e.id === "e5").review, "Edited during export");
  assert.deepEqual([file.app, file.lists.length, file.tomb, file.preferences.values.sort, file.entries.find((e) => e.id === "e7").unknownField], ["stubs", 1, { gone: 5 }, "rating", 7]);
  // Restoring uses the ordinary import: same titles and dates stay separate viewings by ID.
  const ids = new Set(), seen = new Set();
  const added = file.entries.map(norm).filter((e) => !isImportDuplicate(e, ids, seen, (x) => x.title, true) && ids.add(e.id));
  assert.equal(added.length, 1100);
  assert.deepEqual(added.find((e) => e.id === "e8"), norm(film(8)));
  const target = store(new Map([["stubs:sort", "title"], ["stubs:token", "keep"]]));
  applyPreferenceProfile({ values: { ...file.preferences.values, token: "bad", cfg: "bad" } }, "stubs:", target, true);
  assert.deepEqual(Object.fromEntries(["sort", "nope", "token", "cfg"].map((k) => [k, target.getItem("stubs:" + k)])), { sort: "rating", nope: '["n"]', token: "keep", cfg: null });
  target.setItem("stubs:cfg", JSON.stringify({ tmdb: "SECRET" }));
  assert.ok(!JSON.stringify(preferenceProfile({ region: "GB", tmdb: "SECRET", token: "SECRET" }, target)).includes("SECRET"));
});

test("An uninvited address is refused in plain words, and an invited one can join", async () => {
  server.inviteOnly(["friend@example.com"]);
  const cloud = await load();
  await cloud.authenticateCloud("signup", "stranger@example.com", "long enough");
  assert.match(cloud.cloudState().status, /isn’t on the invitation list/);
  assert.equal(cloud.cloudState().unconfirmed, "", "there is no confirmation to resend");
  await cloud.authenticateCloud("signup", "friend@example.com", "long enough");
  assert.match(cloud.cloudState().status, /Check your email for a confirmation link/);
  await cloud.authenticateCloud("signin", "anna@example.com", "old password");
  assert.equal(cloud.cloudState().live, true, "existing accounts are not affected");
});

test("Check database shows usage, or says that CLD-3A is missing", async () => {
  signIn(A);
  let usage = { status: 200, body: [{ entries: 1234, lists: 5, bytes: 3 * 1048576 }] };
  const { answer } = server;
  server.answer = (method, url, ...rest) => (url.pathname.endsWith("/stubs_sync_state") && url.searchParams.get("select").includes("bytes") ? usage : answer(method, url, ...rest));
  const cloud = await load();
  await wait(() => cloud.cloudState().live);
  await cloud.checkCloud();
  assert.match(cloud.cloudState().status, /Using 1,234 of 20,000 entries, 5 of 2,000 lists and 3\.0 of 50 MB/);
  usage = { status: 200, body: [] };
  await cloud.checkCloud();
  assert.match(cloud.cloudState().status, /Using 0 of 20,000/);
  usage = { status: 400, body: { code: "42703", message: "column does not exist" } };
  await cloud.checkCloud();
  assert.match(cloud.cloudState().status, /Run the CLD-3A SQL file/);
  usage = { status: 500, body: { code: "XX000", message: "broken" } };
  await cloud.checkCloud();
  assert.match(cloud.cloudState().status, /Could not verify/);
});
