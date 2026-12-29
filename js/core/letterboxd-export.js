// A whole Letterboxd export, or any one file from it, worked out before anything is
// saved. The export spreads one film over several files:
//   diary.csv      each dated viewing, with its rating and tags
//   reviews.csv    the text, for a viewing in the diary or for the film alone
//   watched.csv    every film ever marked watched; its date is not a viewing date
//   ratings.csv    the current rating of each film; its date is not a viewing date
//   likes/films.csv, watchlist.csv, lists/*.csv
// Everything else in it (profile, comments, deleted things) is left unread.
import { cleanName, uid } from "./format.js";
import { importTitleKey, importedTitle } from "./import-match.js";
import { letterboxdKey, newWatchedHistory, parseCSV } from "./letterboxd.js";
import { norm } from "./library.js";
import { normList } from "./lists.js";
import { okDate, okRating, okYear } from "./validation.js";

const FILES = { "diary.csv": "diary", "reviews.csv": "reviews", "watched.csv": "watched", "ratings.csv": "ratings", "likes/films.csv": "likes", "watchlist.csv": "watchlist" };
const LIST = /^lists\/[^/]+\.csv$/i, MOST_IN_LIST = 500;
// Zipping an unpacked export again puts it inside a folder, so that is looked past.
const junk = (p) => /(^|\/)(__MACOSX|\.[^/]*)(\/|$)/.test(p);
const other = /(^|\/)(deleted|orphaned)\/|(^|\/)likes\/(?!films\.csv$)/i;
const inExport = (p) => (junk(p) || other.test(p) ? "" : (p.match(/(?:^|\/)((?:likes\/films|diary|reviews|watched|ratings|watchlist)\.csv|lists\/[^/]+\.csv)$/i) || [])[1] || "");
export const wantedFile = (path) => !!inExport(path);

function table(rows) {
  const head = (rows[0] || []).map((h) => h.replace(/^\ufeff/, "").trim().toLowerCase());
  return { head, rows: rows.slice(1).filter((r) => r.some((x) => x.trim())).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] || "").trim()]))) };
}
const isListFile = (rows) => /^\ufeff?letterboxd list export/i.test(rows[0]?.[0] || "");
// -> what one file is: a kind, or "ask" when its columns fit more than one.
export function fileKind(text) {
  const rows = parseCSV(text), { head } = table(rows), has = (h) => head.includes(h);
  if (isListFile(rows)) return "list";
  if (!has("name") || !has("date")) return has("name") && has("watched date") ? "diary" : "";
  if (has("review")) return "reviews";
  if (has("watched date") || has("rewatch") || has("tags")) return "diary";
  return has("rating") ? "ask-ratings" : "ask";
}
export function readExport(files) {
  const out = {}, lists = [];
  for (const [path, text] of files) {
    const name = inExport(path), kind = FILES[name.toLowerCase()];
    if (kind) out[kind] = table(parseCSV(text)).rows;
    else if (LIST.test(name)) { const l = readList(text); if (l) lists.push(l); }
  }
  return { ...out, lists };
}
export const readOne = (text, kind) => (kind === "list" ? { lists: [readList(text)].filter(Boolean) } : { [kind]: table(parseCSV(text)).rows, lists: [] });
// The first table is about the list itself, the second is what is on it.
export function readList(text) {
  const rows = parseCSV(text), at = rows.findIndex((r) => r[0]?.trim().toLowerCase() === "position" && r.some((x) => x.trim().toLowerCase() === "name"));
  if (at < 0 || !isListFile(rows)) return null;
  const about = table(rows.slice(1, at)).rows[0] || {}, items = table(rows.slice(at)).rows.filter((r) => r.name);
  return { name: about.name || "Letterboxd list", desc: plainText(about.description), url: about.url || "", items, notes: items.filter((r) => r.description).length };
}

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
// Reviews are written with a little HTML. Only known tags go, so "<3" survives.
export function plainText(html) {
  return String(html || "").replace(/\r\n?/g, "\n").replace(/<a\s[^>]*href=["']?([^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a>/gi, (_, url, text) => (text.includes(url) ? text : text + " (" + url + ")"))
    .replace(/<br\s*\/?>\n?/gi, "\n").replace(/<\/(p|blockquote|div|li)>\n*/gi, "\n\n").replace(/<\/?(a|b|i|u|s|em|strong|p|div|span|blockquote|ul|ol|li|strike|del|code|pre|spoiler)(\s[^>]*)?>/gi, "")
    .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w+);/gi, (all, k) => { if (k[0] !== "#") return NAMED[k.toLowerCase()] ?? all; const n = k[1].toLowerCase() === "x" ? parseInt(k.slice(2), 16) : +k.slice(1); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all; })
    .replace(/\n{3,}/g, "\n\n").trim();
}
const filmKey = (title, year) => "film|" + importTitleKey(importedTitle({ kind: "film", title, year })) + "|" + (year || 0);
const rowKey = (r) => filmKey(cleanName(r.name), okYear(r.year));
const keysOf = (e) => [...new Set([e.kind + "|" + importTitleKey(importedTitle(e)) + "|" + (e.year || 0), letterboxdKey(e)].filter(Boolean))];
const listId = (url) => { const m = String(url).match(/([A-Za-z0-9]{2,40})\/?$/); return m ? "lb-" + m[1] : ""; };

