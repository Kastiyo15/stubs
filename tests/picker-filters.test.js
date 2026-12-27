import test from "node:test";
import assert from "node:assert/strict";
import { genreIds, matchesGenres, matchesAvailability, interleavePicks, matchesTonightFilters } from "../js/core/picker-filters.js";
import { diaryEntries, watchedTitles, norm } from "../js/core/library.js";

test("undated watched titles keep their rating and stay out of Diary; logging later is explicit",()=>{
  const undated=norm({id:"e1",title:"Test",kind:"film",year:2005,watched:"",rating:4.5,wl:false});
  assert.equal(watchedTitles([undated])[0].rating,4.5);
  assert.equal(diaryEntries([undated]).length,0);
  assert.equal(diaryEntries([{...undated,watched:"2026-12-27"}]).length,1);
});
test("genre exclusions override inclusions, including TMDB combined TV genres",()=>{
  assert.deepEqual(genreIds("tv",["Fantasy","Sci-Fi","Horror"]),[10765]);
  assert.equal(matchesGenres({kind:"tv",gids:[10765,18]},["Drama"],["Fantasy"]),false);
  assert.equal(matchesGenres({kind:"film",genres:["Drama","Comedy"]},["Drama"],["Horror"]),true);
  assert.equal(matchesGenres({kind:"film",gids:[18,27]},["Drama"],["Horror"]),false);
});
test("cinema-only requires now-playing and confirmed no home provider; unknown never matches",()=>{
  const none={flatrate:[],free:[],rent:[],buy:[]}, rent={...none,rent:["Example"]};
  assert.equal(matchesAvailability("cinema",none,true),true);
  assert.equal(matchesAvailability("cinema",none,false),false);
  assert.equal(matchesAvailability("cinema",null,true),false);
  assert.equal(matchesAvailability("cinema",rent,true),false);
  assert.equal(matchesAvailability("stream",rent),true);
  assert.equal(matchesAvailability("stream",none),false);
});
test("five mixed picks do not duplicate titles or collide across media types",()=>{
  const saved=[{kind:"film",tmdb:1,id:"entry",wl:true},{kind:"tv",tmdb:1,id:"tv",wl:true},{kind:"film",tmdb:3}];
  const fresh=[{kind:"film",id:1},{kind:"film",id:4},{kind:"film",id:5},{kind:"film",id:6}];
  assert.deepEqual(interleavePicks(saved,fresh).map(c=>[c.kind,c.tmdb||c.id]),[["film",1],["tv",1],["film",4],["film",3],["film",5]]);
});
test("Watch Tonight filters combine type, exact credits, runtime, year, genre, country, language and score",()=>{
  const c={kind:"film",id:1,year:2016,runtime:117,genres:["Drama"],cast:["Actor A"],directors:["Director B"],countries:["US"],originalLanguage:"en",languages:["English"]};
  const f={kind:"film",actor:"actor a",director:"Director B",time:"120",year:"2016",mood:"Drama",country:"United States",lang:"en",recorded:"English",score:"7"};
  const ctx={today:"2026-12-27",score:8};
  assert.equal(matchesTonightFilters(c,f,ctx),true);
  for(const bad of [{kind:"tv"},{actor:"Actor"},{director:"Someone"},{time:"90"},{year:"2017"},{mood:"Horror"},{country:"Japan"},{lang:"ja"},{score:"9"},{tag:"missing"}])
    assert.equal(matchesTonightFilters(c,{...f,...bad},ctx),false,JSON.stringify(bad));
  assert.equal(matchesTonightFilters({...c,date:"2027-01-01"},f,ctx),false);
  assert.equal(matchesTonightFilters(c,f,{...ctx,score:undefined}),false);
});
