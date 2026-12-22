import { union } from "./format.js";
import { okRating, strs } from "./validation.js";

const dimensions = [
  "Story",
  "Acting",
  "Cinematography",
  "Soundtrack",
  "Pacing",
  "Ending",
  "Rewatchability",
];

const palette = ["#af9aff", "#6ce4d2", "#ffacbf", "#ffd080", "#89caff", "#bce887"];

function personal(e) {
  const tags = union(
    [],
    strs(e.tags).map((x) => x.trim().slice(0, 36)),
  ).slice(0, 40);
  return {
    tags,
    tagColors: Object.fromEntries(
      tags.map((t) => [t, palette.includes(e.tagColors?.[t]) ? e.tagColors[t] : palette[0]]),
    ),
    scores: Object.fromEntries(
      dimensions.filter((k) => okRating(e.scores?.[k])).map((k) => [k, okRating(e.scores[k])]),
    ),
  };
}

export { dimensions, palette, personal };