// The export alone, as Stubs entries. Draft fields starting with "_" never leave here.
function buildViewings(x) {
  const films = new Map(), byUri = new Map(), order = [];
  const film = (r) => { const k = rowKey(r); if (!films.has(k)) films.set(k, { key: k, r, dated: [], undated: null }); return films.get(k); };
  const make = (r, more) => { const e = { title: cleanName(r.name), year: okYear(r.year), watched: "", rating: 0, rewatch: false, review: "", tags: [], liked: false, ...more }; order.push(e); return e; };
  const undated = (f) => (f.undated ||= make(f.r));
  const details = (r) => ({ rating: okRating(r.rating), rewatch: /^yes$/i.test(r.rewatch || ""), tags: (r.tags || "").split(",").map((t) => t.trim()).filter(Boolean) });
  const addText = (e, text) => { if (text && !e.review.includes(text)) e.review = e.review ? e.review + "\n\n" + text : text; };
  const newest = (f) => f.dated.reduce((a, e) => (!a || e.watched >= a.watched ? e : a), null);
  for (const r of x.diary || []) if (r.name) {
    const watched = okDate(r["watched date"]) || okDate(r.date), f = film(r);
    if (!watched) { Object.assign(undated(f), details(r)); continue; }
    const e = make(r, { ...details(r), watched });
    f.dated.push(e);
    if (r["letterboxd uri"]) byUri.set(r["letterboxd uri"], e);
  }
  for (const r of x.reviews || []) if (r.name) {
    const f = film(r), watched = okDate(r["watched date"]), text = plainText(r.review), d = details(r);
    let e = byUri.get(r["letterboxd uri"]) || (watched && (f.dated.find((v) => v.watched === watched && !v.review) || f.dated.find((v) => v.watched === watched)));
    if (!e && watched) { e = make(r, { watched }); f.dated.push(e); }
    // A review of the film rather than one viewing goes with the latest viewing.
    e ||= newest(f) || undated(f);
    addText(e, text);
    e.rating ||= d.rating; e.rewatch ||= d.rewatch;
    if (!e.tags.length) e.tags = d.tags;
  }
  for (const r of x.watched || []) if (r.name) { const f = film(r); if (!f.dated.length) undated(f); }
  for (const r of x.ratings || []) if (r.name) {
    const f = film(r), rating = okRating(r.rating);
    // Ratings already given to single viewings are kept as they were.
    if (!f.dated.length) undated(f).rating ||= rating;
    else if (!f.dated.some((e) => e.rating)) newest(f).rating = rating;
  }
  let lostLikes = 0;
  for (const r of x.likes || []) if (r.name) { const f = films.get(rowKey(r)), e = f && (newest(f) || f.undated); if (e) e.liked = true; else if (!x.likesOnly) lostLikes++; else undated(film(r)).liked = true; }
  return { films, lostLikes, entries: order.map((e) => norm({ ...e, id: uid(), kind: "film", lbTitle: e.title, lbYear: e.year })) };
}

