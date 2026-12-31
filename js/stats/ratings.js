import { popup } from "../components/dialog.js";
import { comparisonPair, comparisonGroup, comparisonSummary, comparisonPoints, signedDifference } from "./score-comparison.js";
import { IMG } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { ui } from "../core/state.js";
import { cachedScore, requestScore, scorePath } from "../services/scores.js";
import { statNote, statPct } from "./charts.js";
import { canLookUp, lookupHelp, lookupPause } from "../services/film-access.js";
import { aside, cap, filter, h2, num, openTitle, part, placeLabels, plural, poster, roomAbove, say, score, signed, starWords, tab, words } from "./kit.js";

/* ---------- your own ratings ---------- */
export function comfortZone(bins, over = false) {
  const top = Math.max(...bins), at = bins.lastIndexOf(top), rating = (at + 1) / 2, tied = bins.findIndex((n, i) => n === top && i !== at), total = bins.reduce((a, b) => a + b, 0);
  const name = rating % 1 && rating > 1 ? starWords(rating).replace(/ stars$/, "") : starWords(rating);
  return { rating, top, tied: tied < 0 ? 0 : (tied + 1) / 2, headline: total < 5 ? "Your ratings so far" : cap(name) + (over ? " was" : " is") + " your comfort zone." };
}
function spreadPart(rated, titles) {
  const bins = Array(10).fill(0);
  for (const e of rated) bins[Math.round(e.rating * 2) - 1]++;
  const { rating, top, tied, headline } = comfortZone(bins, ui.year !== "all"), low = [...rated].sort((a, b) => a.rating - b.rating)[0], left = titles - rated.length;
  const lowBin = Math.round(low.rating * 2) - 1, showLow = low.po && rated.length > 1 && bins[lowBin] / top <= 0.2;
  const bars = bins.map((n, i) => {
    const stars = (i + 1) / 2, about = plural(n, "title") + " at " + stars + (stars === 1 ? " star" : " stars");
    const inner = (showLow && i === lowBin ? poster(low) : "") + "<b>" + (n ? num(n) : "") + '</b><i class="sx-grow" style="--shade:' + (0.38 + 0.62 * (stars / 5) ** 1.6).toFixed(2) + ";height:" + (n ? "calc((100% - var(--room)) * " + (n / top).toFixed(4) + ")" : "0px") + '"></i>';
    return "<li" + (stars === rating ? ' class="peak"' : "") + ">" + (n ? '<button type="button" data-tip title="' + about + '" aria-label="' + about + '" ' + filter("rating", stars) + ">" + inner + "</button>" : "<div>" + inner + "</div>") + "</li>";
  }).join("");
  const four = bins.slice(7).reduce((a, b) => a + b, 0);
  return part("spread", words(h2(headline, "xl") + say("<b>" + plural(top, "title") + "</b> got " + score(rating) + (tied ? ", level with " + score(tied) + "." : rated.length > top ? ", more than any other score." : ".") + " You’ve rated " + (left ? num(rated.length) + " of your " + num(titles) + "." : titles === 1 ? "it." : "all " + num(titles) + "."))) +
    '<div class="sx-columns"><ol class="sx-bars" data-chart>' + bars + '</ol><ol class="sx-names" aria-hidden="true">' + bins.map((_, i) => "<li>" + (i + 1) / 2 + "</li>").join("") + "</ol>" +
    '<div class="sx-brackets"><p><b>' + statPct(four, rated.length) + "</b>get four stars or more</p><p><b>" + statPct(bins[9], rated.length) + "</b>get all five" + (bins[9] ? " (" + num(bins[9]) + ")" : "") + "</p></div></div>" +
    (low.rating < 5 && rated.length > 1 ? aside("Your lowest is " + openTitle(low) + ", with " + starWords(low.rating) + ".") : ""), "sx-over-chart sx-ratings-chart" + (roomAbove(bins, 0.56, 0.36) ? " over" : ""));
}

