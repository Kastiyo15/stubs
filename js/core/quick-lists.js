// Quick lists: ready-made Smart Lists that can be added with one tap.
import { smartTitles } from "./smart-list-model.js";
import { smartTemplates } from "./smart-rule-builder.js";

const same = (a, b) => {
  const flat = (rule) => JSON.stringify(Object.entries(rule).filter(([, v]) => v).map(([k, v]) => [k, String(v)]).sort());
  return flat(a) === flat(b);
};
export function quickChoices() {
  const known = new Map(smartTemplates().map((t) => [t.id, t]));
  return [{ id: "five", name: "Five stars", rule: { rating: "5" } }, ...["year", "short", "rewatches", "tv", "unwatched"].map((id) => known.get(id))];
}
// The first few that would have something in them and aren't a Smart List already.
export function quickLists(saved, index, most = 4) {
  const out = [];
  for (const choice of quickChoices()) {
    if (saved.some((l) => l.rule && same(l.rule, choice.rule))) continue;
    const matches = smartTitles(choice.rule, index);
    if (matches.length) out.push({ ...choice, matches });
    if (out.length === most) break;
  }
  return out;
}
