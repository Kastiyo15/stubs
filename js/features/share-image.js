// Draws a month or year as a picture on this device. Nothing is sent anywhere: the
// person shares or saves the finished file themselves.
import { popup, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $ } from "../core/dom.js";
import { raw } from "../core/library.js";
import { isPrivate } from "../core/profile.js";
import { summarise, viewingLog } from "../core/summary.js";
import { safeImg } from "../core/validation.js";
import { episodesOf } from "../services/episodes.js";

const DISPLAY = '"Bricolage Grotesque", "Trebuchet MS", sans-serif', BODY = 'Figtree, "Segoe UI", sans-serif';
const choice = { square: false, posters: true, titles: true };
const TICKET = "M5 6h38v6a4 4 0 0 0 0 8v6H5v-6a4 4 0 0 0 0-8z";

// Only what the picture shows leaves the library: numbers, titles and poster paths.
export function shareFacts(entries, lists, of) {
  const s = summarise(viewingLog(entries, lists, true), of), n = (v) => v.toLocaleString("en-GB");
  return { name: s.name, kicker: "My " + (s.year ? "year" : "month") + " in film and TV",
    numbers: [[s.films, "Film"], [s.shows, "Show"], [s.episodes.length, "Episode"], [s.hours, "Hour"]].map(([v, word]) => [n(v), word + (v === 1 ? "" : "s")]),
    best: s.best.slice(0, 6).map((e) => ({ title: e.title, po: safeImg(e.po) })), count: s.count,
    hidden: entries.filter((e) => !e.wl && isPrivate(e) && (e.watched.startsWith(of) || Object.values(e.epd || {}).some((d) => d.split(" ").some((x) => x.startsWith(of))))).length };
}

const pictures = new Map();
const load = (src) => new Promise((done, fail) => {
  const img = new Image(), timer = setTimeout(() => fail(Error("slow")), 8000);
  img.crossOrigin = "anonymous"; // without this the finished picture couldn't be saved
  img.onload = () => { clearTimeout(timer); done(img); };
  img.onerror = () => { clearTimeout(timer); fail(Error("blocked")); };
  img.src = src;
});
// A copy kept by the browser from showing the poster normally may refuse to be drawn, so
// it is asked for once more under another address. null means Stubs artwork is used.
function picture(po) {
  if (!po) return Promise.resolve(null);
  if (!pictures.has(po)) pictures.set(po, load(IMG + "w342" + po).catch(() => load(IMG + "w342" + po + "?share")).catch(() => { pictures.delete(po); return null; }));
  return pictures.get(po);
}