/* ---------- against TMDB ---------- */
export function kinder(gap) {
  return gap > 0.3 ? "You’re kinder than most." : gap < -0.3 ? "You’re tougher than most." : "You agree with the crowd.";
}
// Two numbers on one scale of ten. The lower one's label ends at its point and the higher one's starts there.
function scale(mine, pub) {
  const high = Math.max(mine, pub), low = Math.min(mine, pub), right = Math.min(high * 10, 80), left = Math.max(20, Math.min(low * 10, right - 1));
  const label = (v, name, cls, up) => '<p class="' + cls + '" style="' + (up ? "left:" + right : "right:" + (100 - left)) + '%"><b>' + v.toFixed(1) + "</b>" + name + "</p>";
  return '<div class="sx-scale">' + label(pub, "TMDB", "them", pub > mine) + label(mine, "You", "you", mine >= pub) + '<div><i style="left:' + low * 10 + "%;width:" + Math.max(1, (high - low) * 10).toFixed(1) + '%"></i></div><span>0</span><span>5</span><span>10</span></div>';
}
function scatter(pairs) {
  const points = comparisonPoints(pairs), lowest = Math.min(...points.map((p) => p.pub)), highest = Math.max(...points.map((p) => p.pub));
  const from = Math.max(0, Math.min(5, Math.floor(lowest))), to = Math.min(10, Math.max(from + 4, Math.ceil(highest * 2 + 0.2) / 2)), X = (v) => (100 * (v - from)) / (to - from), Y = (v) => 100 - v * 10;
  const at = points.map((p) => ({ ...p, x: X(p.pub), y: Y(p.mine), text: p.entries.length === 1 ? p.entries[0].title : "" }));
  // Name the few that stand furthest from the line, where there is room for them.
  const far = at.filter((p) => p.text && p.text.length <= 26 && Math.abs(p.diff) >= 1), side = (up) => far.filter((p) => (up ? p.diff > 0 : p.diff < 0)).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  const named = [...side(false).slice(0, 5), ...side(true).slice(0, 2)];
  const wide = placeLabels(named, { w: 680, h: 560, blocks: at }), narrow = placeLabels(named.slice(0, 4), { w: 330, h: 420, char: 7.6, dot: 12, blocks: at });
  const labels = named.map((p, i) => [["wide", wide[i]], ["narrow", narrow[i]]].map(([when, where]) => where ? '<span class="' + when + " at-" + where + '" style="left:' + p.x.toFixed(2) + "%;top:" + p.y + '%" aria-hidden="true">' + esc(p.text) + "</span>" : "").join("")).join("");
  const dots = at.map(({ entries, pub, mine, diff, x, y }) => {
    const shared = entries.length > 1, scores = "You " + mine.toFixed(1) + ", TMDB " + pub.toFixed(1) + ", difference " + signedDifference(diff);
    const label = (shared ? entries.length + " titles: " : "") + entries.slice(0, 2).map((e) => e.title).join(", ") + (entries.length > 2 ? " and " + (entries.length - 2) + " more" : "") + ". " + scores;
    return '<button type="button" data-tip class="' + comparisonGroup(diff) + (shared ? " shared" : "") + '" title="' + esc(label) + '" aria-label="' + esc(label) + '"' +
      (shared ? ' data-comparison-ids="' + esc(JSON.stringify(entries.map((e) => e.id))) + '" data-comparison-score="' + esc(scores) + '"' : ' data-detail="' + esc(entries[0].id) + '"') + ' style="left:' + x.toFixed(2) + "%;top:" + y + '%"></button>';
  }).join("");
  const a = Y(from), b = Y(to);
  return '<div class="sx-scatter-side"><div class="sx-scatter" data-wipe="up" role="group" aria-label="Your ratings compared with TMDB"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="higher" d="M0 0H100V' + b + "L0 " + a + 'Z"/><path class="lower" d="M0 ' + a + "L100 " + b + 'V100H0Z"/><path class="even" d="M0 ' + a + "L100 " + b + '"/></svg><em class="higher">You liked it more</em><em class="lower">You liked it less</em>' + dots + labels +
    '</div><p class="sx-axis"><span>' + from + "</span><span>TMDB score</span><span>" + to + "</span></p>" + aside("Higher up means a higher score from you. Ringed dots hold more than one title.") + "</div>";
}
function sidePart(pairs, sign) {
  const rows = pairs.filter((p) => p.diff * sign > 0).sort((a, b) => sign * (b.diff - a.diff)).slice(0, 5), cls = sign > 0 ? "higher" : "lower";
  if (!rows.length) return "";
  return '<div class="sx-words"><h3 class="sx-m">' + (sign > 0 ? "You loved these more" : "You weren’t convinced") + "</h3>" + aside("White dot is TMDB, coloured dot is you.") + '<ol class="sx-dumbbells ' + cls + '">' + rows.map(({ e, pub, mine, diff }) =>
    '<li><button type="button" data-detail="' + esc(e.id) + '" aria-label="' + esc(e.title + ". You " + mine + ", TMDB " + pub.toFixed(1)) + '">' + poster(e) + "<span><b>" + esc(e.title) + '</b><span class="sx-dumbbell"><u class="sx-grow" style="left:' + Math.min(mine, pub) * 10 + "%;width:" + (Math.abs(diff) * 10).toFixed(1) + '%"></u><i class="them" style="left:' + pub * 10 + '%"></i><i class="you" style="left:' + mine * 10 + '%"></i></span></span><strong>' + signed(diff.toFixed(1)) + "</strong></button></li>").join("") + "</ol></div>";
}
function statCompare(rated) {
  const pairs = [], pending = [];
  for (const e of rated.filter((x) => x.tmdb > 0)) {
    const v = cachedScore(scorePath(e)), pair = v && comparisonPair(e, v);
    if (!v) pending.push(e);
    else if (pair) pairs.push(pair);
  }
  const mean = (k) => pairs.reduce((s, p) => s + p[k], 0) / pairs.length, counts = comparisonSummary(pairs);
  const load = !canLookUp() ? aside(lookupHelp("load public ratings")) : pending.length ? '<div class="sx-load"><button type="button" class="btn pri" id="compare-load">Load ' + (pending.length === 1 ? "1 missing score" : num(pending.length) + " missing scores") + '</button><span id="compare-progress" role="status"></span></div>' : "";
  const scope = aside(num(pairs.length) + " of " + num(rated.length) + " rated titles compared" + (pending.length ? " so far" : "") + ", out of 10. Only linked titles with public votes count.");
  if (!pairs.length) return '<div id="sx-compare">' + part("compare", words(h2("You and everyone else") + say("See how your ratings compare with the scores on TMDB.") + load + scope)) + "</div>";
  const parts = [["higher", "higher"], ["equal", "the same"], ["lower", "lower"]];
  return '<div id="sx-compare">' + part("compare", words(h2(kinder(mean("mine") - mean("pub"))) + scale(mean("mine"), mean("pub")) +
    '<div class="sx-split"><div aria-hidden="true">' + parts.map(([k]) => (counts[k] ? '<i class="' + k + '" style="flex-grow:' + counts[k] + '"></i>' : "")).join("") + "</div><ul>" + parts.map(([k, name]) => "<li><b>" + statPct(counts[k], pairs.length) + "</b> " + name + "<small>" + plural(counts[k], "title") + "</small></li>").join("") + "</ul></div>" +
    say("You land within one point of TMDB <b>" + statPct(pairs.filter((p) => Math.abs(p.diff) <= 1).length, pairs.length) + "</b> of the time.") + load + scope) + scatter(pairs), "sx-two sx-compare") +
    (counts.higher || counts.lower ? part("pairs", sidePart(pairs, 1) + sidePart(pairs, -1), "sx-two") : "") + "</div>";
}

