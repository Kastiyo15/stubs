// Small pieces shared by the Stats tabs: wording, sections, lists and labels.
// Everything here takes plain values and returns markup, so it is easy to test.
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { safeImg } from "../core/validation.js";

export const num = (n) => n.toLocaleString("en-GB");
export const plural = (n, one, many = one + "s") => num(n) + " " + (n === 1 ? one : many);
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
export const inWords = (n) => WORDS[n] ?? num(n);
export const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
export const and = (parts) => (parts.length < 2 ? parts.join("") : parts.slice(0, -1).join(", ") + " and " + parts.at(-1));
export const STAR = '<span class="sx-star" aria-hidden="true">★</span><span class="sr"> stars</span>';
export const score = (v) => '<span class="sx-gold">' + v + " " + STAR + "</span>";
export const signed = (v) => (v > 0 ? "+" : "−") + String(v).replace(/^-/, "");
const HALVES = ["half a star", "one star", "one and a half stars", "two stars", "two and a half stars", "three stars", "three and a half stars", "four stars", "four and a half stars", "five stars"];
export const starWords = (rating) => HALVES[Math.round(rating * 2) - 1] || rating + " stars";
// "nearly 34 days", or nothing for less than a day.
export function inDays(minutes) {
  const days = minutes / 1440, whole = Math.floor(days), part = days - whole;
  if (days < 1) return "";
  return part < 0.1 ? plural(whole, "day") : part < 0.5 ? "more than " + (whole <= 12 ? inWords(whole) + (whole === 1 ? " day" : " days") : plural(whole, "day")) : "nearly " + plural(whole + 1, "day");
}

/* ---------- layout ---------- */
// `id` names the section for its animations; it never shows.
export const part = (id, html, cls = "") => '<section class="sx-part' + (cls ? " " + cls : "") + '" data-part="' + id + '">' + html + "</section>";
export const tab = (name, html) => '<div class="sx" data-tab="' + name + '">' + html + "</div>";
export const h2 = (text, size = "l") => '<h2 class="sx-' + (text.length > 44 ? "m" : size) + '">' + esc(text) + "</h2>";
export const say = (html) => '<p class="sx-say">' + html + "</p>";
export const aside = (html) => '<p class="sx-aside">' + html + "</p>";
export const words = (html) => '<div class="sx-words">' + html + "</div>";
export const facts = (rows) => { const all = rows.filter(Boolean); return all.length ? '<dl class="sx-facts">' + all.map(([value, label]) => "<div><dt>" + label + "</dt><dd>" + value + "</dd></div>").join("") + "</dl>" : ""; };
// The rest of a long list, behind a link.
export const more = (label, html) => html ? '<details class="sx-more"><summary><span>' + label + "</span><span>Show fewer</span></summary>" + html + "</details>" : "";
// A strip that scrolls sideways on narrow screens. `upto` is how far along to start, from 0 to 1.
export const strip = (html, upto = 1) => '<div class="sx-strip" data-upto="' + upto.toFixed(3) + '">' + html + "</div>";
export function settleStrips(root) {
  for (const box of root.querySelectorAll(".sx-strip")) box.scrollLeft = Math.max(0, box.dataset.upto * box.scrollWidth - box.clientWidth + (box.dataset.upto === "1.000" ? 0 : 40));
}

/* ---------- pieces ---------- */
export const poster = (e, size = "w185") => { const src = safeImg(e?.po); return '<span class="sx-poster">' + (src ? '<img alt="" loading="lazy" decoding="async" src="' + IMG + size + esc(src) + '">' : "") + "</span>"; };
export const filter = (field, value) => 'data-fx="' + field + '" data-fv="' + esc(value) + '"';
export const openTitle = (e, text = e.title) => '<button type="button" class="sx-link" data-detail="' + esc(e.id) + '">' + esc(text) + "</button>";
// One line of a longer list: a name, a bar, a count and a note.
export const line = ({ attrs, name, share, n, note = "" }) => '<li><button type="button" class="sx-line" data-row ' + attrs + "><span>" + esc(name) + '</span><span class="sx-track"><i class="sx-grow" style="width:' + (100 * share).toFixed(1) + '%"></i></span><b>' + num(n) + "</b><small>" + note + "</small></button></li>";
export const lines = (rows) => rows.length ? '<ol class="sx-lines">' + rows.map(line).join("") + "</ol>" : "";
export const titleLine = ({ e, note = "", value = "", cls = "" }) => '<li><button type="button" class="sx-title" data-detail="' + esc(e.id) + '">' + poster(e, "w92") + "<span><b>" + esc(e.title) + "</b><small>" + esc(note) + '</small></span><strong class="' + cls + '">' + value + "</strong></button></li>";
export const titleLines = (rows) => rows.length ? '<ol class="sx-titles">' + rows.map(titleLine).join("") + "</ol>" : "";

// A headline may sit over the start of a column chart only where the columns are low.
export function roomAbove(values, width, height) {
  const most = Math.max(1, ...values), under = Math.ceil(values.length * width);
  return values.length >= 6 && values.slice(0, under).every((n) => n / most <= height);
}
// How many things one mark stands for, so a big library never draws thousands of them.
export const perMark = (n, most) => { const k = Math.ceil(n / most); return k <= 1 ? 1 : k <= 2 ? 2 : k <= 5 ? 5 : Math.ceil(k / 10) * 10; };

// Finds a clear side for each label in a chart. points: [{ x, y, text }], in percent from the
// top left. w and h are the smallest size the chart is drawn at. Gives each point one of
// "r", "l", "b", "t", or "" when nothing fits. Earlier points choose first.
export function placeLabels(points, { w, h, char = 8.4, line = 22, dot = 16, blocks = points }) {
  const box = (x, y, bw, bh) => ({ a: x, b: y, c: x + bw, d: y + bh }), hit = (p, q) => p.a < q.c && q.a < p.c && p.b < q.d && q.b < p.d;
  const at = (p) => [p.x * w / 100, p.y * h / 100], dots = blocks.map((p) => { const [x, y] = at(p); return box(x - dot / 2, y - dot / 2, dot, dot); }), used = [];
  return points.map((p) => {
    const [x, y] = at(p), bw = p.text.length * char, gap = dot / 2 + 4;
    const sides = { r: box(x + gap, y - line / 2, bw, line), l: box(x - gap - bw, y - line / 2, bw, line), b: box(x - bw / 2, y + gap, bw, line), t: box(x - bw / 2, y - gap - line, bw, line) };
    for (const [side, area] of Object.entries(sides)) {
      if (area.a < 0 || area.c > w || area.b < -line || area.d > h || used.some((q) => hit(q, area)) || dots.some((q) => hit(q, area))) continue;
      used.push(area);
      return side;
    }
    return "";
  });
}
