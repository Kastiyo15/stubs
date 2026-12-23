import test from "node:test";
import assert from "node:assert/strict";
import { norm } from "../js/core/library.js";
import { titleSearchText, matchesTitle } from "../js/core/title-search-text.js";
import { customTitles, filterSmartTitles, matchesSearch, smartIndex } from "../js/core/smart-list-model.js";
import { candidateFromItem, candidateTitle, combineSeedResults, eligibleCandidates, fromResult, libraryMatch, recommendationSeeds } from "../js/core/title-candidates.js";

const film = (id, extra = {}) => norm({ id, tmdb: 1, title: "Example", kind: "film", year: 2020,
  watched: "2026-01-01", rating: 4.5, ...extra });
const cand = (id, extra = {}) => ({ id, title: "Example", year: 2020, kind: "film", genres: [], ...extra });

test("Collection search includes diary metadata and older history without changing the viewed record", () => {
  const old = film("old", { watched: "2020-01-01", review: "A devastating finale", cast: ["An Actor"], gp: { theme: "Belonging" } });
  const latest = film("new", { watched: "2026-06-01", rating: 5, note: "With friends", directors: ["A Director"], countries: ["Japan"] });
  const l = { name: "Test collection", desc: "Weekend list", items: [{title:"Example", kind:"film", year:2020, tmdb:1}] };
  const [row] = customTitles(l, smartIndex([old,latest],l.items));
  assert.equal(row.id,"new");
  for(const q of ["actor","devastating","belonging","friends","director","japan","film","2020"]) {
    assert.ok(matchesTitle(row,q),q);
    assert.equal(filterSmartTitles([row],q,"all","title").length,1);
    assert.ok(matchesSearch(l,[row],q));
  }
  assert.ok(matchesSearch(l,[row],"weekend"));
  assert.equal(matchesSearch(l,[row],"no such word"),false);
  assert.ok(titleSearchText({title:"Imported",kind:"tv"}).includes("tv show"));
});

test("Shared eligibility excludes known, blocked, future, adult and duplicate candidates without suppressing distinct TMDB identities", () => {
  const rows = [
    cand(1), cand(2), cand(2), cand(3, { kind:"tv" }), cand(4,{date:"2027-01-01"}),
    cand(5,{adult:true}), cand(6,{title:""}), cand(7,{title:"Hidden"}),
  ];
  const known = film("stored");
  const options = { today: "2026-12-23" };
  const result = eligibleCandidates(rows,[known],new Set(["film7"]),options);
  assert.deepEqual(result.map(x=>[x.kind,x.id]), [["film",2],["tv",3]]);
  assert.deepEqual(eligibleCandidates(rows,[known],new Set(["film7"]),{...options,allowLibrary:true}).map(x=>x.id),[1,2,3]);
  assert.equal(libraryMatch(cand(1),[known]).id,"stored");
  assert.equal(libraryMatch(cand(2),[known]),undefined);
  assert.equal(libraryMatch(cand(1,{kind:"tv"}),[known]),undefined);
  assert.equal(libraryMatch(cand(1),[film("legacy",{tmdb:0})]).id,"legacy");
});

test("More like this boosts shared recommendations and does not duplicate diary seeds", () => {
  const rows = [film("a"),film("b",{tmdb:2,title:"Other",rating:5})];
  const choices = [{action:"more",kind:"film",tmdb:1,title:"Example"},{action:"hide",kind:"film",tmdb:4,title:"Blocked"}];
  const seeds = recommendationSeeds(rows, choices,6);
  assert.deepEqual(seeds.map(x=>x.tmdb),[1,2]);
  const merged = combineSeedResults([
    {seed:seeds[0],items:[cand(8,{title:"New"})]},
    {seed:seeds[1],items:[cand(8,{title:"New"}),cand(8,{kind:"tv",title:"New show"})]}
  ]);
  assert.equal(merged.length,2);
  assert.deepEqual(merged[0].why,["Example","Other"]);
  assert.equal(merged[0].reasons[0],"More like Example");
});

test("Recommendation conversion preserves kind, ID and sanitized metadata without inventing an entry", () => {
  const c = fromResult({id:51,name:"Series",first_air_date:"2020-05-01",genre_ids:[18],overview:"Story",poster_path:"/pic.jpg"}, "tv");
  assert.deepEqual(candidateTitle(c),{title:"Series",kind:"tv",year:2020,tmdb:51,po:"/pic.jpg"});
  assert.deepEqual(c.genres,["Drama"]);
  const manual = candidateFromItem({title:"Manual film",kind:"film",year:2000,tmdb:0});
  assert.equal(manual.id,0);
  assert.equal(candidateTitle(manual).tmdb,0);
});
