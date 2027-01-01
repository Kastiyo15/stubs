// Keeps the badges friends see up to date. They are worked out here, from what this
// person shares and nothing else, and only sent while badges are shared.
import { earnedBadges, plainBadges, shareableFranchise, shareableRows, workOutBadges } from "../core/badges.js";
import { filterFranchises } from "../core/franchise-model.js";
import { trackedFranchises } from "../core/franchise-library.js";
import { libraryRows } from "../core/library.js";
import { levelOf } from "../core/profile.js";
import { appState } from "../core/state.js";
import { readBadgeChoices, saveBadges } from "../services/profile.js";
import { episodesOf } from "../services/episodes.js";

export function sharedBadges(choices, library = libraryRows()) {
  const from = choices.shared_from || "", rows = shareableRows(library, from);
  const franchises = trackedFranchises(rows).filter((l) => shareableFranchise(l, choices));
  return plainBadges(earnedBadges(workOutBadges(rows, from ? () => null : episodesOf, filterFranchises(franchises, rows))))
    .map((b) => (from && b.date < from ? { ...b, date: "" } : b));
}
const same = (a, b) => JSON.stringify(plainBadges(a)) === JSON.stringify(plainBadges(b));
const listMark = () => (appState.store.lists || []).map((l) => l.id + ":" + l.u).join();
let sentRows = null, sentLists = "", working = null, again = false;
async function send() {
  const rows = libraryRows(), lists = listMark();
  // The choices can change while this is worked out, so try once more with the new ones.
  for (let n = 0; n < 2; n++) {
    const choices = await readBadgeChoices();
    if (!choices || levelOf(choices.sharing, "badges") === "me") break;
    const earned = sharedBadges(choices, rows);
    if (same(earned, choices.badges) || (await saveBadges(earned, choices))) break;
  }
  sentRows = rows;
  sentLists = lists;
}
// After a sync, and after a sharing choice. A failure is tried again at the next sync.
export function shareBadges(always = false) {
  if (working) { again ||= always || sentRows !== libraryRows(); return working; }
  if (!always && sentRows === libraryRows() && sentLists === listMark()) return Promise.resolve();
  working = send().catch(() => { sentRows = null; }).finally(() => { working = null; });
  return working.then(() => { if (again) { again = false; return shareBadges(true); } });
}