function fit(c, text, width) {
  if (c.measureText(text).width <= width) return text;
  let s = text;
  while (s && c.measureText(s + "…").width > width) s = s.slice(0, -1);
  return s.trimEnd() + "…";
}
function cell(c, img, x, y, w, h) {
  c.save();
  c.beginPath(); c.roundRect(x, y, w, h, 8); c.clip();
  if (img) {
    const scale = Math.max(w / img.width, h / img.height), iw = img.width * scale, ih = img.height * scale;
    c.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  } else {
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, "#5b3a8f"); g.addColorStop(1, "#1e1535");
    c.fillStyle = g; c.fillRect(x, y, w, h);
    const k = w / 80;
    c.translate(x + w / 2 - 24 * k, y + h / 2 - 16 * k); c.scale(k, k);
    c.strokeStyle = "#c9bfff"; c.lineWidth = 2; c.lineJoin = "round"; c.stroke(new Path2D(TICKET));
  }
  c.restore();
}
export function paint(canvas, facts, images, { square, posters, titles }) {
  const W = 1080, H = square ? 1080 : 1920, M = 76, inner = W - 2 * M, c = canvas.getContext("2d");
  canvas.width = W; canvas.height = H;
  c.fillStyle = "#0e0719"; c.fillRect(0, 0, W, H);
  const glow = c.createRadialGradient(W * 0.9, 0, 0, W * 0.9, 0, H * 0.85);
  glow.addColorStop(0, "#8b3c8f"); glow.addColorStop(0.55, "#2c1a55"); glow.addColorStop(1, "#0e0719");
  c.fillStyle = glow; c.fillRect(0, 0, W, H);
  c.textBaseline = "alphabetic";
  const text = (s, x, y, font, color = "#ffffff") => { c.font = font; c.fillStyle = color; c.fillText(s, x, y); };
  let y = square ? 116 : 170, size = square ? 120 : 168;
  text(facts.kicker, M, y, "500 " + (square ? 36 : 44) + "px " + BODY, "#d8d0ec");
  do { c.font = "800 " + size + "px " + DISPLAY; size -= 4; } while (c.measureText(facts.name).width > inner);
  y += square ? 122 : 168;
  c.fillStyle = "#ffffff"; c.fillText(facts.name, M, y);
  const best = facts.best, showPosters = posters && best.length > 0, showTitles = titles && best.length > 0, bare = !showPosters && !showTitles;
  const across = square && !bare ? 4 : 2, big = square ? (bare ? 130 : 80) : bare ? 190 : 104, gap = square ? (bare ? 250 : 0) : bare ? 380 : 180;
  y += square ? (bare ? 210 : 130) : bare ? 330 : 170;
  facts.numbers.forEach(([value, label], i) => {
    const x = M + (i % across) * (inner / across), top = y + Math.floor(i / across) * gap;
    c.font = "800 " + big + "px " + DISPLAY;
    const room = inner / across - 20, wide = c.measureText(value).width;
    text(value, x, top, "800 " + Math.floor(big * Math.min(1, room / wide)) + "px " + DISPLAY);
    text(label, x, top + (bare ? 62 : 48), "500 " + (square && !bare ? 32 : bare ? 46 : 38) + "px " + BODY, "#d8d0ec");
  });
  y += (across === 2 ? gap : 0) + (square ? 104 : 120);
  const foot = H - (square ? 64 : 96);
  if (showPosters) {
    const cols = square ? 5 : 3, space = square ? 20 : 28, list = best.slice(0, cols * (square ? 1 : 2)), rows = Math.ceil(list.length / cols);
    const w = (inner - space * (cols - 1)) / cols, room = foot - (showTitles ? (square ? 150 : 180) : 90) - y, h = Math.min(w * 1.5, (room - space * (rows - 1)) / rows);
    list.forEach((b, i) => cell(c, images[i], M + (i % cols) * (w + space), y + Math.floor(i / cols) * (h + space), w, h));
    y += rows * h + space * (rows - 1);
    if (showTitles) { const font = "700 " + (square ? 38 : 46) + "px " + BODY; c.font = font; text(fit(c, "Top pick: " + best[0].title, inner), M, y + (square ? 62 : 82), font); }
  } else if (showTitles) {
    y += square ? 60 : 90;
    const list = best.slice(0, square ? 5 : 6), line = square ? 74 : 112, font = "700 " + (square ? 42 : 54) + "px " + BODY;
    list.forEach((b, i) => { text(String(i + 1), M, y + i * line, font, "#a99aff"); c.font = font; text(fit(c, b.title, inner - 70), M + 70, y + i * line, font); });
  }
  c.save(); c.translate(M - 6, foot - 40); c.scale(1.5, 1.5); c.strokeStyle = "#c9bfff"; c.lineWidth = 2.6; c.lineJoin = "round"; c.stroke(new Path2D(TICKET)); c.restore();
  text("Stubs", M + 78, foot, "800 46px " + DISPLAY);
  if (showPosters && images.slice(0, square ? 5 : 6).some(Boolean)) { c.textAlign = "right"; text("Images from TMDB", W - M, foot, "500 32px " + BODY, "#d8d0ec"); c.textAlign = "left"; }
}