// x: what was read. entries, lists: the library now. -> everything that could be added.
// Nothing in the library is changed; `fill` holds blanks that could be filled if asked.
export function stageExport(x, entries, lists) {
  const { films, lostLikes, entries: built } = buildViewings(x), seen = new Map(), known = new Map(), skipped = [], possible = new Set(), fill = [];
  for (const e of entries) for (const k of keysOf(e)) {
    if (!known.has(k)) known.set(k, []);
    known.get(k).push(e);
    if (!e.wl && e.watched) { const at = k + "|" + e.watched; if (!seen.has(at)) seen.set(at, []); seen.get(at).push(e); }
  }
  const missing = (have, e) => {
    const patch = {};
    if (!have.review && e.review) patch.review = e.review;
    if (!have.rating && e.rating) patch.rating = e.rating;
    if (!have.liked && e.liked) patch.liked = true;
    if (!have.tags.length && e.tags.length) Object.assign(patch, { tags: e.tags, tagColors: e.tagColors });
    if (Object.keys(patch).length) fill.push({ e: have, patch });
  };
  const dated = [], taken = new Set();
  for (const e of built.filter((v) => v.watched)) {
    const [key] = keysOf(e), have = (seen.get(key + "|" + e.watched) || []).find((v) => !taken.has(v.id));
    // One for one, so two showings on the same day both survive and a repeat import adds neither.
    if (have) { taken.add(have.id); skipped.push(e.title); missing(have, e); continue; }
    if ([-1, 1].some((n) => seen.has(filmKey(e.title, e.year + n) + "|" + e.watched))) possible.add(e.id);
    dated.push(e);
  }
  const plain = built.filter((v) => !v.watched), history = newWatchedHistory(plain, entries);
  history.possible.forEach((id) => possible.add(id));
  const adding = new Set(history.add.map((e) => e.id));
  for (const e of plain) if (!adding.has(e.id)) {
    skipped.push(e.title);
    const have = (known.get(keysOf(e)[0]) || []).filter((v) => !v.wl);
    // With several viewings there is no telling which one a detail belongs to.
    if (have.length === 1 && !taken.has(have[0].id)) { taken.add(have[0].id); missing(have[0], e); }
  }
  const watchlist = [], waiting = new Set();
  let watchedAlready = 0;
  for (const r of x.watchlist || []) if (r.name) {
    const k = rowKey(r), f = films.get(k);
    if (waiting.has(k)) continue;
    waiting.add(k);
    if (known.has(k)) { skipped.push(cleanName(r.name)); continue; }
    if (f && (f.dated.length || f.undated)) { watchedAlready++; continue; }
    const title = cleanName(r.name), year = okYear(r.year), when = okDate(r.date);
    watchlist.push(norm({ id: uid(), title, year, kind: "film", wl: true, lbTitle: title, lbYear: year, added: when ? Date.parse(when + "T12:00:00") : 0 }));
  }
  const ids = new Set(lists.map((l) => String(l.id))), names = new Set(lists.map((l) => String(l.name).trim().toLowerCase())), newLists = [];
  let notes = 0;
  for (const l of x.lists || []) {
    const id = listId(l.url) || uid(), items = l.items.map((r) => {
      const hit = (known.get(rowKey(r)) || []).find((e) => e.tmdb);
      return { title: cleanName(r.name), kind: "film", year: okYear(r.year), ...(hit ? { tmdb: hit.tmdb, po: hit.po } : {}) };
    });
    const parts = Math.max(1, Math.ceil(items.length / MOST_IN_LIST));
    if (ids.has(id)) { skipped.push("List: " + l.name); continue; }
    notes += l.notes;
    for (let i = 0; i < parts; i++) {
      const name = cleanName(l.name).slice(0, 70) + (parts > 1 ? " (" + (i + 1) + " of " + parts + ")" : "");
      const list = normList({ id: id + (i ? "-" + (i + 1) : ""), name, desc: l.desc, ranked: false, items: items.slice(i * MOST_IN_LIST, (i + 1) * MOST_IN_LIST) });
      if (names.has(name.toLowerCase())) possible.add(list.id);
      newLists.push(list);
    }
  }
  return { dated, undated: history.add, watchlist, lists: newLists, fill, possible, skipped, lostLikes, watchedAlready, notes };
}
