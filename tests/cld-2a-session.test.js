// The real pinned Supabase SDK with a simulated server and network.
import test from "node:test";
import assert from "node:assert/strict";
const A = "a1a1a1a1-a1a1-4a1a-81a1-a1a1a1a1a1a1", B = "b2b2b2b2-b2b2-4b2b-82b2-b2b2b2b2b2b2";
const KEY = "stubs:cloud:auth:proj";
const map = new Map(), notes = new Map();
const store = (m) => ({ get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k) });
globalThis.localStorage = store(map);
globalThis.sessionStorage = store(notes);
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { addEventListener() {}, getElementById: () => null, visibilityState: "visible", documentElement: { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} } } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.history = { replaceState() {} };
let reloads = 0;
globalThis.location = { protocol: "https:", hostname: "t.example", origin: "https://t.example", pathname: "/", href: "https://t.example/", reload: () => reloads++ };
const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const session = (id, seconds) => {
  const exp = Math.floor(Date.now() / 1000) + seconds;
  return { access_token: [part({ alg: "HS256", typ: "JWT" }), part({ sub: id, exp }), "c2ln"].join("."), refresh_token: "r", expires_in: seconds, expires_at: exp, token_type: "bearer", user: { id, email: id[0] + "@example.com" } };
};
let respond;
const offline = () => { throw new TypeError("Failed to fetch"); };
globalThis.fetch = async (url) => respond(String(url.url || url));
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const realError = console.error; console.error = () => {}; // SDK logs simulated outages
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
let copy = 0;
// A fresh service instance, as after a page load.
async function load() {
  const cloud = await import("../js/services/cloud-account.js?" + ++copy);
  cloud.initCloudAccount(() => {});
  for (let i = 0; i < 100 && (cloud.cloudState().busy || !cloud.cloudState().ready); i++) await tick();
  return cloud;
}
const reset = () => { map.clear(); notes.clear(); reloads = 0; map.set("stubs:cloud:connection", JSON.stringify({ url: "https://proj.supabase.co", key: "sb_publishable_test" })); };
test.after(() => { console.error = realError; setImmediate(() => process.exit()); });

test("Offline with an expired token: still signed in, straight away", async () => {
  reset(); respond = offline;
  map.set(KEY, JSON.stringify(session(A, -60)));
  const started = Date.now(), cloud = await load(), s = cloud.cloudState();
  assert.ok(Date.now() - started < 3000);
  assert.deepEqual([s.signedIn, s.live, s.email], [true, false, "a@example.com"]);
});
test("Offline sign-out works, removes the saved session and keeps the diary", async () => {
  reset(); respond = offline;
  map.set(KEY, JSON.stringify(session(A, -60))); map.set("stubs:v2", "diary");
  const cloud = await load();
  await cloud.signOutCloud();
  assert.equal(map.has(KEY), false);
  assert.equal(map.get("stubs:v2"), "diary");
  assert.equal(cloud.cloudState().signedIn, false);
  assert.equal(reloads, 1);
});
test("A session ended by the server asks for sign-in again", async () => {
  reset(); respond = () => json({ code: "refresh_token_not_found", message: "gone" }, 400);
  map.set(KEY, JSON.stringify(session(A, -60)));
  const cloud = await load();
  for (let i = 0; i < 60 && cloud.cloudState().signedIn; i++) await tick(50);
  assert.equal(cloud.cloudState().signedIn, false);
  assert.match(cloud.cloudState().status, /Sign in again/);
});
test("Signing in keeps the device library open until the account library is chosen", async () => {
  reset(); respond = () => json(session(B, 3600));
  const cloud = await load();
  await cloud.authenticateCloud("signin", "b@example.com", "password1");
  assert.deepEqual([cloud.cloudState().signedIn, cloud.cloudState().live, reloads, map.has("stubs:library")], [true, true, 0, false]);
  await cloud.openAccountLibrary();
  assert.deepEqual(JSON.parse(map.get("stubs:library")), { project: "proj", id: B, email: "b@example.com" });
  assert.equal(reloads, 1);
});
