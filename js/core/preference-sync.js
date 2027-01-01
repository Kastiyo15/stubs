// Preferences that follow the person. Layouts, sizes and motion stay with each
// device, because a phone and a desktop need different ones.
import { mergeSet } from "./account-merge.js";
import { canonical } from "./merge.js";

const FOLLOWS = /^(discoverPreferences|discoverKind|sections|hiddenCollections|followedFranchises|discoveryFeedback|nope|goals|spoil|spoilstory|hidelevels|sort|wsort|seensort|lsort|collectionSort|franchiseSort)$|^(listSort|franchiseOrder):|^services-[A-Za-z]{2}$/;
const SETS = new Set(["hiddenCollections", "followedFranchises", "discoveryFeedback", "nope", "goals"]);
const text = (v) => JSON.stringify(canonical(v ?? null));
const following = (profile) => ({
  ...Object.fromEntries(Object.entries(profile?.values || {}).filter(([k]) => FOLLOWS.test(k)).map(([k, v]) => ["v:" + k, v])),
  ...Object.fromEntries(["region", "home"].filter((k) => profile?.settings?.[k] !== undefined).map((k) => ["s:" + k, profile.settings[k]])),
});
// The account's preferences, with only the missing ones taken from `extra`.
export const fillProfile = (theirs, extra) => (theirs ? { ...extra, ...theirs,
  settings: { ...extra.settings, ...theirs.settings }, values: { ...extra.values, ...theirs.values } } : extra);
// -> { local, remote }: values to write here, and the profile to store, or null.
export function mergeProfiles(mine, theirs, base) {
  const a = following(mine), b = following(theirs), o = following(base), out = { ...b }, local = { values: {}, settings: {} };
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (a[k] === undefined || text(a[k]) === text(b[k])) continue;
    const changedHere = base && text(a[k]) !== text(o[k]), changedThere = text(b[k]) !== text(o[k]);
    if (b[k] === undefined || (changedHere && !changedThere)) out[k] = a[k];
    else if (changedHere && SETS.has(k.slice(2)) && [a[k], b[k]].every(Array.isArray)) out[k] = mergeSet(Array.isArray(o[k]) ? o[k] : [], a[k], b[k]);
  }
  const place = (target, k, v) => { target[k[0] === "v" ? "values" : "settings"][k.slice(2)] = v; };
  for (const [k, v] of Object.entries(out)) if (text(v) !== text(a[k])) place(local, k, v);
  const remote = { version: 1, ...theirs, settings: { ...theirs?.settings }, values: { ...theirs?.values } };
  for (const [k, v] of Object.entries(out)) place(remote, k, v);
  return { local: Object.keys(local.values).length || Object.keys(local.settings).length ? local : null, remote: text(remote) !== text(theirs) ? remote : null, agreed: remote };
}
