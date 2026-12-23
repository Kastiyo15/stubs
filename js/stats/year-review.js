import { stars } from "../components/ratings.js";
import { showSheet } from "../components/sheets.js";
import { MONTHS } from "../core/constants.js";
import { $, esc } from "../core/dom.js";
import { all, avgOf, tally, uniq } from "../core/library.js";
import { editor, ui } from "../core/state.js";
import { longestStreak, tl } from "./charts.js";

/* ---------- year in review ---------- */
function openYearReview(y) {
  if (!/^\d{4}$/.test(String(y))) return;
  const base = all().filter((e) => ui.skind === "all" || ui.skind === e.kind),
    list = base.filter((e) => e.watched.startsWith(y));
  if (!list.length) return;
  if (!editor.sheetKind) editor.lastFocus = document.activeElement;
  const u = uniq(list, "rated", base),
    py = String(+y - 1),
    pl = base.filter((e) => e.watched.startsWith(py)),
    pu = uniq(pl, "rated", base);
  const mean = (a) => {
    const r = a.filter((e) => e.rating > 0);
    return r.length ? r.reduce((s, e) => s + e.rating, 0) / r.length : 0;
  };
  const films = u.filter((e) => e.kind === "film").length,
    tv = u.length - films,
    av = mean(u),
    pav = mean(pu);
  const mc = new Map();
  list.forEach((e) => {
    const k = e.watched.slice(0, 7);
    if (k.length === 7) mc.set(k, (mc.get(k) || 0) + 1);
  });
  const bm = [...mc.entries()].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0];
  const mins = list.reduce((s, e) => s + (e.kind === "film" ? e.runtime : 0), 0),
    re = list.filter((e) => e.rewatch).length,
    stk = longestStreak(list.map((e) => e.watched));
  const mr = u.filter((e) => e.views > 1).sort((a, b) => b.views - a.views)[0],
    lf = u.filter((e) => e.kind === "film" && e.runtime > 0).sort((a, b) => b.runtime - a.runtime)[0];
  const g = tally(u, "genres"),
    bg = g.filter((x) => x.r >= 3).sort((a, b) => b.sum / b.r - a.sum / a.r || b.n - a.n)[0],
    ta = tally(u, "cast")[0],
    td = tally(u, "directors")[0];
  const top = u
    .filter((e) => e.rating >= 4)
    .sort((a, b) => b.rating - a.rating || +b.liked - +a.liked || b.last.localeCompare(a.last))
    .slice(0, 5);
  const hl = (l, v) => '<div class="hl"><span>' + l + "</span><b>" + v + "</b></div>";
  const person = (x, f) =>
    '<button type="button" class="plink" data-fx="p:' +
    f +
    '" data-fv="' +
    esc(x.name) +
    '">' +
    esc(x.name) +
    "</button> · " +
    x.n;
  let h =
    '<h2><span id="sh-title">' +
    esc(y) +
    " in review</span>" +
    '<button class="x" data-act="close" aria-label="Close">×</button></h2>' +
    '<div class="nums"><div><b>' +
    u.length +
    "</b><span>Titles</span></div><div><b>" +
    films +
    "</b><span>Films</span></div><div><b>" +
    tv +
    "</b><span>TV</span></div><div><b>" +
    (av ? av.toFixed(2).replace(/0$/, "") : "–") +
    "</b><span>Avg ★</span></div></div>" +
    '<div style="margin-top:12px">' +
    (pu.length
      ? hl(
          "Versus " + py,
          (u.length >= pu.length ? "+" : "−") +
            Math.abs(u.length - pu.length) +
            " titles" +
            (av && pav
              ? " · avg " +
                (av >= pav ? "+" : "−") +
                Math.abs(av - pav)
                  .toFixed(2)
                  .replace(/0$/, "") +
                "★"
              : ""),
        )
      : "") +
    hl("Completed titles", u.filter((e) => e.completed).length) +
    hl("Viewings", list.length + (re ? " · " + re + (re === 1 ? " rewatch" : " rewatches") : "")) +
    (mins ? hl("Film time", Math.round(mins / 60) + " hours") : "") +
    (bm ? hl("Busiest month", MONTHS[+bm[0].slice(5) - 1] + " · " + bm[1]) : "") +
    (stk > 1 ? hl("Longest streak", stk + " days in a row") : "") +
    (g[0] ? hl("Most logged genre", esc(g[0].name) + " · " + g[0].n) : "") +
    (bg ? hl("Best-rated genre", esc(bg.name) + " · " + avgOf(bg) + "★") : "") +
    (ta ? hl("Most logged actor", person(ta, "cast")) : "") +
    (td ? hl("Most logged director", person(td, "directors")) : "") +
    (mr ? hl("Most rewatched", tl(mr) + " · " + mr.views + "×") : "") +
    (lf ? hl("Longest film", tl(lf) + " · " + lf.runtime + " min") : "") +
    "</div>" +
    (top.length
      ? '<div class="f" style="margin-top:14px"><span class="lab">Top rated</span>' +
        top
          .map(
            (e) =>
              '<button type="button" class="hrow" data-detail="' +
              esc(e.id) +
              '"><b>' +
              esc(e.title) +
              "</b>" +
              (e.year ? "<span>" + e.year + "</span>" : "") +
              '<span class="stars">' +
              stars(e.rating) +
              "</span></button>",
          )
          .join("") +
        "</div>"
      : "");
  editor.sheetKind = "year";
  $("#sheet").innerHTML = h;
  showSheet(null);
}

export { openYearReview };
