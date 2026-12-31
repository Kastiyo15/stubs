// Goals are a preference, so they follow the account but are never part of what
// friends can see.
import { availableFranchises } from "../core/franchise-library.js";
import { franchiseProgressFor } from "../core/franchise-model.js";
import { today } from "../core/format.js";
import { countGoal, goalOver, goalPace, goalRange, goalRate, goalTitle, goalTrail, normGoals, periodName } from "../core/goals.js";
import { raw } from "../core/library.js";
import { readPreference, writePreference } from "../core/preference-store.js";
import { episodesOf } from "./episodes.js";
import { schedule } from "./sync.js";

export const readGoals = () => normGoals(readPreference("goals", []));
function write(list) {
  if (!writePreference("goals", list)) return false;
  schedule();
  return true;
}
export const saveGoal = (goal) => write(normGoals([...readGoals().filter((g) => g.id !== goal.id), goal]));
export const deleteGoal = (id) => write(readGoals().filter((g) => g.id !== id));

// The extra detail behind the goal shown large in Stats.
export function goalDetail(v, now = today()) {
  if (v.g.count === "franchise") return null;
  const range = goalRange(v.g, now);
  return { range, name: periodName(range.of, now), rate: goalRate(v.g, range), trail: goalTrail(v.g, range, raw(), episodesOf, now) };
}

// Everything a card shows, for goals that share one look through the library.
export function goalViews(goals = readGoals(), now = today()) {
  if (!goals.length) return [];
  const rows = raw(), franchises = goals.some((g) => g.franchise) ? new Map(availableFranchises(rows).map((l) => [l.id, l])) : null;
  return goals.map((g) => {
    if (g.count === "franchise") {
      const list = franchises.get(g.franchise), p = list && franchiseProgressFor(list, rows);
      const goal = list ? { ...g, name: list.name } : g;
      return { g: goal, title: goalTitle(goal, now), sub: "Franchise · no end date", done: p?.completed || 0, target: p?.total || 0, next: p?.next || null, upcoming: p?.upcoming || 0, missing: !list,
        state: !list ? "missing" : p.total && p.completed >= p.total ? "reached" : "open", at: null, over: false };
    }
    const range = goalRange(g, now), { done, unknown } = countGoal(g, range, rows, episodesOf), over = goalOver(g, now);
    const sub = [g.of ? (g.span === "year" ? "Year" : "Month") : "Every " + g.span + " · " + periodName(range.of, now), g.genre, g.again && "Rewatches count"].filter(Boolean).join(" · ");
    return { g, title: goalTitle(g, now), sub, done, unknown, target: g.target, over, ...goalPace(g, range, done, now) };
  });
}
