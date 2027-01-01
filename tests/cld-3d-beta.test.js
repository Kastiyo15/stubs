// CLD-3D: the live database check, content security policy, full storage, reports and lookups.
import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { cld3b, cld3c, soc1a, soc1b, soc1c, soc2a, soc2b, soc2c, soc2d, soc2e, soc3a, pro1, pro2, badge2, stat4, xp3, open, sql } from "./support/database.js";
import { cleanError } from "../js/core/clean-error.js";
import { clearCachedDetails, setImportant } from "../js/core/cached-details.js";
import { countryName, languageCode, languageName, locationSummary } from "../js/core/title-location.js";
import { CLOUD_CONFIG_KEY, validateCloudConfig } from "../js/services/cloud-config.js";

const file = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const check = await sql("tests/cld3d_beta_check.sql");
const run = async (db) => (await db.exec(check)).at(-1).rows;
const failed = (rows) => rows.filter((r) => r.result !== "PASS").map((r) => r.result + " " + r.checked);

/* ---------- live database check ---------- */
test("The beta check passes and leaves real data exactly as it was", async () => {
 for (const installed of [cld3b, cld3c, soc1a, soc1b, soc1c, soc2a, soc2b, soc2c, soc2d, soc2e, soc3a, pro1, pro2, badge2, stat4, xp3]) {
  const db = await open(installed);
  await db.exec(`delete from auth.users;
    insert into auth.users values ('c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3', 'real@example.com');
    insert into stubs_invites (email) values ('real@example.com');
    insert into stubs_records (user_id, record_id, record_data) values ('c3c3c3c3-c3c3-4c3c-83c3-c3c3c3c3c3c3', 'mine', '{"id":"mine"}')`);
  const all = async () => JSON.stringify(await Promise.all(["auth.users", "stubs_invites", "stubs_records", "stubs_sync_state"].map(async (t) => (await db.query("select * from " + t)).rows)));
  const before = await all(), rows = await run(db);
  assert.equal(rows.length, installed === soc2e || installed === soc3a || installed === pro1 || installed === pro2 || installed === badge2 || installed === stat4 || installed === xp3 ? 19 : installed === soc2d ? 18 : installed === soc2c ? 17 : installed === soc2b ? 16 : installed === soc2a ? 15 : installed === soc1c ? 14 : installed === soc1b ? 13 : installed === soc1a ? 12 : 11);
  assert.deepEqual(failed(rows), []);
  assert.equal(await all(), before);
  await db.close();
 }
});
test("The beta check notices real mistakes", async () => {
  for (const [mistake, expected] of [
    ["alter table stubs_lists disable row level security", /row security.*sees none/s],
    ["create policy open_read on stubs_records for select to authenticated using (true)", /own rows.*sees none/s],
    ["create policy open_edit on stubs_preferences for update to authenticated using (true) with check (true); create policy open_seen on stubs_preferences for select to authenticated using (true)", /own rows.*change, delete or add/s],
    ["grant select on stubs_records to anon; create policy anon_read on stubs_records for select to anon using (true)", /signed in can't read/],
    ["grant select on stubs_invites to authenticated", /invitations, lookup records and friendships stay hidden/],
    ["grant execute on function stubs_check_invite(jsonb) to anon", /Only saving, film lookups/],
    ["grant update on stubs_sync_state to authenticated", /limits can't be reset/],
    ["grant select on stubs_film_usage to authenticated", /lookup records and friendships stay hidden/],
    ["grant insert on stubs_film_answers to authenticated; create policy plant on stubs_film_answers for insert to authenticated with check (true)", /lookup records and friendships stay hidden/],
    ["grant execute on function stubs_film_store(text, jsonb, integer) to authenticated", /Only saving, film lookups/],
    ["grant execute on function stubs_film_ask(text) to anon", /Only saving, film lookups/],
    ["grant execute on function stubs_shared_view(uuid, integer) to authenticated", /Only saving, film lookups/],
    ["grant execute on function stubs_preview_profile(boolean) to anon", /Only saving, film lookups/],
    ["grant execute on function stubs_viewer_level(uuid, uuid) to authenticated", /Only saving, film lookups/],
    ["grant select on stubs_friends to authenticated", /friendships stay hidden/],
    ["create or replace function stubs_viewer_level(viewer uuid, owner uuid) returns integer language sql stable set search_path = '' as 'select 2'", /FAIL a stranger saw it, a request was enough, a blocked person/],
    ["grant execute on function stubs_shared_viewings(uuid, integer, text, bigint, date, text, integer, text[]) to authenticated", /Only saving, film lookups/],
    ["grant execute on function stubs_friend_feed(jsonb, jsonb) to anon", /Only saving, film lookups/],
    ["create or replace function stubs_shared_title(d jsonb) returns jsonb language sql immutable set search_path = '' as 'select d'", /FAIL a private note was shared.*FAIL something private was shared/s],
    ["grant select on stubs_challenges to authenticated", /friendships stay hidden/],
    ["grant execute on function stubs_counted_titles(uuid, text, text, date, date) to authenticated", /Only saving, film lookups/],
    ["create or replace function stubs_challenge_role(which uuid, person uuid) returns text language sql stable set search_path = '' as $$ select case when owner = person then 'owner' else 'member' end from public.stubs_challenges where id = which $$", /FAIL an uninvited friend saw it, an invitation was enough.*a blocked person kept it/],
    ["grant select on stubs_review_comments to authenticated", /friendships stay hidden/],
    ["grant execute on function stubs_review_fresh(uuid) to authenticated", /Only saving, film lookups/],
    ["create or replace function stubs_review_owner(uid uuid, person uuid, review text) returns uuid language sql stable set search_path = '' as $$ select user_id from public.stubs_profiles where public_id = person or (person is null and user_id = uid) $$", /FAIL a request was enough to read.*a blocked person could read/],
    ["grant select on stubs_group_items to authenticated", /friendships stay hidden/],
    ["grant execute on function stubs_group_people(uuid, uuid, jsonb) to authenticated", /Only saving, film lookups/],
    ["create or replace function stubs_group_role(which uuid, person uuid) returns text language sql stable set search_path = '' as $$ select case when owner = person then 'owner' else 'member' end from public.stubs_group_lists where id = which $$", /FAIL an uninvited friend saw it, an invitation was enough to edit.*a blocked person kept it/],
    ["grant execute on function stubs_answer_recommendation(uuid) to anon", /Only saving, film lookups/],
    ["grant select on stubs_recommendations to authenticated", /friendships stay hidden/],
    ["drop trigger stubs_friendship_ended on stubs_friends; create or replace function stubs_viewer_level(viewer uuid, owner uuid) returns integer language sql stable set search_path = '' as 'select 2'", /a block kept it/],
    ["grant execute on function stubs_compare(uuid, integer) to anon", /Only saving, film lookups/],
    ["create policy open_profiles on stubs_profiles for select to authenticated using (true)", /own rows.*sees none/s],
  ]) {
    const db = await open(xp3);
    await db.exec("delete from auth.users;" + mistake);
    assert.match(failed(await run(db)).join("\n"), expected, mistake);
    await db.close();
  }
});
test("The beta check asks for the migrations when they are missing", async () => {
  const db = await open(cld3b);
  await db.exec("drop table stubs_list_items");
  await assert.rejects(run(db), /Run the four migration files first/);
});

/* ---------- content security policy ---------- */
const html = await file("index.html");
const policy = Object.fromEntries(/Content-Security-Policy"\s+content="([^"]+)"/.exec(html)[1].split(";").map((d) => { const [name, ...v] = d.trim().split(" "); return [name, v]; }));
test("The policy comes before anything it governs and allows no inline code", () => {
  assert.ok(html.indexOf("Content-Security-Policy") < html.search(/<(link|script|style|img)\b/));
  assert.deepEqual(policy["default-src"], ["'none'"]);
  assert.deepEqual(policy["script-src"], ["'self'", "file:"]);
  for (const name of ["base-uri", "form-action"]) assert.deepEqual(policy[name], ["'none'"]);
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)|\son\w+=|<style/i);
});
test("Every service the app contacts is allowed, and nothing else", async () => {
  const contacted = new Set();
  for (const name of await readdir(new URL("../js/services/", import.meta.url)))
    for (const [, host] of (await file("js/services/" + name)).matchAll(/"(https:\/\/[\w.-]+)\//g)) contacted.add(host);
  contacted.add(/TM = "(https:\/\/[\w.-]+)/.exec(await file("js/core/constants.js"))[1]);
  const allowed = policy["connect-src"].filter((v) => v !== "'self'" && v !== "https://*.supabase.co");
  assert.deepEqual([...allowed].sort(), [...contacted].sort());
  // Any project the connection form accepts must match the wildcard.
  const { url } = validateCloudConfig("https://abc123.supabase.co", "sb_publishable_x");
  assert.match(url, /^https:\/\/[a-z0-9]+\.supabase\.co$/);
  assert.ok(policy["connect-src"].includes("https://*.supabase.co") && CLOUD_CONFIG_KEY);
  assert.ok(policy["img-src"].includes(new URL(/IMG = "([^"]+)/.exec(await file("js/core/constants.js"))[1]).origin));
});
test("No code depends on inline handlers, eval or frames", async () => {
  const names = (await readdir(new URL("../js/", import.meta.url), { recursive: true })).filter((n) => n.endsWith(".js") && !n.startsWith("vendor"));
  for (const name of names) assert.doesNotMatch(await file("js/" + name), /\beval\(|new Function\(|<iframe|<script|["'\s]on(click|error|load|input|change|submit)=\\?["']/, name);
});

/* ---------- full storage ---------- */
function storage(limit) {
  const map = new Map();
  return {
    map, get length() { return map.size; }, key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null, removeItem: (k) => map.delete(k),
    setItem(k, v) {
      const used = [...map].reduce((n, [a, b]) => n + (a === k ? 0 : a.length + b.length), 0);
      if (used + k.length + v.length > limit) throw new DOMException("full", "QuotaExceededError");
      map.set(k, v);
    },
  };
}
test("A full browser gives up looked-up details to save the diary, and nothing else", () => {
  const s = storage(1000), keep = {
    "stubs:v2": "old", "stubs:cfg": "{}", "stubs:nope": "[]", "stubs:sections": "[]", "stubs:library": "x", "stubs:cloud:connection": "c", "stubs:cloud:auth:p": "a",
    "stubs:conflicts": "[1]", "stubs:discoverPreferences": "{}", "stubs:@p.1:v2": "other", "stubs:@p.1:conflicts": "[]", "stubs:listSort:recs": "x", "myspace.app.stubs": "m", "other:vote:1": "o",
  };
  for (const [k, v] of Object.entries(keep)) s.setItem(k, v);
  for (const k of ["stubs:vote:/movie/1", "stubs:face:A", "stubs:prov:GB:film1", "stubs:air:1", "stubs:eps:tt1", "stubs:collection:v1:movie:1", "stubs:franchise-artwork:v1", "stubs:recs", "stubs:@p.1:recs"]) s.setItem(k, "x".repeat(20));
  setImportant("stubs:v2", "d".repeat(500), s);
  assert.deepEqual([...s.map.keys()].sort(), Object.keys(keep).sort());
  assert.equal(s.getItem("stubs:v2").length, 500);
  assert.throws(() => setImportant("stubs:v2", "d".repeat(2000), s), { name: "QuotaExceededError" });
  assert.equal(s.getItem("stubs:v2").length, 500, "a failed save keeps the last good diary");
});
test("Details stay cached while there is room", () => {
  const s = storage(10000);
  s.setItem("stubs:vote:/movie/1", "{}");
  setImportant("stubs:v2", "{}", s);
  assert.equal(s.getItem("stubs:vote:/movie/1"), "{}");
  assert.equal(clearCachedDetails(s), 1);
});

/* ---------- lookups ---------- */
test("Remembered language and country names match fresh ones", () => {
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(["eng", "EN", "xx", "", "fre", "zzz", "toolong"].map(languageCode), ["en", "en", "", "", "fr", "zzz", ""]);
    assert.deepEqual(["en", "fr", "zzz"].map(languageName), ["English", "French", "zzz"]);
    assert.deepEqual(["gb", "US", "uk", "Narnia", "zz"].map(countryName), ["United Kingdom", "United States", "United Kingdom", "Narnia", ""]);
  }
});
test("Summarising 20,000 titles is quick", () => {
  const rows = Array.from({ length: 20000 }, (_, i) => ({ countries: [["GB", "US", "FR"][i % 3]], languages: ["en"], originalLanguage: "en" })), start = performance.now();
  for (const row of rows) locationSummary([row], row);
  assert.ok(performance.now() - start < 1500);
});

/* ---------- problem reports ---------- */
test("Error text in a report never carries diary text, addresses or links", () => {
  for (const text of [
    `Unexpected token 'S', "SECRET it's "quoted" SECRET" is not valid JSON`, "Bad `SECRET` value", "Failed for SECRET@example.com", "Failed to fetch https://x.co/?api_key=SECRET now", "Odd “SECRET” here",
  ]) assert.doesNotMatch(cleanError(text), /SECRET/, text);
  assert.equal(cleanError("Cannot read properties of undefined (reading 'po')", "TypeError: x\n    at draw (https://me.example/stubs/js/pages/home.js:12:5)"), "Cannot read properties of undefined (reading …) (home.js:12)");
  assert.equal(cleanError(undefined), "Unknown error");
  assert.ok(cleanError("x".repeat(999)).length <= 160);
});
