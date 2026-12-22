import { opts, popup, thumb, titleRows } from "../components/dialog.js";
import { $, esc } from "../core/dom.js";
import { GM } from "../core/genres.js";
import { wlAll } from "../core/library.js";
import { appState } from "../core/state.js";
import { discoveryQuery, streamQuery, suggestionInfo, unseen } from "../pages/discover.js";
import { chooseServices, loadProviders, regionCode, services } from "../services/streaming.js";

function tonight() {
  const moods = {
    "Light-hearted": "Comedy",
    "Edge of your seat": "Thriller",
    "Something moving": "Drama",
    "Big adventure": "Adventure",
    "Something scary": "Horror",
    "A little romance": "Romance",
  };
  const sv = services();
  popup(
    "Watch Tonight",
    '<div class="two"><label>Pick from<select id="pick-src">' +
      opts([
        ["wl", "My watchlist"],
        ["new", "Discover films"],
      ]) +
      '</select></label><label>Mood<select id="pick-mood">' +
      opts([["", "Surprise me"], ...Object.entries(moods).map(([k, v]) => [v, k])]) +
      '</select></label><label>Time available<select id="pick-time">' +
      opts([
        ["", "Any length"],
        [90, "90 min"],
        [120, "2 hours"],
        [150, "2½ hours"],
      ]) +
      '</select></label><label>Streaming<select id="pick-sv">' +
      opts([
        ["", "Anywhere"],
        ...(sv.length ? [["all", "My subscriptions"]] : []),
        ...sv.map((x) => [x.id, x.name]),
      ]) +
      '</select></label></div><p class="hint">Time limits apply to films with a known runtime. Streaming data from JustWatch for ' +
      esc(regionCode()) +
      '.</p><div class="frow"><button class="btn pri" id="pick-one">Pick for me</button><button class="plink" data-new="services" id="pick-services">Set services</button></div><div id="my-pick"></div>',
  );
  $("#pick-services").onclick = chooseServices;
  const result = $("#my-pick"),
    button = $("#pick-one");
  let last = "";
  if (!wlAll().length) $("#pick-src").value = "new";
  button.onclick = async () => {
    const genre = $("#pick-mood").value,
      time = +$("#pick-time").value,
      service = $("#pick-sv").value,
      choose = sv.filter((x) => service === "all" || String(x.id) === service),
      local = $("#pick-src").value === "wl";
    button.disabled = true;
    result.textContent = "Choosing…";
    try {
      if ((service || !local) && !appState.config.tmdb.trim())
        throw Error("Add a TMDB key in Settings.");
      let items = local
        ? wlAll().filter(
            (e) =>
              (!genre || e.genres.includes(genre)) &&
              (!time || (e.kind === "film" && e.runtime > 0 && e.runtime <= time)),
          )
        : unseen(
            await discoveryQuery("popular", "film", {
              ...streamQuery(choose.map((x) => x.id)),
              ...(genre ? { with_genres: GM[genre] } : {}),
              ...(time ? { "with_runtime.gte": 1, "with_runtime.lte": time } : {}),
            }),
          );
      if (items.length > 1) items = items.filter((x) => x.id !== last);
      while (items.length && result.isConnected) {
        const c = items.splice(Math.floor(Math.random() * items.length), 1)[0];
        if (local && service) {
          if (!c.tmdb) continue;
          const d = await loadProviders(c.kind, c.tmdb);
          if (!choose.some((x) => d.flatrate.includes(x.name))) continue;
        }
        if (!result.isConnected) return;
        last = c.id;
        button.textContent = "Another pick";
        result.innerHTML = local
          ? titleRows([c])
          : '<button class="tool-row" id="pick-info">' +
            thumb(c) +
            "<span>" +
            esc(c.title) +
            "<small>View details</small></span></button>";
        if (!local) $("#pick-info").onclick = () => suggestionInfo(c, tonight);
        return;
      }
      result.textContent = "No matches. Try a different mood, time or service.";
    } catch (e) {
      result.textContent = e.message;
    } finally {
      button.disabled = false;
    }
  };
}

export { tonight };
