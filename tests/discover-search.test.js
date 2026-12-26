import test from "node:test";
import assert from "node:assert/strict";
import { searchText, searchRelevance, rankSearchRows, fallbackQueries, suggestionList } from "../js/core/discover-search-ranking.js";

const movie = (id, title, popularity = 0, extra = {}) => ({id, title, media_type:"movie", popularity, ...extra});
const tv = (id, name, popularity=0) => ({id, name, media_type:"tv", popularity});
test("Discover ranking prefers exact matches, then popularity among equally relevant prefixes", () => {
  const list = [movie(1,"Dune: Part Two",90), movie(2,"Dune: Part One",3), movie(3,"Dune",1),
    movie(4,"A Dune Story",1000), tv(1,"Dune: Prophecy",120)];
  assert.deepEqual(rankSearchRows("dune",list).map(r=>r.id+":"+r.media_type),
    ["3:movie","4:movie","1:tv","1:movie","2:movie"]);
  assert.deepEqual(rankSearchRows("dune",list,"film").map(r=>r.id),[3,4,1,2]);
  assert.deepEqual(rankSearchRows("dune",list,"tv").map(r=>r.id),[1]);
});
test("Discover matching handles accents, punctuation, aliases, and misspelt prefixes", () => {
  assert.equal(searchText("Léon: The Professional"),"leon the professional");
  assert.equal(searchRelevance("spiderman",movie(1,"Spider-Man")),4);
  assert.equal(searchRelevance("amelie",movie(2,"Amélie")),4);
  assert.equal(searchRelevance("spirited away",movie(3,"千と千尋の神隠し",2,{original_title:"Spirited Away"})),4);
  assert.ok(searchRelevance("severence",tv(4,"Severance"))>0);
  assert.ok(searchRelevance("intersteller",movie(5,"Interstellar"))>0);
  assert.ok(searchRelevance("spidre",movie(6,"Spider-Man"))>0);
  assert.equal(searchRelevance("severence",movie(7,"Vacation")),0);
  assert.equal(searchRelevance("xy",movie(8,"X-Men")),0);
  assert.deepEqual(rankSearchRows("severence",[tv(1,"Severance",1),tv(2,"Severencee",100)]).map(r=>r.id),[2,1]);
  assert.ok(searchRelevance("severence",tv(4,"Severance")) > searchRelevance("severence",tv(5,"Severanse")));
  assert.equal(searchRelevance("severence",tv(4,"Severance"),false),0);
});
test("Search suggestions exclude adult and unknown media, deduplicate by media plus id, and bound result count", () => {
  const rows = [movie(1,"Star",3),movie(1,"Star",99),tv(1,"Star",20),
    movie(2,"Star",999,{adult:true}),{id:1,name:"Star",media_type:"person",popularity:40},
    {id:1,name:"Star",media_type:"company"},{id:1,name:"Star",media_type:"music"},
    movie(0,"Star",999)];
  assert.deepEqual(suggestionList("star",rows,"both",3).map(r=>r.media_type),["person","tv","movie"]);
  assert.deepEqual(rankSearchRows("star",rows,"film").map(r=>r.media_type),["person","movie","company"]);
  assert.deepEqual(rankSearchRows("star",rows,"both",true).length,4);
});
test("Fallback searches are bounded, meaningful prefixes and retain only sufficiently close results", () => {
  assert.deepEqual(fallbackQueries("ab"),[]);
  assert.deepEqual(fallbackQueries("severence"),["sever","seve"]);
  assert.equal(fallbackQueries("lord of the rins")[0],"lord of the");
  assert.equal(fallbackQueries("spider-man")[0],"spider man");
  assert.equal(fallbackQueries("star wars a new hope").length,2);
  assert.deepEqual(rankSearchRows("severence",[tv(1,"Severance"),tv(2,"Several People"),tv(3,"Vacation")],"both",true).map(r=>r.id),[1]);
});