function bindCompare(rated) {
  const entries = new Map(rated.map((e) => [e.id, e]));
  for (const point of document.querySelectorAll("#stats [data-comparison-ids]")) {
    point.onclick = () => {
      const rows = JSON.parse(point.dataset.comparisonIds).map((id) => entries.get(id)).filter(Boolean);
      popup(rows.length + " titles with these ratings", statNote(esc(point.dataset.comparisonScore)) + rows.map((e) =>
        '<button type="button" class="tool-row" data-open-entry="' + esc(e.id) + '">' + (e.po ? '<img class="tiny" loading="lazy" alt="" src="' + IMG + "w92" + e.po + '">' : "") + "<span>" + esc(e.title) + "<small>" + esc(e.year || "") + "</small></span></button>").join(""));
    };
  }
  const btn = $("#compare-load");
  if (!btn) return;
  btn.onclick = async () => {
    const queue = rated.filter((e) => e.tmdb && !cachedScore(scorePath(e))), progress = $("#compare-progress");
    let done = 0, fail = 0;
    btn.disabled = true;
    async function worker() {
      while (btn.isConnected && ui.view === "stats" && queue.length && fail < 3) {
        const e = queue.shift(), v = await requestScore(scorePath(e), btn);
        if (!v) fail++;
        progress.textContent = ++done + " checked";
        await lookupPause(120);
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    if (btn.isConnected && ui.view === "stats") {
      btn.closest("#sx-compare").outerHTML = statCompare(rated);
      if (fail && $("#compare-progress")) $("#compare-progress").textContent = "Some scores could not be loaded. Try again later.";
      bindCompare(rated);
    }
  };
}

function statRatings({ rated, u }) {
  return rated.length ? tab("ratings", spreadPart(rated, u.length) + statCompare(rated)) : statNote("Rate a title to see your ratings breakdown.");
}

export { bindCompare, statRatings };
