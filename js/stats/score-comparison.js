// Compare the displayed one-decimal TMDB score with the user's five-star
// rating converted to the same ten-point scale.
export function comparisonPair(entry, vote) {
  if (!vote || vote.vote_count === 0 || !Number.isFinite(vote.vote_average) ||
      vote.vote_average <= 0 || vote.vote_average > 10 ||
      !Number.isFinite(entry.rating) || entry.rating <= 0 || entry.rating > 5) return null;
  const pub = +vote.vote_average.toFixed(1), mine = +(entry.rating * 2).toFixed(1);
  return { e: entry, pub, mine, diff: +(mine - pub).toFixed(1) };
}

export const comparisonGroup = diff => diff > 0 ? "higher" : diff < 0 ? "lower" : "equal";
export const signedDifference = diff => (diff > 0 ? "+" : "") + diff.toFixed(1);

export function comparisonSummary(pairs) {
  const counts = { higher: 0, equal: 0, lower: 0 };
  for (const pair of pairs) counts[comparisonGroup(pair.diff)]++;
  return counts;
}

// A shared coordinate is one selectable point, not several inaccessible
// buttons stacked on top of one another.
export function comparisonPoints(pairs) {
  const points = new Map();
  for (const pair of pairs) {
    const { pub, mine, diff } = pair, key = pub + ":" + mine;
    if (!points.has(key)) points.set(key, { pub, mine, diff, entries: [] });
    points.get(key).entries.push(pair.e);
  }
  return [...points.values()];
}
