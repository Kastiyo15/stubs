import { feedback, nopeSet } from "../core/discovery-feedback.js";
import { all, raw, uniq } from "../core/library.js";
import { combineSeedResults, eligibleCandidates, fromResult, recommendationSeeds } from "../core/title-candidates.js";
import { match, profile } from "../features/discovery-taste.js";
import { request } from "./discovery-requests.js";
import { lookupFailed } from "./film-access.js";

export function recSeeds() {
  return recommendationSeeds(uniq(all()), feedback());
}

export function freshSuggestions(rows, opts = {}) {
  return eligibleCandidates(rows, raw(), nopeSet(), opts);
}

export function rankRecommendations(rows, taste = profile()) {
  return rows.map(c => {
    const reason = c.reasons?.[0] || (c.why?.[0] ? "Because you loved " + c.why[0] : c.reason || "");
    return { ...c, reason, match: match({ ...c, genres: c.genres || [] }, taste, reason) };
  }).sort((a,b) => (b.match?.score || 0) - (a.match?.score || 0) ||
    (b.why?.length || 0) - (a.why?.length || 0) || b.va - a.va || a.id - b.id);
}

export async function seedRecommendations(seeds = recSeeds()) {
  if (!seeds.length) return [];
  const results = await Promise.allSettled(seeds.map(async seed => {
    const path = (seed.kind === "tv" ? "/tv/" : "/movie/") + seed.tmdb + "/recommendations";
    const j = await request(path, {});
    return { seed, items: (j.results || []).slice(0,20).map(r => fromResult(r, seed.kind)) };
  }));
  if (results.every(r => r.status === "rejected")) throw Error(lookupFailed());
  const rows = combineSeedResults(results.filter(r => r.status === "fulfilled").map(r => r.value));
  // Retain eligible public candidates in the cache so undoing feedback can restore them.
  return rankRecommendations(eligibleCandidates(rows, raw()).filter(c => c.va >= 5.5));
}
