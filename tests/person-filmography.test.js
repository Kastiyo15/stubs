import test from "node:test";
import assert from "node:assert/strict";
import { norm } from "../js/core/library.js";
import { personFilmography, filterFilmography, personInsights } from "../js/core/person-filmography.js";
import { personSummary } from "../js/core/person-profile.js";

const person = "Rae Example";
const entry = (id, more = {}) => norm({ id, title: "Example", kind: "film", year: 2020, tmdb: 12, watched: "2025-01-01", rating: 4.5, cast: [person], ...more });
const movie = (id, more = {}) => ({ id, title: "Example", media_type: "movie", release_date: "2020-01-01", character: "Hero", popularity: 10, ...more });
const day = "2026-12-24";

test("Filmography unifies remote credits and diary titles, retaining separate film and TV identities", () => {
  const library = [
    entry("old", { fav:true }),
    entry("new", { watched:"2026-01-01", rating:0 }),
    entry("saved", { wl:true, tmdb: 13, title:"Later", cast:[] }),
    entry("local", { tmdb: 0, title:"Local credit", rating:2 }),
    entry("unrelated", { tmdb: 200, title:"Unrelated", cast:[] }),
  ];
  const credits = { cast: [movie(12), movie(12,{character:"Voice"}), movie(13,{title:"Later"}), movie(12,{media_type:"tv", title:undefined, name:"TV Version"}), movie(14,{title:"Future",release_date:"2028-01-01"}), movie(15,{title:"New"})] };
  const rows = personFilmography(credits, library, person, "cast", day);
  assert.equal(rows.length, 6);
  const logged = rows.find(c=>c.key==="film|#12");
  assert.equal(logged.record.id,"old");
  assert.equal(logged.rating,4.5);
  assert.deepEqual(logged.roles,["Hero","Voice"]);
  assert.equal(rows.find(c=>c.key==="film|#13").status,"watchlist");
  assert.ok(filterFilmography(rows,{status:"unwatched"}).some(c=>c.key==="film|#13"));
  assert.equal(rows.find(c=>c.key==="tv|#12").status,"unwatched");
  assert.equal(rows.find(c=>c.key==="film|#14").status,"upcoming");
  assert.equal(rows.find(c=>c.key==="film|local credit|2020").status,"logged");
  assert.equal(rows.some(c=>c.title==="Unrelated"),false);
});

test("Unknown dates, stored watchlist entries, duplicate credits, and excluded non-acting credits", () => {
  const library = [entry("saved",{wl:true,tmdb:13,title:"Future",cast:[]})];
  const credits = {cast:[movie(13,{title:"Future",release_date:"2028-06-01"}),movie(14,{title:"Unknown",release_date:""}),movie(15,{title:"Bad date",release_date:"2028-99-99"}),movie(16,{character:"Self - Guest"}),movie(17,{adult:true}),movie(18,{media_type:"person"}),movie(19,{title:"A"},),movie(19,{title:"A",character:"Second",popularity:30})]};
  const rows = personFilmography(credits,library,person,"cast",day);
  assert.equal(rows.length,4);
  assert.deepEqual(filterFilmography(rows,{status:"upcoming"}).map(c=>c.id),[13]);
  assert.deepEqual(filterFilmography(rows,{status:"watchlist"}).map(c=>c.id),[13]);
  assert.equal(filterFilmography(rows,{sort:"popular"})[0].id,19);
  assert.equal(filterFilmography(rows,{sort:"oldest"}).at(-1).id,14);
  assert.deepEqual(filterFilmography(rows,{kind:"tv"}),[]);
});

test("Same-title remakes cannot claim ambiguous legacy records; unique legacy records can match", () => {
  const legacy = entry("legacy",{tmdb:0});
  let rows = personFilmography({cast:[movie(12),movie(13)]},[legacy],person,"cast",day);
  assert.equal(rows.length,3);
  assert.equal(rows.filter(c=>c.ambiguous).length,2);
  assert.equal(rows.filter(c=>c.status==="logged").length,1);
  rows = personFilmography({cast:[movie(12)]},[legacy],person,"cast",day);
  assert.equal(rows.length,1);
  assert.equal(rows[0].record.id,"legacy");
  assert.equal(rows[0].ambiguous,false);
});

test("Director/creator roles only, plus offline local watchlist titles", () => {
  const library = [entry("director",{directors:[person],cast:[]}),entry("watched-list",{wl:true,tmdb:14,title:"Offline saved",directors:[person]})];
  const crew=[movie(12,{job:"Director"}),movie(12,{job:"Creator"}),movie(13,{job:"Producer"}),movie(15,{job:"Series Creator",media_type:"tv",title:undefined,name:"Series"})];
  const rows = personFilmography({crew},library,person,"directors",day);
  assert.equal(rows.length,3);
  assert.deepEqual(rows.find(c=>c.id===12).roles,["Director","Creator"]);
  assert.equal(rows.find(c=>c.id===14).status,"watchlist");
  assert.equal(personFilmography(null,library,person,"directors",day).length,2);
});

test("Insights count distinct favourites, repeat logs, exact half-star bins, and all-time watchlist matches", () => {
  const library=[entry("first",{fav:true,rating:5}),entry("repeat",{watched:"2026-12-01",rating:4.5}),entry("zero",{tmdb:13,title:"Other",rating:0}),entry("saved",{tmdb:14,wl:true,title:"Saved"})];
  const summary = personSummary(library.filter(x=>!x.wl),person,"cast");
  const rows = personFilmography(null,library,person,"cast",day);
  const i=personInsights(summary.titles,rows);
  assert.equal(i.repeats,1);
  assert.equal(i.favourites,1);
  assert.equal(i.watchlist,1);
  assert.equal(i.ratings[8],1);
  assert.equal(i.ratings.reduce((n,v)=>n+v,0),1);
  assert.equal(personInsights([],rows).watchlist,1);
  assert.equal(filterFilmography(rows,{status:"logged",sort:"rated"})[0].record.id,"repeat");
});
