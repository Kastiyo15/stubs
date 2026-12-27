import { observeCatalogueArtwork } from "../services/franchise-artwork.js";
import { titleFranchiseMarkup, openLinkedFranchise } from "./franchise-integrations.js";
import { collectionLink } from "../components/collection-links.js";
import { collectionForMovie } from "../services/collections.js";
import { openLinkedCollection } from "./collection-integrations.js";
import { knownLocation, locationText } from "../core/title-location.js";
import { popup, thumb, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { $, esc } from "../core/dom.js";
import { raw } from "../core/library.js";
import { handpickedLists } from "../core/lists.js";
import { render } from "../core/navigation.js";
import { appState, editor, ui } from "../core/state.js";
import { candidateTitle, libraryMatch } from "../core/title-candidates.js";
import { loadProviders, provHtml } from "../services/streaming.js";
import { request } from "../services/discovery-requests.js";
import { detailsFrom } from "../services/tmdb.js";
import { countTo } from "../core/feedback.js";
import { addWl } from "./metadata.js";
import { addToList, newList } from "./list-editor.js";
import { badge, match, profile, rememberChoice } from "./discovery-taste.js";
import { openCandidateLog, openCandidateRecord } from "./candidate-actions.js";

const path = c => (c.kind === "tv" ? "/tv/" : "/movie/") + (c.tmdb || c.id);

function suggestionInfo(input, opts = {}) {
  const c = { ...input, genres: input.genres || [], ov: input.ov || "" };
  const lookup = opts.lookup || (value => libraryMatch(value, raw()));
  const taste = opts.recommendations === false ? null : profile(), known = lookup(c), origin = document.activeElement;
  const connected = !!(c.id && appState.config.tmdb.trim()), allowFeedback = !!c.id && opts.feedback !== false;
  const current = { ...c };
  let meta = {}, collection;
  const label = known && !known.wl ? "Log another viewing" : "Log title";
  const metaLine = () => esc([current.kind === "tv" ? "TV" : "Film", current.year, ...current.genres].filter(Boolean).join(" · "));
  popup(c.title,
    '<div class="tool-row">' + thumb(c) + '<span><span id="suggestion-meta">' + metaLine() +
    '</span><small id="suggestion-location"' + (locationText(current) ? "" : " hidden") + ">"+ esc(locationText(current)) + '</small><small id="suggestion-public">' + (c.va ? "TMDB " + Number(c.va).toFixed(1) : "") +
    '</small></span></div><p id="suggestion-overview"' + (!c.ov ? " hidden" : "") + '>' + esc(c.ov) +
    '</p><div id="match-info"></div><div id="suggestion-collection" hidden></div><div id="suggestion-franchises" class="franchise-member-links" hidden></div><div class="frow suggestion-primary">' +
    (known ? '<button type="button" class="btn" id="disc-view">View in library</button>' :
      '<button type="button" class="btn" id="disc-add">+ Watchlist</button>') +
    '<button type="button" class="btn pri" id="disc-log">' + label + '</button>' +
    (!known || known.wl ? '<button type="button" class="btn" id="disc-watched">+ Watched</button>' : '') +
    '<button type="button" class="btn" id="disc-list">+ List</button>' +
    (opts.repeat ? '<button type="button" class="btn" id="reroll">Another pick</button>' : "") +
    '</div>' + (allowFeedback ?
    '<details class="disc-feedback"><summary>Recommendation feedback</summary><div class="frow">' +
    '<button type="button" class="chip" data-feedback="more">More like this</button>' +
    '<button type="button" class="chip" data-feedback="hide" id="disc-hide">Not interested</button>' +
    '<button type="button" class="chip" data-feedback="watched">Already watched (hide only)</button>' +
    '<button type="button" class="chip" data-feedback="later">Remind me in 7 days</button>' +
    '<button type="button" class="chip" data-feedback="series" hidden>Hide this collection</button></div>' +
    '<p class="hint">Use Log title to record a viewing. Feedback does not change your diary or watchlist.</p></details>' : "") +
    (connected ? '<div class="dsec" id="availability">Checking availability…</div>' : ""));
  const summary = $("#match-info"), availability = $("#availability"), overview = $("#suggestion-overview");
  const live = () => summary.isConnected && tool.open;
  function showCollection() {
    if (!live() || c.kind !== "film") return;
    const slot = $("#suggestion-collection"), ref = collectionForMovie(c.id);
    if (!ref) { slot.replaceChildren(); slot.hidden = true; return; }
    slot.innerHTML = collectionLink(ref);
    slot.hidden = false;
    slot.querySelector("button").onclick = () => {
      tool.close();
      openLinkedCollection(ref.id, { ref, source: origin });
    };
  }
  showCollection();
  function showFranchises() {
    if (!live()) return;
    const slot=$("#suggestion-franchises");
    const markup=titleFranchiseMarkup(candidateTitle(current));
    if (slot.dataset.markup===markup) return;
    slot.dataset.markup=markup;
    slot.innerHTML=markup;
    slot.hidden=!markup;
    observeCatalogueArtwork(slot);
    for(const b of slot.querySelectorAll("[data-open-franchise]")) b.onclick=()=>openLinkedFranchise(b.dataset.openFranchise);
  }
  showFranchises();
  function explain(value) {
    if (!live()) return;
    summary.innerHTML = value ? badge(value) + " " + esc(value.reasons.join(" · ")) +
      '<p class="hint">Estimated from your ratings and feedback, not a predicted star rating.</p>' : "";
  }
  if (taste) explain(c.match || match(c, taste, c.reason || ""));
  function finish(action, extra = {}) {
    tool.close();
    if (opts.remove && action !== "more" && action !== "list") opts.remove(input, extra.parts, action === "add");
    else if (opts.redraw) opts.redraw(action);
    else render();
    if (action === "more") toast("More like this in your next recommendations.");
  }
  $("#disc-add")?.addEventListener("click", () => {
    if (lookup(current)) return toast("Already in your library.");
    if (!(opts.add ? opts.add(current, meta) : addWl(current))) return;
    finish("add"); toast("Added to Watchlist.");
  });
  $("#disc-view")?.addEventListener("click", () => {
    tool.close();
    if (opts.openRecord) return opts.openRecord(current);
    openCandidateRecord(current);
  });
  $("#disc-log").onclick = () => {
    tool.close();
    if (opts.openLog) return opts.openLog(current, meta);
    openCandidateLog(current, meta);
    if (origin?.isConnected && !origin.closest("#tools")) editor.lastFocus = origin;
  };
  $("#disc-watched")?.addEventListener("click", () => {
    tool.close();
    openCandidateLog(current, meta, { watchedOnly: true });
    if (origin?.isConnected && !origin.closest("#tools")) editor.lastFocus = origin;
  });
  $("#disc-list").onclick = (event) => {
    event.stopPropagation();
    const item = {...candidateTitle(current), releaseDate:current.date || current.releaseDate, gids:current.gids, adult:current.adult}, lists = handpickedLists();
    popup("Add to list", lists.map((l,i) => '<button class="tool-row" data-list-choice="' + i + '">' + esc(l.name + (l.franchise ? " · Franchise" : "")) + '</button>').join("") +
      '<button class="btn pri" id="suggestion-new-list">New list</button><button class="btn" id="suggestion-new-franchise">New franchise</button><button class="plink" id="suggestion-back">Back</button>');
    tool.querySelectorAll("[data-list-choice]").forEach(b => b.onclick = () => {
      const target=lists[+b.dataset.listChoice], result = addToList(target.id, item);
      if (result === "added" && target.franchise) {
        const view=ui.view;
        tool.addEventListener("close",()=>{if(ui.view===view) render();},{once:true});
      }
      if (result === "added") toast("Added to list.");
      else if (result === "dup") toast("Already in this list.");
      else if (result !== "failed") toast("Couldn’t add to that list.");
      if (result !== "failed") suggestionInfo(current, opts);
    });
    $("#suggestion-new-list").onclick = () => newList(item);
    $("#suggestion-new-franchise").onclick = () => newList(item,{franchise:true});
    $("#suggestion-back").onclick = () => suggestionInfo(current, opts);
  };
  if (opts.repeat) $("#reroll").onclick = (event) => { event.stopPropagation(); opts.repeat(); };
  tool.querySelectorAll("[data-feedback]").forEach(b => b.onclick = async () => {
    const action = b.dataset.feedback, extra = {};
    if (action === "later") extra.until = Date.now() + 7 * 86400000;
    if (action === "series") {
      if (!collection?.id) return;
      b.disabled = true;
      try {
        const d = await request("/collection/" + collection.id);
        if (!d.parts?.length) throw Error();
        extra.parts = d.parts.map(x => "film" + x.id);
        extra.title = collection.name || c.title;
      } catch { toast("Couldn’t load the collection."); return; }
      finally { b.disabled = false; }
      if (!live() || !b.isConnected) return;
    }
    if (rememberChoice(current, action, extra)) finish(action, extra);
  });
  if (!connected) return;
  loadProviders(c.kind, c.id).then(d => {
    if (live()) availability.innerHTML = provHtml(d);
  }).catch(() => { if (live()) availability.textContent = "Availability unavailable."; });
  const details = request(path(c), { append_to_response: "keywords,credits" });
  details.then(d => {
    if (!live()) return;
    meta = detailsFrom(d, c.kind === "tv");
    Object.assign(current, knownLocation(meta));
    const loc = $("#suggestion-location");
    loc.textContent = locationText(current);
    loc.hidden = !loc.textContent;
    current.genres = meta.genres.length ? meta.genres : c.genres;
    if (Array.isArray(d.genres)) current.gids = d.genres.map(g=>g.id);
    if (typeof d.adult === "boolean") current.adult = d.adult;
    current.date = d.release_date || d.first_air_date || current.date;
    current.po = meta.po || c.po;
    current.year = meta.year || c.year;
    current.ov = String(d.overview || c.ov);
    $("#suggestion-meta").textContent = [current.kind === "tv" ? "TV" : "Film", current.year, ...current.genres].filter(Boolean).join(" · ");
    if (d.vote_average) $("#suggestion-public").textContent = "TMDB " + Number(d.vote_average).toFixed(1);
    overview.textContent = current.ov;
    overview.hidden = !current.ov;
    collection = d.belongs_to_collection;
    showCollection();
    showFranchises();
    const series = tool.querySelector('[data-feedback="series"]');
    if (collection?.id && series) series.hidden = false;
  }).catch(() => {});
  if (!taste) return;
  Promise.all([details, ...taste.seeds.map(e => request(path(e), { append_to_response: "keywords" }).catch(() => ({})))])
    .then(([d,...seeds]) => {
      if (!live()) return;
      const value = match(current, taste, c.reason || "", d, seeds);
      if (!value) return;
      explain(value);
      countTo(summary.querySelector(".match-badge"), c.match?.score, "--panel-time");
    }).catch(() => {});
}
export { suggestionInfo };
