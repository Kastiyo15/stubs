import test from "node:test";
import assert from "node:assert/strict";
import { norm, uniq } from "../js/core/library.js";
import { matchingRows, smartIndex, smartTitles, ruleSummary, customTitles } from "../js/core/smart-list-model.js";
import { ruleFields, activeRules, buildRule, completeRule, smartTemplates } from "../js/core/smart-rule-builder.js";
import { normList } from "../js/core/lists.js";
import { countryName, languageCode, locationSummary, matchesCountry, matchesOriginalLanguage, matchesRecordedLanguage } from "../js/core/title-location.js";
import { locationStats } from "../js/core/location-stats.js";
import { matchesTitle } from "../js/core/title-search-text.js";
const entry = (id, fields={}) => norm({id,title:id,kind:"film",year:2020,watched:"2026-01-01",rating:4,...fields});
const library = [
  entry("first", {title:"Co-production",tmdb:1,watched:"2025-01-01",countries:["US","United Kingdom"],originalLanguage:"en",languages:["English"],rating:2}),
  entry("again", {title:"Co-production",tmdb:1,watched:"2026-01-01",countries:["USA","GB"],rating:5}),
  entry("korean", {title:"Korean film",tmdb:2,countries:["Republic of Korea"],originalLanguage:"ko",languages:["Korean"]}),
  entry("legacy", {title:"Older title",tmdb:3,countries:["JP"],languages:["Japanese"]}),
  entry("watch", {title:"Watch title",tmdb:4,wl:true,watched:"",countries:["South Korea"],originalLanguage:"ko"}),
  entry("unknown", {title:"Unknown title",tmdb:5,wl:true,watched:"",languages:["English"]}),
  entry("remake", {title:"Co-production",tmdb:6,year:2021,originalLanguage:"fr",countries:["France"]}),
];

test("Country aliases and country combinations are canonical and counted once", () => {
  const summary = locationSummary([{countries:["USA","United States of America","US","GB","United Kingdom","unknown"],languages:["en","English"]}]);
  assert.deepEqual(summary.countries,["United States","United Kingdom"]);
  assert.deepEqual(summary.languages,["English"]);
  assert.equal(countryName("UK"),"United Kingdom");
  assert.ok(matchesCountry(summary,"us"));
  assert.ok(matchesCountry(summary,"United States of America"));
  assert.ok(matchesCountry(summary,"GB"));
  assert.ok(!matchesCountry(summary,"JP"));
});

test("Original language is explicitly confirmed, never guessed from location or legacy language tag", () => {
  assert.ok(matchesOriginalLanguage(library[3],"unknown"));
  assert.ok(matchesRecordedLanguage(library[3],"ja"));
  assert.ok(!matchesOriginalLanguage(library[3],"non-en"));
  assert.ok(!matchesOriginalLanguage(library[3],"ja"));
  assert.ok(matchesOriginalLanguage(library[2],"non-en"));
  assert.equal(languageCode("eng"),"en");
  assert.equal(languageCode("mul"),"");
  assert.equal(languageCode("zxx"),"");
});

test("Title-level country metadata supports rating and year rules without combining separate review ratings", () => {
  const index = smartIndex(library);
  const matches = smartTitles({country:"United States",originalLanguage:"en",rating:"4.5",source:"diary",watchedYear:"2026"},index);
  assert.equal(matches.length,1);
  assert.equal(matches[0].id,"again");
  assert.equal(matches[0].rating,5);
  assert.equal(matches[0].views,2);
  assert.deepEqual(matches[0].countries,["United States","United Kingdom"]);
  assert.equal(matches[0].originalLanguage,"en");
  assert.deepEqual(matchingRows({country:"USA",rating:"4.5"},library).map(e=>e.id),["again"]);
  assert.deepEqual(smartTitles({country:"US",originalLanguage:"fr"},index),[]);
});

test("English, non-English and unknown rules respect diary and watchlist source", () => {
  const index=smartIndex(library);
  const ids=rule=>smartTitles(rule,index).map(e=>e.id);
  assert.deepEqual(ids({source:"watch",originalLanguage:"non-en"}),["watch"]);
  assert.deepEqual(ids({source:"watch",originalLanguage:"en"}),[]);
  assert.deepEqual(ids({source:"watch",originalLanguage:"unknown"}),["unknown"]);
  assert.deepEqual(ids({source:"diary",language:"Japanese"}),["legacy"]);
  assert.deepEqual(ids({source:"diary",originalLanguage:"ja"}),[]);
  assert.deepEqual(ids({source:"watch",country:"unknown"}),["unknown"]);
  assert.equal(ids({country:"South Korea"}).length,2);
});

test("Rules round-trip, choices are readable and templates work before backfill", () => {
  const fields=ruleFields(library);
  assert.ok(fields.country.choices.some(([value])=>value==="United States"));
  assert.ok(fields.originalLanguage.choices.some(([value,label])=>value==="ko" && label==="Korean"));
  assert.ok(fields.language.choices.some(([value])=>value==="Japanese"));
  const saved={country:"United States",originalLanguage:"en",rating:"4.5",futureRule:"keep"};
  const loadedFields=ruleFields(library,saved), rows=activeRules(loadedFields,saved);
  assert.ok(rows.every(row=>completeRule(loadedFields,row)));
  const list=normList({id:"test",name:"US films",rule:buildRule(loadedFields,rows,saved)});
  assert.equal(list.rule.country,"United States");
  assert.equal(list.rule.futureRule,"keep");
  assert.match(ruleSummary(list.rule),/Country: United States.*Original language: English/);
  for(const template of smartTemplates().filter(t=>["international","english"].includes(t.id))) {
    const empty=ruleFields([]);
    assert.ok(activeRules(empty,template.rule).every(row=>completeRule(empty,row)));
  }
});

test("Country and original-language stats respect title identity, scope and coverage", () => {
  const diary=library.filter(e=>!e.wl), titles=uniq(diary);
  const stats=locationStats(titles);
  assert.equal(stats.total,4);
  assert.equal(stats.countryKnown,4);
  assert.equal(stats.originalKnown,3);
  assert.equal(stats.countries.find(x=>x.name==="United States").n,1);
  assert.equal(stats.countries.find(x=>x.name==="United States").sum,5);
  assert.equal(stats.countries.find(x=>x.name==="United Kingdom").n,1);
  assert.equal(stats.originalLanguages.find(x=>x.value==="unknown").n,1);
  assert.equal(stats.originalLanguages.find(x=>x.value==="en").n,1);
  assert.equal(stats.languages.find(x=>x.name==="Japanese").n,1);
  assert.equal(stats.originalLanguages.some(x=>x.value==="ja"),false);
  const filtered=locationStats(uniq(diary.filter(e=>e.watched.startsWith("2025")),"rated",diary));
  assert.equal(filtered.total,1);
  assert.equal(filtered.countries[0].n,1);
  assert.equal(filtered.originalKnown,1);
});

test("Custom collections preserve title metadata and original language is searchable", () => {
  const items=[{title:"A new title",kind:"film",tmdb:99,year:2020,originalLanguage:"fr",countries:["FR"],languages:[]}];
  const rows=customTitles({items},smartIndex(library,items));
  assert.ok(matchesTitle(rows[0],"French"));
  assert.ok(matchesTitle(rows[0],"France"));
  assert.ok(matchesTitle(library[2],"Korean"));
  assert.equal(rows[0].id,"");
  assert.equal(rows[0].originalLanguage,"fr");
});
