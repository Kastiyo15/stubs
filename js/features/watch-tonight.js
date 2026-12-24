import { discoverPreferences } from "../core/discover-preferences-store.js";
import { discoverPolicy, discoveryPriority, orderDiscoverCandidates } from "../core/discover-preferences.js";
import { tween } from "../core/feedback.js";
import { opts, popup, thumb } from "../components/dialog.js";
import { $, esc } from "../core/dom.js";
import { GM, GT } from "../core/genres.js";
import { candidateFromItem } from "../core/title-candidates.js";
import { nopeSet } from "../core/discovery-feedback.js";
import { wlAll } from "../core/library.js";
import { appState } from "../core/state.js";
import { discoveryQuery, streamQuery, suggestionInfo, unseen } from "../pages/discover.js";
import { chooseServices, loadProviders, regionCode, services } from "../services/streaming.js";
import { match, profile } from "./discovery-taste.js";

function tonight() {
  const sv = services();
  const moods = [
    ["", "Surprise me"],
    ["Comedy", "Funny"],
    ["Drama", "Emotional"],
    ["Action", "Intense"],
    ["Family", "Relaxing"],
    ["Mystery", "Thought-provoking"],
    ["Adventure", "Adventure"],
    ["Thriller", "Thriller"],
    ["Horror", "Scary"],
    ["Romance", "Romantic"],
  ];
  const question = (id, label, options) =>
    `<label>${label}<select id="pick-${id}">${opts(options)}</select></label>`;
  popup(
    "Watch Tonight",
    `<div class="two">
 ${question("mood", "1 · Mood", moods)}
 ${question("time", "2 · Time available", [
   ["", "Any length"],
   [90, "Up to 90 min"],
   [120, "Up to 2 hours"],
   [150, "Up to 2½ hours"],
 ])}
 ${question("sv", "3 · Streaming", [["", "Anywhere"], ...(sv.length ? [["all", "My subscriptions"]] : []), ...sv.map((s) => [s.id, s.name])])}
 ${question("src", "4 · Choose from", [
   ["both", "Watchlist + Discover"],
   ["wl", "My watchlist"],
   ["new", "Discover"],
 ])}
 </div><p class="hint">Time limits use films with known runtimes. Streaming data from JustWatch for ${esc(regionCode())}.</p>
 <div class="frow"><button class="btn pri" id="pick-one">Find three picks</button><button class="plink" data-new="services">Set services</button></div><div id="my-pick" aria-live="polite"></div>`,
  );
  $("#tools [data-new=services]").onclick = (event) => {
    event.stopPropagation();
    chooseServices(tonight);
  };
  const result = $("#my-pick"),
    button = $("#pick-one");
  const connected = !!appState.config.tmdb.trim();
  if (!connected) $("#pick-src").value = "wl";
  else if (!wlAll().length) $("#pick-src").value = "new";
  const taste = profile();
  let version = 0;
  $("#tools .two").onchange = () => {
    version++;
    result.replaceChildren();
    button.disabled = false;
    button.textContent = "Find three picks";
  };
  button.onclick = async () => {
    const run = ++version;
    const active = () => run === version && result.isConnected && result.closest("dialog")?.open;
    const genre = $("#pick-mood").value,
      time = +$("#pick-time").value,
      service = $("#pick-sv").value,
      source = $("#pick-src").value;
    const selected = sv.filter((s) => service === "all" || String(s.id) === service);
    button.disabled = true;
    result.textContent = "Choosing…";
    try {
      if (!connected && (service || source === "new")) throw Error("Add a TMDB key in Settings.");
      const policy = discoverPolicy(discoverPreferences());
      const rank = (rows, fresh = false) =>
        rows
          .map((c) => ({ c, weight: (match(c, taste)?.score ?? 45) + Math.random() * 35 + (fresh ? discoveryPriority(c, policy) * 25 : 0) }))
          .sort((a, b) => b.weight - a.weight)
          .map((x) => x.c);
      const local = async () => {
        if (source === "new") return [];
        const hidden = nopeSet();
        const pool = rank(
          wlAll().filter(
            (c) =>
              !hidden.has(c.kind + c.tmdb) &&
              (!genre || c.genres.includes(genre)) &&
              (!time || (c.kind === "film" && c.runtime > 0 && c.runtime <= time)),
          ),
        );
        if (!service) return pool.slice(0, 3);
        const found = [];
        for (let i = 0; i < pool.length; i += 3) {
          if (!active() || found.length >= 3) break;
          result.textContent =
            "Checking subscriptions… " + Math.min(i + 3, pool.length) + " / " + pool.length;
          await Promise.all(
            pool.slice(i, i + 3).map(async (c) => {
              if (!c.tmdb) return;
              const data = await loadProviders(c.kind, c.tmdb).catch(() => null);
              if (data && selected.some((s) => data.flatrate.includes(s.name))) found.push(c);
            }),
          );
        }
        return found;
      };
      const discover = async (kind) => {
        const ids = kind === "film" ? GM : GT;
        if (source === "wl" || !connected || (genre && !ids[genre]) || (time && kind === "tv"))
          return [];
        return orderDiscoverCandidates(unseen(
          await discoveryQuery("popular", kind, {
            ...streamQuery(selected.map((s) => s.id)),
            ...(genre ? { with_genres: ids[genre] } : {}),
            ...(time ? { "with_runtime.gte": 1, "with_runtime.lte": time } : {}),
          }, 1, policy),
        ), policy);
      };
      const jobs = await Promise.allSettled([local(), discover("film"), discover("tv")]);
      if (!active()) return;
      const [saved, films, tv] = jobs.map((j) => j.value || []);
      const fresh = rank([...films, ...tv], true);
      const rows = [
        ...saved.slice(0, 1),
        ...fresh.slice(0, 1),
        ...saved.slice(1),
        ...fresh.slice(1),
      ].slice(0, 3);
      if (!rows.length)
        throw Error(
          jobs.some((j) => j.status === "rejected")
            ? "Couldn’t reach TMDB. Try again."
            : "No matches found. Try another mood, time, service or Discover preference.",
        );
      const paint = (choices, previous) => {
        result.innerHTML =
          choices
            .map((c, i) =>
              `<button class="tool-row" data-pick="${i}">${thumb(c)}<span>${esc(c.title)}<small>${c.wl ? "Watchlist" : "Discover"} · ${c.kind === "tv" ? "TV" : "Film"} · ${esc(c.year || "")}</small></span></button>`,
            )
            .join("") +
          (choices.length > 1 ? '<button class="btn pri sm" id="decide">Pick for me</button>' : "");
        result.querySelectorAll(".tool-row").forEach((row, i) => {
          const y = previous ? previous.top - row.getBoundingClientRect().top : 8;
          tween(
            row,
            [
              { opacity: previous ? 1 : 0.35, translate: "0 " + y + "px", scale: ".97" },
              { opacity: 1, translate: "0 0", scale: "1" },
            ],
            "--card-time",
            i * 55,
          );
          if (previous) {
            row.focus({ preventScroll: true });
            row.classList.add("tonight-winner");
          }
        });
        result
          .querySelectorAll("[data-pick]")
          .forEach((b) => (b.onclick = () => suggestionInfo(choices[b.dataset.pick].wl ? candidateFromItem(choices[b.dataset.pick]) : choices[b.dataset.pick], { repeat: tonight, redraw: tonight })));
        if ($("#decide"))
          $("#decide").onclick = () => {
            const winner = Math.floor(Math.random() * choices.length);
            paint(
              [choices[winner]],
              result.querySelectorAll(".tool-row")[winner].getBoundingClientRect(),
            );
          };
      };
      paint(rows);
      button.textContent = "Try another selection";
    } catch (error) {
      if (active()) result.textContent = error.message;
    } finally {
      if (active()) button.disabled = false;
    }
  };
}
export { tonight };
