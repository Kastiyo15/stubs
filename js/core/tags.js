// Changing a tag everywhere it is used: diary entries, watchlist titles and the
// Smart Lists that look for it. Nothing here writes; it works out what would change.
import { cleanName, union } from "./format.js";
import { palette } from "./review-data.js";

export const TAG_LENGTH = 36;
export const cleanTag = (v) => cleanName(v).slice(0, TAG_LENGTH).trim();
const ruleTag = (l) => (l?.rule && typeof l.rule === "object" ? l.rule.tag || "" : "");

// -> [{ name, diary, watch, lists, color }], most used first. The colour is the one used most.
export function tagUsage(rows, lists = []) {
  const tags = new Map();
  for (const e of rows) for (const name of e.tags) {
    let t = tags.get(name);
    if (!t) tags.set(name, (t = { name, diary: 0, watch: 0, lists: 0, colors: new Map() }));
    t[e.wl ? "watch" : "diary"]++;
    const c = e.tagColors[name];
    t.colors.set(c, (t.colors.get(c) || 0) + 1);
  }
  for (const l of lists) { const t = tags.get(ruleTag(l)); if (t) t.lists++; }
  return [...tags.values()].map(({ colors, ...t }) => ({ ...t, color: [...colors].sort((a, b) => b[1] - a[1])[0][0] }))
    .sort((a, b) => b.diary + b.watch - a.diary - a.watch || a.name.localeCompare(b.name));
}

// Someone typing "cosy" means the "Cosy" they already have, unless that is the one being renamed.
export function existingTag(name, tags, renaming = []) {
  const key = name.toLowerCase();
  return tags.includes(name) ? name : tags.find((t) => t.toLowerCase() === key && !renaming.includes(t)) || name;
}

// Turns every tag in `names` into `to`, or removes them when `to` is empty.
// `color` applies to `to` everywhere, including entries that already had it.
// -> { entries: [{ e, patch }], lists: [changed lists], stranded: [lists left looking for a deleted tag] }
export function planTags(rows, lists, names, to = "", color = "") {
  const from = new Set(names), entries = [], changed = [], stranded = [];
  const paint = palette.includes(color) ? color : "";
  for (const e of rows) {
    if (!e.tags.some((t) => from.has(t) || (to && t === to))) continue;
    const tags = union([], e.tags.map((t) => (from.has(t) ? to : t))), old = e.tagColors;
    const first = old[to] || old[e.tags.find((t) => from.has(t))];
    const tagColors = Object.fromEntries(tags.map((t) => [t, t === to ? paint || first : old[t] || palette[0]]));
    if (tags.length === e.tags.length && tags.every((t, i) => t === e.tags[i] && tagColors[t] === old[t])) continue;
    entries.push({ e, patch: { tags, tagColors } });
  }
  for (const l of lists) {
    const tag = ruleTag(l);
    if (!from.has(tag) || tag === to) continue;
    if (to) changed.push({ ...l, rule: { ...l.rule, tag: to } });
    else stranded.push(l);
  }
  return { entries, lists: changed, stranded };
}
