import { countdown } from "../components/finishing.js";
import { popup, thumb, tool } from "../components/dialog.js";
import { ratingOpts } from "../components/ratings.js";
import { toast } from "../components/toast.js";
import { $, esc } from "../core/dom.js";
import { fmtDate, today } from "../core/format.js";
import { all, keyer, raw } from "../core/library.js";
import { render } from "../core/navigation.js";
import { appState } from "../core/state.js";
import { okDate } from "../core/validation.js";
import { epProgress, epToggle, fmtSeasons, parseSeasons } from "./progress.js";
import { openDetail } from "./title-details.js";
import { epsCached, loadEps } from "../services/omdb.js";
import { tmdb } from "../services/tmdb.js";
import { saveEntry } from "../services/writes.js";
import { statNote } from "../stats/charts.js";

// TV progress and upcoming episodes
function nextAction(e, pr) {
  if (!e.imdb) return "";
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
  const data = epsCached(e.imdb);
  if (!data?.seasons?.length) {
    if (!appState.config.omdb.trim())
      return toast("Add your OMDb key in Settings to load episodes.");
    b.disabled = true;
    try {
      await loadEps(e.imdb, e.ns, true, (msg) => toast(msg));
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
  } else {
    if (!epProgress(e, data).t) return toast("No aired episodes found. Refresh from Episodes.");
    after.status = "caught";
    after.ongoing = false;
  }
  if (!saveEntry(after)) return;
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
      if (saveEntry(updated)) {
        version = appState.store.entries.find((x) => x.id === e.id).u;
        render();
      }
    };
  $("#undo-ep").onclick = () => {
    box.hidden = true;
    if (!valid()) return toast("This entry has changed. Reopen it.");
    if (saveEntry(e)) {
      render();
      toast("Change undone.");
    }
  };
}

async function calendarShows(caught) {
  const a = all().filter((e) => e.kind === "tv"),
    kf = keyer(a),
    latest = new Map();
  a.sort((a, b) => a.watched.localeCompare(b.watched)).forEach((e) => latest.set(kf(e), e));
  const shows = [...latest.values()].filter(
    (e) => e.status === "caught" || (!caught && e.status === "watching"),
  );
  popup(caught ? "Caught up" : "Upcoming episodes", '<div id="releases"></div>');
  const box = $("#releases"),
    rows = [];
  box.onclick = (ev) => {
    const b = ev.target.closest("[data-show]");
    if (!b) return;
    tool.close();
    openDetail(b.dataset.show);
  };
  const draw = (pending) => {
    const sorted = rows.slice().sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
    box.innerHTML =
      (caught
        ? ""
        : statNote(
            "Next scheduled episode per active show, using TMDB air dates. " +
              (pending ? "Checking " + (shows.length - rows.length) + " more…" : ""),
          )) +
      (shows.length
        ? sorted
            .map(
              ({ e, text }) =>
                '<button class="tool-row" data-show="' +
                esc(e.id) +
                '">' +
                thumb(e) +
                "<span>" +
                esc(e.title) +
                "<small>" +
                esc(text) +
                "</small></span></button>",
            )
            .join("")
        : statNote("No matching shows yet."));
  };
  for (const e of shows) {
    if (!box.isConnected || !tool.open) return;
    if (caught) {
      rows.push({ e, text: "Open to resume watching" });
      continue;
    }
    draw(true);
    let text = "Link this show to TMDB",
      date = "";
    if (e.tmdb && appState.config.tmdb.trim()) {
      try {
        const key = "stubs:air:" + e.tmdb;
        let v;
        try {
          v = JSON.parse(localStorage.getItem(key));
        } catch {}
        if (!v || Date.now() - v.at > 6 * 3600000) {
          const d = await tmdb("/tv/" + e.tmdb, {});
          v = { at: Date.now(), next: d.next_episode_to_air, last: d.last_episode_to_air };
          try {
            localStorage.setItem(key, JSON.stringify(v));
          } catch {}
        }
        const x = v.next;
        date = okDate(x?.air_date);
        text =
          date && date >= today()
            ? (date === today() ? "Today" : fmtDate(date)) +
              " · S" +
              x.season_number +
              " E" +
              x.episode_number
            : "No upcoming date announced";
        if (!date && v.last?.air_date) text += " · Last aired " + fmtDate(v.last.air_date);
      } catch {
        text = "Couldn’t check this show";
      }
    } else if (!appState.config.tmdb.trim()) text = "Add a TMDB key in Settings";
    rows.push({ e, text, date });
  }
  draw(false);
}

export { calendarShows, nextAction, nextEpisode };
