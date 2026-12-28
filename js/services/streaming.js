import { popup, tool } from "../components/dialog.js";
import { $, esc } from "../core/dom.js";
import { cleanName } from "../core/format.js";
import { readPref, writePref } from "../core/preferences.js";
import { appState, editor, ui } from "../core/state.js";
import { renderDiscover } from "../pages/discover.js";
import { tmdb } from "./tmdb.js";
import { statNote } from "../stats/charts.js";
import { canLookUp, lookupHelp } from "./film-access.js";

/* ---------- where to watch ---------- */
function regionCode() {
  return /^[A-Za-z]{2}$/.test(appState.config.region || "")
    ? appState.config.region.toUpperCase()
    : "GB";
}

async function loadProviders(kind, id) {
  const rg = regionCode(),
    ck = "stubs:prov:" + rg + ":" + kind + id;
  try {
    const c = JSON.parse(localStorage.getItem(ck) || "null");
    if (c && Date.now() - c.t < 3 * 864e5) return c.d;
  } catch (e) {}
  const j = await tmdb("/" + (kind === "tv" ? "tv" : "movie") + "/" + id + "/watch/providers", {});
  const r = (j.results || {})[rg] || {},
    nm = (a) => (Array.isArray(a) ? a : []).map((x) => cleanName(x.provider_name)).filter(Boolean);
  const d = {
    rg: rg,
    link: /^https:\/\/www\.themoviedb\.org\//.test(r.link || "") ? r.link : "",
    flatrate: nm(r.flatrate),
    free: nm(r.free).concat(nm(r.ads)),
    rent: nm(r.rent),
    buy: nm(r.buy),
  };
  try {
    localStorage.setItem(ck, JSON.stringify({ t: Date.now(), d: d }));
  } catch (e) {}
  return d;
}

function provHtml(d) {
  const row = (l, a) =>
    a.length ? '<div class="dr"><span>' + l + "</span><p>" + esc(a.join(", ")) + "</p></div>" : "";
  const body = row("Stream", d.flatrate) + row("Free", d.free) + row("Rent", d.rent) + row("Buy", d.buy);
  return (
    '<span class="lab">Where to watch (' +
    esc(d.rg) +
    ")</span>" +
    (body ||
      '<p class="hint">No streaming, rental or purchase options listed for ' + esc(d.rg) + ".</p>") +
    '<p class="hint">Data from JustWatch via TMDB.' +
    (d.link
      ? ' <a href="' + esc(d.link) + '" target="_blank" rel="noopener noreferrer">More options</a>'
      : "") +
    "</p>"
  );
}

async function showProviders(e) {
  const box = $("#d-prov");
  if (!box) return;
  box.innerHTML = '<span class="lab">Where to watch</span><p class="hint loading">Checking…</p>';
  try {
    const d = await loadProviders(e.kind, e.tmdb);
    if (!box.isConnected || editor.sheetKind !== "detail" || editor.detail !== e) return;
    box.innerHTML = provHtml(d);
  } catch (err) {
    if (box.isConnected && editor.sheetKind === "detail" && editor.detail === e)
      box.innerHTML =
        '<span class="lab">Where to watch</span><p class="hint err">' +
        esc((err && err.message) || "Couldn’t load.") +
        "</p>";
  }
}

const streamKey = () => "services-" + regionCode();

const services = () => readPref(streamKey(), []);

async function chooseServices(onSaved) {
  const region = regionCode();
  popup("Streaming services", '<div id="service-list">Loading services for ' + esc(region) + "…</div>");
  const box = $("#service-list");
  try {
    if (!canLookUp()) throw Error(lookupHelp("see services"));
    const responses = await Promise.all(
      ["movie", "tv"].map((k) => tmdb("/watch/providers/" + k, { watch_region: region })),
    );
    if (!box.isConnected) return;
    const list = [
      ...new Map(
        responses
          .flatMap((r) => r.results || [])
          .map((x) => [x.provider_id, { id: x.provider_id, name: x.provider_name }]),
      ).values(),
    ];
    if (!list.length) throw Error("No services listed for this region.");
    box.innerHTML =
      statNote("Choose your subscriptions for " + region + ". Availability from JustWatch via TMDB.") +
      '<div class="preview-rows">' +
      list
        .map(
          (x, i) =>
            '<label class="tool-row"><input type="checkbox" data-service="' +
            i +
            '" ' +
            (services().some((v) => v.id === x.id) ? "checked" : "") +
            ">" +
            esc(x.name) +
            "</label>",
        )
        .join("") +
      '</div><button class="btn pri" id="store-services">Save services</button>';
    $("#store-services").onclick = () => {
      if (
        writePref(
          streamKey(),
          [...box.querySelectorAll("input:checked")].map((n) => list[n.dataset.service]),
        )
      ) {
        if (ui.view === "discover") renderDiscover();
        if (typeof onSaved === "function") onSaved();
        else tool.close();
      }
    };
  } catch (e) {
    box.textContent = e.message;
  }
}

export { chooseServices, loadProviders, provHtml, regionCode, services, showProviders };
