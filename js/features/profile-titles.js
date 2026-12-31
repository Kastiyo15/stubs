// The Diary and the Films and TV tabs of a profile. The page says where the rows
// come from; this keeps the choices and asks for more as it is needed.
import { diaryAside, diaryRows, posters, titleTools } from "../components/profile-page.js";
import { marks } from "../components/profile-view.js";
import { toast } from "../components/toast.js";
import { esc } from "../core/dom.js";
import { titleFilter } from "../core/profile-titles.js";

export const freshChoices = () => ({ kind: "", year: "", stars: "", unseen: false, sort: "newest" });
// read(filter, skip) resolves to { total, rows }. stats() may still be on its way.
// opts() goes to the rows, asked for each time because the library may have changed. Returns draw(), for when either has changed.
export function mountTitles(box, { part, choices, read, stats, unseen = false, opts = () => ({}) }) {
  let rows = null, total = 0, note = "", turn = 0, busy = false;
  const diary = part === "diary";
  box.innerHTML = '<div class="pro-browse' + (diary ? " with-aside" : "") + '"><div><div class="pro-tool-slot"></div><div class="pro-found" aria-live="polite"></div></div>' + (diary ? '<div class="pro-aside-slot"></div>' : "") + "</div>";
  const at = (name) => box.querySelector("." + name), put = (el, html) => { if (el && el.drawn !== html) el.innerHTML = el.drawn = html; };
  const filtered = () => choices.kind || choices.year || choices.stars || choices.unseen;
  const draw = () => {
    if (!box.isConnected || !at("pro-found")) return;
    const tools = at("pro-tool-slot"), had = tools.contains(document.activeElement) ? document.activeElement : null, key = had?.dataset.pick ? '[data-pick="' + had.dataset.pick + '"]' : had?.dataset.chip ? '[data-chip="' + had.dataset.chip + '"][data-value="' + had.dataset.value + '"]' : "";
    put(tools, titleTools(part, choices, stats(), unseen));
    if (key && had !== document.activeElement) tools.querySelector(key)?.focus({ preventScroll: true });
    if (diary) put(at("pro-aside-slot"), diaryAside(stats()));
    put(at("pro-found"), !rows ? '<p class="hint" role="status">' + (note ? esc(note) : "Loading…") + "</p>" + (note ? '<button type="button" class="btn sm" data-again="1">Try again</button>' : "")
      : (filtered() ? '<p class="pro-total">' + total.toLocaleString() + (total === 1 ? " match" : " matches") + "</p>" : "") +
        (!rows.length ? '<p class="hint">' + (filtered() ? "Nothing matches those choices." : "Nothing here yet.") + "</p>" : diary ? diaryRows(rows, choices, opts()) : posters(rows, opts().open, marks, " dense")) +
        (rows.length < total ? '<button type="button" class="btn sm profile-more" data-again="more">Show more</button>' : ""));
    box.toggleAttribute("aria-busy", busy);
  };
  const ask = async (more) => {
    const mine = ++turn, skip = more && rows ? rows.length : 0;
    busy = true;
    draw();
    try {
      const found = await read(titleFilter(choices), skip);
      if (mine !== turn) return;
      rows = skip ? rows.concat(found.rows) : found.rows;
      total = found.total;
      note = "";
    } catch (e) { if (mine !== turn) return; rows = skip ? rows : null; note = e.message; if (skip) toast(note); }
    busy = false;
    draw();
    if (skip && !note) at("pro-found")?.querySelectorAll(diary ? ".pro-row" : ".pro-posters > li")[skip]?.querySelector("button")?.focus({ preventScroll: true });
  };
  box.onclick = (ev) => {
    const chip = ev.target.closest("[data-chip]"), again = ev.target.closest("[data-again]");
    if (again) { again.disabled = true; return void ask(again.dataset.again === "more"); }
    if (!chip) return;
    if (chip.dataset.chip === "unseen") choices.unseen = !choices.unseen; else choices.kind = chip.dataset.value;
    void ask();
  };
  box.onchange = (ev) => {
    const pick = ev.target.dataset.pick;
    if (pick) { choices[pick] = ev.target.value; void ask(); }
  };
  void ask();
  return { draw, again: ask };
}
