import test from "node:test";
import assert from "node:assert/strict";
import { freshTvProgress, logTvEpisode, tvCompletion, reconcileTvSeasons } from "../js/core/tv-log.js";
import { episodeHistory } from "../js/core/episode-dates.js";
import { epProgress, resumeIncomplete } from "../js/features/progress.js";
import { watchingNow, hasNewEpisodes } from "../js/core/watching.js";
globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });
globalThis.document = { documentElement: { dataset: {}, style: { setProperty() {} } } };
const { seasonTogglePatch } = await import("../js/components/season-controls.js");

const show = more => ({ ...freshTvProgress(), id: "tv1", kind: "tv", title: "A show", watched: "", rating: 4, review: "Whole show", ns: 1, u: 1, ...more });
const episode = (n, d = "2020-01-01") => ({ e: n, d, t: "Episode " + n });
const list = (eps, more = {}) => ({ seasons: [{ n: 1, eps }], ...more });
const request = (episode, more = {}) => ({ season: 1, episode, date: "2025-01-01", rating: 0, ...more });

test("Quick logging keeps whole-show review and rating, creates only the episode date", () => {
  const e = show(), { entry } = logTvEpisode(e, request(1, { rating: 3.5 }), list([episode(1), episode(2)]));
  assert.equal(entry.rating, 4);
  assert.equal(entry.review, "Whole show");
  assert.equal(entry.watched, "");
  assert.equal(entry.epr["1.1"], 3.5);
  assert.deepEqual(entry.epd, {"1.1": "2025-01-01"});
  assert.equal(entry.seasons, "");
});
test("Rating a watched episode without a new viewing preserves dates, and explicit clear removes only its rating", () => {
  const e = logTvEpisode(show(), request(1,{ rating: 4 }), list([episode(1), episode(2)])).entry;
  const rated = logTvEpisode(e, request(1,{ recordDate:false, rating: 2.5 }), list([episode(1),episode(2)])).entry;
  assert.deepEqual(rated.epd, e.epd);
  assert.equal(rated.epr["1.1"], 2.5);
  const cleared = logTvEpisode(rated, request(1,{recordDate:false,replaceRating:true}), list([episode(1),episode(2)])).entry;
  assert.deepEqual(cleared.epr,{});
  assert.deepEqual(cleared.epd,e.epd);
  assert.ok(logTvEpisode(e, request(2,{recordDate:false}), list([episode(1),episode(2)])).error);
});
test("Final aired episode offers Caught up when future episodes are listed, never auto-completes", () => {
  const data = list([episode(1),episode(2,"2099-01-01")]);
  const entry = logTvEpisode(show(), request(1), data).entry;
  assert.equal(entry.status,"watching");
  assert.equal(entry.seasons,"");
  assert.deepEqual(tvCompletion(entry,data), { watched:1, upcoming:true,recommended:"caught" });
});
test("Ended status is suggested only for an ended full catalogue", () => {
  const data = list([episode(1)],{ended:true});
  const e = logTvEpisode(show(),request(1),data).entry;
  assert.equal(e.seasons,"S1");
  assert.equal(tvCompletion(e,data).recommended,"completed");
  assert.equal(tvCompletion(e,{...data,ended:false}).recommended,"caught");
  assert.equal(tvCompletion(e,{...data,partial:true}),null);
  assert.equal(tvCompletion({...e,ns:2},data),null);
  assert.equal(tvCompletion(e,list([episode(1),episode(3)],{ended:true})),null);
});
test("New catalogue episodes do not extend a frozen watched season, and caught-up show resumes on actual logging", () => {
  const before = logTvEpisode(show(), request(1), list([episode(1)])).entry;
  const caught = {...before,status:"caught",ongoing:false};
  const newList = list([episode(1),episode(2)]);
  assert.equal(caught.sn[1],1);
  assert.equal(epProgress(caught,newList).next.e,2);
  assert.equal(hasNewEpisodes(caught,newList),true);
  const after = logTvEpisode(caught,request(2),newList).entry;
  assert.equal(after.status,"watching");
  assert.equal(after.ongoing,true);
  assert.equal(after.sn[1],2);
  assert.equal(episodeHistory(after).length,2);
});
test("Caught-up titles return to Continue Watching only with an unwatched aired episode", () => {
  const e = show({status:"caught",ongoing:false,seasons:"S1",sn:{1:1}});
  const domains={tvProgress:new Map([["tv1",{row:e}]]),history:new Map([["tv1",{undated:[e],viewings:[]}]])};
  assert.equal(watchingNow(domains).length,0);
  assert.equal(watchingNow(domains,()=>list([episode(1),episode(2,"2099-01-01")])).length,0);
  assert.equal(watchingNow(domains,()=>list([episode(1),episode(2)])).length,1);
  assert.equal(e.status,"caught");
});
test("Offline explicit marks compact on a complete list; incomplete or gapped list does not infer a season", () => {
  const e = show({eps:{1:[1,2]},epd:{"1.1":"2025-01-01"},epr:{"1.1":4}});
  const after = reconcileTvSeasons(e,list([episode(1),episode(2)]));
  assert.equal(after.seasons,"S1");
  assert.deepEqual(after.epd,e.epd);
  assert.deepEqual(after.epr,e.epr);
  assert.equal(reconcileTvSeasons(e,list([episode(1),episode(2)],{partial:true})).seasons,"");
  assert.equal(logTvEpisode(show(),request(3),list([episode(3)])).entry.seasons,"");
});
test("Explicitly undoing episode or season progress on Caught up resumes Watching", () => {
  const e = show({status:"caught",seasons:"S1",sn:{1:1}});
  assert.equal(seasonTogglePatch(e,1,list([episode(1)])).status,"watching");
  resumeIncomplete(e); assert.equal(e.status,"watching");
});