export function openShareImage(of) {
  const facts = shareFacts(raw(), episodesOf, of), some = facts.best.length > 0;
  if (!facts.count) return toast("Everything in " + facts.name + " is hidden from friends.");
  const chip = (key, value, label) => '<button type="button" class="chip" data-img="' + key + '" data-v="' + value + '">' + label + "</button>";
  popup("Share image", '<div class="share-image"><div class="share-stage"><canvas id="share-canvas" role="img"></canvas></div><div>' +
    '<p class="lab" id="share-shape">Shape</p><div class="frow" role="group" aria-labelledby="share-shape">' + chip("square", "", "Portrait") + chip("square", "1", "Square") + "</div>" +
    (some ? '<p class="lab" id="share-show">Show</p><div class="frow" role="group" aria-labelledby="share-show">' + chip("posters", "*", "Posters") + chip("titles", "*", "Titles") + "</div>" : "") +
    '<div class="frow share-acts"><button type="button" class="btn pri" id="share-send" hidden>Share</button><button type="button" class="btn" id="share-save">Save image</button></div><p class="note" id="share-note" role="status"></p>' +
    '<p class="note">Made on this device, and nothing is uploaded. It never includes reviews, who you were with, or viewings hidden from friends' + (facts.hidden ? " (" + facts.hidden + " left out)" : "") + ".</p></div></div>");
  const canvas = $("#share-canvas"), note = $("#share-note"), send = $("#share-send"), save = $("#share-save");
  let file = null, turn = 0;
  const showing = (mine) => canvas.isConnected && tool.open && mine === turn;
  async function draw() {
    const mine = ++turn;
    file = null; send.disabled = save.disabled = true;
    for (const b of tool.querySelectorAll("[data-img]")) b.setAttribute("aria-pressed", String(b.dataset.v === "*" ? choice[b.dataset.img] : choice.square === !!b.dataset.v));
    note.textContent = "Making the image…";
    const wanted = choice.posters ? facts.best : [];
    const [images] = await Promise.all([Promise.all(wanted.map((b) => picture(b.po))),
      ...["800 80px " + DISPLAY, "500 40px " + BODY, "700 40px " + BODY].map((f) => Promise.race([document.fonts?.load(f).catch(() => {}), new Promise((r) => setTimeout(r, 3000))]))]);
    if (!showing(mine)) return;
    paint(canvas, facts, images, choice);
    canvas.setAttribute("aria-label", facts.kicker + ", " + facts.name + ": " + facts.numbers.map((x) => x.join(" ").toLowerCase()).join(", ") + (choice.titles && some ? ". Top pick: " + facts.best[0].title : ""));
    // Made ready now, because a phone only opens its share menu straight after a tap.
    const blob = await new Promise((r) => { try { canvas.toBlob(r, "image/png"); } catch { r(null); } });
    if (!showing(mine)) return;
    if (!blob) { note.textContent = "The image couldn’t be made on this device."; return; }
    file = new File([blob], "stubs-" + of + (choice.square ? "-square" : "") + ".png", { type: "image/png" });
    const missing = wanted.slice(0, choice.square ? 5 : 6).some((b, i) => b.po && !images[i]);
    note.textContent = missing ? "Some posters couldn’t be loaded, so Stubs artwork is used instead." : "";
    send.hidden = !navigator.canShare?.({ files: [file] });
    send.disabled = save.disabled = false;
  }
  for (const b of tool.querySelectorAll("[data-img]")) b.onclick = () => { choice[b.dataset.img] = b.dataset.v === "*" ? !choice[b.dataset.img] : !!b.dataset.v; void draw(); };
  send.onclick = async () => {
    if (!file) return;
    try { await navigator.share({ files: [file] }); }
    catch (error) { if (error.name !== "AbortError") note.textContent = "Sharing didn’t work. Use Save image instead."; }
  };
  save.onclick = () => {
    if (!file) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file); a.download = file.name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  void draw();
}
