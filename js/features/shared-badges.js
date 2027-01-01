// Keeps the badges and level friends see up to date. They are worked out here, from what
// this person shares and nothing else, and only sent while they are shared.
import { earnedBadges, plainBadges, shareableFranchise, shareableRows, workOutBadges } from "../core/badges.js";
import { filterFranchises } from "../core/franchise-model.js";
import { trackedFranchises } from "../core/franchise-library.js";
import { sharedXp } from "../core/levels.js";
import { libraryRows } from "../core/library.js";
import { levelOf } from "../core/profile.js";
import { appState } from "../core/state.js";
import { readBadgeChoices, saveBadges, saveLevel } from "../services/profile.js";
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
// Both are true once there is nothing left to send, and false when the choices have changed.
async function sendBadges(choices, rows) {
  if (levelOf(choices.sharing, "badges") === "me") return true;
  const earned = sharedBadges(choices, rows);
  return same(earned, choices.badges) || saveBadges(earned, choices);
}
async function sendLevel(choices, rows) {
  if (levelOf(choices.sharing, "level") === "me") return true;
  const now = sharedXp(rows, choices.shared_from);
  return ["total", "month", "gained"].every((k) => now[k] === choices.xp?.[k]) || saveLevel(now, choices);
}
async function send() {
  const rows = libraryRows(), lists = listMark();
  // The choices can change while this is worked out, so try once more with the new ones.
  for (let n = 0; n < 2; n++) {
    const choices = await readBadgeChoices();
    if (!choices) break;
    const done = [await sendBadges(choices, rows), await sendLevel(choices, rows)];
    if (done.every(Boolean)) break;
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
