import test from "node:test";
import assert from "node:assert/strict";
import { discoverDefaults, normalizeDiscoverPreferences, applicableExclusions, discoverPolicy,
  discoverQueryPlans, candidateAllowed, orderDiscoverCandidates } from "../js/core/discover-preferences.js";
import { fromResult, eligibleCandidates } from "../js/core/title-candidates.js";

const title = (id, language = "en", gids = [18], country = "GB", kind = "tv") =>
  fromResult({ id, name: "Example " + id, original_language: language,
    genre_ids: gids, origin_country: country ? [country] : [] }, kind);
const defaults = () => discoverPolicy(discoverDefaults());

test("Defaults are UK releases, English priority and explicit TV exclusions", () => {
  const p = normalizeDiscoverPreferences(null);
  assert.deepEqual(p, {region:"GB", language:"prefer", countries:["GB","US"], excluded:[10767,10764,10763,10766]});
  assert.deepEqual(normalizeDiscoverPreferences({region:"",language:"all",countries:[],excluded:[]}),
    {region:"",language:"all",countries:[],excluded:[]});
  assert.deepEqual(normalizeDiscoverPreferences({region:"invalid",language:"invalid",countries:["GB","GB","XX"],excluded:[10767,"99",999,99]}),
    {region:"GB",language:"prefer",countries:["GB"],excluded:[10767,99]});
});

test("Movie regional filter and two English/global lanes preserve vote and streaming filters", () => {
  const p = {page:2, "vote_count.gte":100, watch_region:"US", with_watch_providers:"8|9", without_genres:99};
  const [english, international] = discoverQueryPlans("film",p,defaults());
  assert.equal(english.region,"GB");
  assert.equal(english.with_original_language,"en");
  assert.equal(international.with_original_language,undefined);
  for (const plan of [english, international]) {
    assert.equal(plan.without_genres,"99");
    assert.equal(plan.watch_region,"US");
    assert.equal(plan.with_watch_providers,"8|9");
    assert.equal(plan["vote_count.gte"],100);
    assert.equal(plan.page,2);
  }
  assert.equal(p.region,undefined);
});

test("TV does not receive movie release-region parameters and merges exclusions", () => {
  const prefs = {...discoverDefaults(),excluded:[10767,10763,99,16]};
  const [p] = discoverQueryPlans("tv",{without_genres:"16",with_genres:18},discoverPolicy(prefs));
  assert.equal(p.region,undefined);
  assert.equal(p.without_genres,"16,10767,10763,99");
  assert.deepEqual(applicableExclusions(prefs,"film"),[99,16]);
});

test("Talk, reality, news and soap are excluded even on trending or combined credits rows", () => {
  for (const genre of [10767,10764,10763,10766]) {
    const c = title(genre,"en",[18,genre]);
    assert.equal(candidateAllowed(c,defaults()),false);
    assert.equal(candidateAllowed(c,discoverPolicy({...discoverDefaults(),excluded:[]})),true);
    // Deliberate lookup remains untouched.
    assert.equal(eligibleCandidates([c],[]).length,1);
  }
});

test("Explicit Explore choices override preferences without disabling unrelated exclusions", () => {
  const q = {with_origin_country:"JP",with_original_language:"ja",with_genres:10767,without_genres:16};
  const policy = discoverPolicy({...discoverDefaults(),language:"english"},q,true);
  const [p] = discoverQueryPlans("tv",q,policy);
  assert.equal(p.with_original_language,"ja");
  assert.equal(p.with_origin_country,"JP");
  assert.equal(p.region,undefined);
  assert.ok(!p.without_genres.split(",").includes("10767"));
  assert.ok(p.without_genres.split(",").includes("10764"));
  assert.ok(p.without_genres.split(",").includes("16"));
  assert.ok(candidateAllowed(title(1,"ja",[10767],"JP"),policy));
  assert.ok(!candidateAllowed(title(2,"ja",[10767,10764],"JP"),policy));
  assert.ok(!candidateAllowed(title(3,"en",[10767],"US"),policy));
  // An automated Reality shelf cannot turn off the exclusion.
  assert.ok(!candidateAllowed(title(4,"en",[10764]),discoverPolicy(discoverDefaults(),{with_genres:10764})));
});

test("English-only is strict, all languages is unrestricted, preference retains some international titles", () => {
  const en = Array.from({length:15},(_,i) => title(i+1,"en",[18],i===0?"FR":"GB"));
  const international = Array.from({length:15},(_,i) => title(i+100,"hi",[18],"IN"));
  const unknown = title(200,"xx",[18],"US");
  const rows = [...international,...en,unknown];
  const preferred = orderDiscoverCandidates(rows,defaults());
  assert.equal(preferred.length,12);
  assert.equal(preferred.filter(c=>c.lang==="en").length,9);
  assert.equal(preferred.filter(c=>c.lang!=="en").length,3);
  assert.equal(preferred[0].originCountries[0],"GB");
  const strict = discoverPolicy({...discoverDefaults(),language:"english"});
  assert.equal(discoverQueryPlans("tv",{},strict).length,1);
  assert.ok(orderDiscoverCandidates(rows,strict).every(c=>c.lang==="en"));
  assert.equal(candidateAllowed(unknown,strict),false);
  assert.equal(orderDiscoverCandidates(international,defaults()).length,3);
  const all = discoverPolicy({...discoverDefaults(),language:"all",countries:[],region:""});
  assert.equal(discoverQueryPlans("film",{},all).length,1);
  assert.equal(orderDiscoverCandidates(international,all).length,12);
});

test("Country ranking is a soft preference; duplicate results are collapsed", () => {
  const policy = discoverPolicy({...discoverDefaults(),language:"all",countries:["KR"]});
  const titles = [title(1,"en",[18],"US"), title(2,"ko",[18],"KR"), title(3,"fr",[18],"FR"),title(2,"ko",[18],"KR")];
  assert.deepEqual(orderDiscoverCandidates(titles,policy).map(c=>c.id),[2,1,3]);
});

test("Preferences persist separately from the diary and default on invalid saved data", async () => {
  // Minimal stand-ins for browser primitives used by the shared preferences helper.
  const values = new Map([["stubs:v2", '{"entries":[{"id":"keep"}]}']]);
  globalThis.matchMedia = () => ({matches:false,addEventListener() {}});
  globalThis.document = {documentElement:{dataset:{}}};
  globalThis.localStorage = {getItem:k=>values.get(k) ?? null,setItem:(k,v)=>values.set(k,v)};
  const {discoverPreferences,saveDiscoverPreferences} = await import("../js/core/discover-preferences-store.js");
  assert.deepEqual(discoverPreferences(),discoverDefaults());
  assert.equal(saveDiscoverPreferences({region:"",language:"english",countries:["CA"],excluded:[]}),true);
  assert.deepEqual(discoverPreferences(),{region:"",language:"english",countries:["CA"],excluded:[]});
  assert.equal(values.get("stubs:v2"),'{"entries":[{"id":"keep"}]}');
  values.set("stubs:discoverPreferences","{bad data");
  assert.deepEqual(discoverPreferences(),discoverDefaults());
});
