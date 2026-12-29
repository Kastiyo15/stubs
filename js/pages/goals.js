// The Goals tab in Stats, and the goals on Home.
import { popup, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { GENRES } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { today } from "../core/format.js";
import { availableFranchises } from "../core/franchise-library.js";
import { periodName } from "../core/goals.js";
import { deleteGoal, goalViews, readGoals, saveGoal } from "../services/goals.js";
import { statNote } from "../stats/charts.js";

const num = (n) => n.toLocaleString("en-GB"), plural = (n, one, many = one + "s") => num(n) + " " + (n === 1 ? one : many);
const good = (t) => '<span class="goal-ok">' + t + "</span>", late = (t) => '<span class="goal-late">' + t + "</span>";
function paceHtml(v) {
  if (v.state === "missing") return "This franchise isn’t in your library any more.";
  if (v.state === "reached") return good("Reached") + (v.upcoming ? " · " + v.upcoming + " still to come out" : "");
  if (v.g.franchise) return v.next ? "Next: " + (v.next.id ? '<button type="button" class="plink" data-detail="' + esc(v.next.id) + '">' + esc(v.next.title) + "</button>" : esc(v.next.title)) : "Nothing out yet";
  if (v.state === "ended") return "Finished " + num(Math.ceil(v.target - v.done)) + " short";
  if (v.state === "waiting") return "Starts " + (v.starts === 1 ? "tomorrow" : "in " + plural(v.starts, "day"));
  const left = v.left === 1 ? "last day" : v.left + " days left";
  if (v.behind) return late(num(v.behind) + " behind") + " · " + (v.left <= 7 ? num(Math.ceil(v.target - v.done)) + " to go, " + left : "about " + num(v.aWeek) + " a week to finish");
  return good(v.ahead ? num(v.ahead) + " ahead" : "On track") + " · " + left;
}
function card(v, home) {
  const share = v.target ? Math.min(100, 100 * v.done / v.target) : 0;
  return '<li class="panel goal' + (v.state === "reached" ? " reached" : "") + '"><div class="goal-top"><div><h3>' + esc(v.title) + "</h3><small>" + esc(v.sub) + "</small></div>" +
    (home ? "" : '<button type="button" class="btn sm" data-goal="edit" data-id="' + esc(v.g.id) + '" aria-label="' + esc("Change goal: " + v.title) + '">Change</button>') + "</div>" +
    '<p class="goal-n"><b>' + num(v.done) + "</b> of " + num(v.target) + '</p><div class="goal-track" role="progressbar" aria-label="' + esc(v.title) + '" aria-valuemin="0" aria-valuemax="' + v.target + '" aria-valuenow="' + Math.min(v.done, v.target) + '"><b style="width:' + share.toFixed(1) + '%"></b>' +
    (v.at ? '<i style="left:' + (100 * v.at).toFixed(1) + '%"></i>' : "") + '</div><p class="goal-pace">' + paceHtml(v) + "</p>" + (v.unknown && !home ? '<p class="note">' + plural(v.unknown, "viewing") + " left out, with no length saved.</p>" : "") + "</li>";
}
const cards = (views, home = false) => '<ul class="goals">' + views.map((v) => card(v, home)).join("") + "</ul>";

export function goalsHtml() {
  const views = goalViews().reverse(), now = views.filter((v) => !v.over), past = views.filter((v) => v.over);
  return (now.length ? cards(now) : '<div class="empty"><h3>' + (past.length ? "No current goals" : "No goals yet") + '</h3><p>Try 100 films this year, 30 episodes this month, or finishing a franchise.</p><button type="button" class="btn pri" data-goal="new">Set a goal</button></div>') +
    (now.some((v) => v.at) ? '<p class="note">The gold line is where an even pace would have you today.</p>' : "") +
    (past.length ? '<details class="goal-past"' + ($("#stats .goal-past")?.open ? " open" : "") + "><summary>Past goals · " + past.length + "</summary>" + cards(past) + "</details>" : "") +
    '<details class="cloud-advanced"><summary>What counts</summary><p class="note">Goals count from the dates in your diary. A film counts once, even if you’d seen it before, unless you choose to count rewatches. A show counts when it’s finished, by the date on its entry. Episodes count when you’ve given them a date. Hours add up every viewing, and episodes need their list loaded on this device.</p></details>' +
    '<p class="note">Only you see your goals. Doing it with friends? <a class="plink" href="#/friends/challenges">See challenges</a></p>';
}
// Goals under way, for Home. Reached ones stay until the year or month is over.
export function homeGoals() {
  const views = goalViews().reverse().filter((v) => !v.over && v.state !== "waiting" && v.state !== "missing" && !(v.g.franchise && v.state === "reached"));
  if (!views.length) return null;
  const node = document.createElement("section");
  node.className = "home-section";
  node.innerHTML = '<div class="home-head"><h2>Goals</h2></div>' + cards(views.slice(0, 3), true);
  return node;
}

/* ---------- the form ---------- */
const field = (id, label, control) => '<div class="f" id="goal-for-' + id + '"><label for="goal-' + id + '">' + label + "</label>" + control + "</div>";
const select = (id, options, on = "") => '<select id="goal-' + id + '">' + options.map(([v, t]) => '<option value="' + esc(v) + '"' + (v === on ? " selected" : "") + ">" + esc(t) + "</option>").join("") + "</select>";
// This, the next and every, plus whatever an older goal already uses.
function periods(now, kept) {
  const y = +now.slice(0, 4), m = +now.slice(5, 7), month = (n) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const list = [["year:" + y, "This year, " + y], ["year:" + (y + 1), "Next year, " + (y + 1)], ["year:", "Every year"], ["month:" + month(0), "This month, " + periodName(month(0), now)], ["month:" + month(1), "Next month, " + periodName(month(1), now)], ["month:", "Every month"]];
  return kept && !list.some(([v]) => v === kept) ? [[kept, periodName(kept.split(":")[1], now)], ...list] : list;
}
function openGoal(goal, changed) {
  const now = today(), kept = goal && goal.span ? goal.span + ":" + goal.of : "", id = goal?.id || crypto.randomUUID();
  const lists = availableFranchises().map((l) => [l.id, l.name]).sort((a, b) => a[1].localeCompare(b[1], "en-GB", { sensitivity: "base", numeric: true }));
  if (goal?.franchise && !lists.some(([v]) => v === goal.franchise)) lists.unshift([goal.franchise, goal.name || "Missing franchise"]);
  // In December, next year is the likelier year to be planning.
  const first = kept || "year:" + (+now.slice(0, 4) + (now.slice(5, 7) === "12" ? 1 : 0));
  popup(goal ? "Change goal" : "New goal", '<form id="goal-form">' + field("count", "What to count", select("count", [["film", "Films"], ["tv", "Shows finished"], ["episode", "Episodes"], ["hour", "Hours watched"], ...(lists.length ? [["franchise", "Finish a franchise"]] : [])], goal?.count)) +
    '<div class="two" id="goal-amount">' + field("target", "How many", '<input type="number" id="goal-target" min="1" max="99999" step="1" inputmode="numeric" value="' + (goal?.target || 50) + '">') + field("genre", "Genre", select("genre", [["", "Any genre"], ...GENRES.map((g) => [g, g])], goal?.genre)) + "</div>" +
    field("when", "When", select("when", periods(now, kept), first)) + field("franchise", "Franchise", select("franchise", lists, goal?.franchise)) +
    '<label class="switch" id="goal-for-again"><span>Count rewatches</span><input type="checkbox" id="goal-again"' + (goal?.again ? " checked" : "") + '></label><p class="note" id="goal-say"></p><p class="note err" id="goal-error" role="alert"></p>' +
    '<div class="cloud-actions"><button type="submit" class="btn pri">' + (goal ? "Save" : "Set goal") + "</button>" + (goal ? ' <button type="button" class="btn danger" id="goal-delete">Delete</button>' : "") + "</div></form>");
  const get = (k) => tool.querySelector("#goal-" + k), says = { film: "", tv: "A show counts when it’s finished.", episode: "Only episodes with a date count.", hour: "Adds up every film and dated episode, rewatches included.", franchise: "Counts everything that’s out, with no end date." };
  const fit = () => {
    const count = get("count").value, franchise = count === "franchise";
    get("amount").hidden = get("for-when").hidden = franchise;
    get("for-franchise").hidden = !franchise;
    get("for-again").hidden = count !== "film" && count !== "episode";
    get("say").textContent = says[count];
  };
  get("count").onchange = fit;
  fit();
  get("count").focus();
  tool.querySelector("form").onsubmit = (ev) => {
    ev.preventDefault();
    const count = get("count").value, target = Number(get("target").value), [span, of] = get("when").value.split(":");
    if (count !== "franchise" && !(Number.isInteger(target) && target >= 1 && target <= 99999)) { get("error").textContent = "Enter a whole number from 1 to 99,999."; return get("target").focus(); }
    const next = count === "franchise" ? { id, count, franchise: get("franchise").value, name: get("franchise").selectedOptions[0]?.textContent, made: goal?.made || Date.now() }
      : { id, count, target, span, of, genre: get("genre").value, again: get("again").checked, made: goal?.made || Date.now() };
    if (!saveGoal(next)) { get("error").textContent = "Couldn’t save. This browser’s storage may be full."; return; }
    tool.close();
    toast(goal ? "Goal saved." : "Goal set.");
    changed();
  };
  if (goal) get("delete").onclick = () => {
    popup("Delete this goal?", statNote("Your diary doesn’t change.") + '<div class="cloud-actions"><button type="button" class="btn danger" id="goal-yes">Delete</button> <button type="button" class="btn" id="goal-no">Cancel</button></div>');
    tool.querySelector("#goal-no").onclick = () => openGoal(goal, changed);
    tool.querySelector("#goal-yes").onclick = () => { if (!deleteGoal(goal.id)) return toast("Couldn’t save. This browser’s storage may be full."); tool.close(); toast("Goal deleted."); changed(); };
  };
}
export function handleGoals(t, changed) {
  if (!t.dataset.goal) return false;
  if (t.dataset.goal === "new") openGoal(null, changed);
  else { const goal = readGoals().find((g) => g.id === t.dataset.id); if (goal) openGoal(goal, changed); else changed(); }
  return true;
}
