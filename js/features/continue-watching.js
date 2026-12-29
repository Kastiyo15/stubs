import { countdown } from "../components/finishing.js";
import { popup, thumb, tool } from "../components/dialog.js";
import { ratingOpts } from "../components/ratings.js";
import { toast } from "../components/toast.js";
import { $, esc } from "../core/dom.js";
import { today } from "../core/format.js";
import { libraryDomains, raw } from "../core/library.js";
import { render } from "../core/navigation.js";
import { appState } from "../core/state.js";
import { epProgress, epToggle, fmtSeasons, parseSeasons } from "./progress.js";
import { openDetail } from "./title-details.js";
import { setDates } from "../core/episode-dates.js";
import { episodesOf, hasEpisodes, loadEpisodes } from "../services/episodes.js";
import { saveProgress } from "../services/writes.js";
import { statNote } from "../stats/charts.js";

// TV progress and upcoming episodes
function nextAction(e, pr) {
  if (!hasEpisodes(e)) return "";
  return (
    '<button class="next-ep" data-new="next" data-entry="' +
    esc(e.id) +
    '" title="' +
    (pr?.next
      ? "Mark S" + pr.next.s + " E" + pr.next.e + " watched"
      : pr?.t
        ? "Move to caught up"
        : "Load episodes") +
    '" aria-label="' +
    esc(e.title) +
    " · " +
    (pr?.next ? "Mark next episode watched" : pr?.t ? "Move to caught up" : "Load episodes") +
    '">' +
    (pr?.next ? "✓" : pr?.t ? "✓✓" : "↻") +
    "</button>"
  );
}

let undoTimer;

async function nextEpisode(b) {
  const e = raw().find((x) => x.id === b.dataset.entry);
  if (!e || e.status !== "watching") return;
  const data = episodesOf(e);
  if (!data?.seasons?.length) {
    b.disabled = true;
    try {
      await loadEpisodes(e, true, (msg) => toast(msg));
      render();
      toast("Loaded episodes. Check the next episode before marking it watched.");
    } catch (err) {
      toast(err.message);
      b.disabled = false;
    }
    return;
  }
  const n = epProgress(e, data).next,
    after = structuredClone(e);
  if (n) {
    after.sel = parseSeasons(e.seasons);
    epToggle(
      after,
      data.seasons.find((s) => s.n === n.s),
      n.e,
    );
    after.seasons = fmtSeasons(after.sel);
    delete after.sel;
    setDates(after, n.s, n.e, [today()]);
  } else {
    if (!epProgress(e, data).t) return toast("No aired episodes found. Refresh from Episodes.");
    after.status = "caught";
    after.ongoing = false;
  }
  if (!saveProgress(e.id, after, e.u)) return;
  render();
  const box = $("#undo-box"),
    key = n && n.s + "." + n.e;
  let version = appState.store.entries.find((x) => x.id === e.id).u;
  const valid = () => appState.store.entries.some((x) => x.id === e.id && x.u === version);
  box.hidden = false;
  box.innerHTML =
    "<span>" +
    esc(e.title) +
    (n ? " · S" + n.s + " E" + n.e + " watched" : " · Caught up") +
    "</span>" +
    (n
      ? '<select id="quick-stars" aria-label="Episode rating">' +
        ratingOpts(e.epr[key]) +
        "</select>"
      : "") +
    '<button class="btn sm" id="undo-ep">Undo</button>';
  countdown(box, 15000);
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => (box.hidden = true), 15000);
  if (n)
    $("#quick-stars").onchange = (ev) => {
      if (!valid()) {
        box.hidden = true;
        return toast("This entry has changed. Reopen it.");
      }
      const updated = structuredClone(after);
      if (+ev.target.value) updated.epr[key] = +ev.target.value;
      else delete updated.epr[key];
      if (saveProgress(e.id, updated, version)) {
        version = appState.store.entries.find((x) => x.id === e.id).u;
        render();
      }
    };
  $("#undo-ep").onclick = () => {
    box.hidden = true;
    if (!valid()) return toast("This entry has changed. Reopen it.");
    if (saveProgress(e.id, e, version)) {
      render();
      toast("Change undone.");
    }
  };
}

function caughtUpShows() {
  const shows = [...libraryDomains().tvProgress.values()].map((p) => p.row).filter((e) => e.status === "caught");
  popup("Caught up", shows.length
    ? shows.map((e) => '<button class="tool-row" data-show="' + esc(e.id) + '">' + thumb(e) + "<span>" + esc(e.title) + "<small>Open to resume watching</small></span></button>").join("")
    : statNote("No matching shows yet."));
  tool.querySelectorAll("[data-show]").forEach((b) => (b.onclick = () => {
    tool.close();
    openDetail(b.dataset.show);
  }));
}

export { caughtUpShows, nextAction, nextEpisode };
