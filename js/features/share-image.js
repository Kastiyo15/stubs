// Draws a month or year as a picture on this device. Nothing is sent anywhere: the
// person shares or saves the finished file themselves.
import { popup, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { IMG } from "../core/constants.js";
import { $ } from "../core/dom.js";
import { raw } from "../core/library.js";
import { picturesPart } from "../core/parts.js";
import { isPrivate } from "../core/profile.js";
import { summarise, viewingLog } from "../core/summary.js";
import { safeImg } from "../core/validation.js";
import { episodesOf } from "../services/episodes.js";

const DISPLAY = '"Bricolage Grotesque", "Trebuchet MS", sans-serif', BODY = 'Figtree, "Segoe UI", sans-serif';
const choice = { square: false, posters: true, titles: true };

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

export function openShareImage(of) {
  const facts = shareFacts(raw(), episodesOf, of), some = facts.best.length > 0;
  if (!facts.count) return toast("Everything in " + facts.name + " is hidden from friends.");
  const chip = (key, value, label) => '<button type="button" class="chip" data-img="' + key + '" data-v="' + value + '">' + label + "</button>";
  popup("Share image", '<div class="share-image"><div class="share-stage"><canvas id="share-canvas" role="img"></canvas></div><div>' +
    '<p class="lab" id="share-shape">Shape</p><div class="frow" role="group" aria-labelledby="share-shape">' + chip("square", "", "Portrait") + chip("square", "1", "Square") + "</div>" +
    (some ? '<p class="lab" id="share-show">Show</p><div class="frow" role="group" aria-labelledby="share-show">' + chip("posters", "*", "Posters") + chip("titles", "*", "Titles") + "</div>" : "") +
    '<p class="note" id="share-note" role="status"></p>' +
    '<p class="note">Made on this device, and nothing is uploaded. It never includes reviews, who you were with, or viewings hidden from friends' + (facts.hidden ? " (" + facts.hidden + " left out)" : "") + '.</p></div></div><div class="act-row"><button type="button" class="btn" id="share-save">Save image</button><button type="button" class="btn pri" id="share-send" hidden>Share</button></div>');
  const canvas = $("#share-canvas"), note = $("#share-note"), send = $("#share-send"), save = $("#share-save");
  let file = null, turn = 0;
  const showing = (mine) => canvas.isConnected && tool.open && mine === turn;
  async function draw() {
    const mine = ++turn;
    file = null; send.disabled = save.disabled = true;
    for (const b of tool.querySelectorAll("[data-img]")) b.setAttribute("aria-pressed", String(b.dataset.v === "*" ? choice[b.dataset.img] : choice.square === !!b.dataset.v));
    note.textContent = "Making the image…";
    const wanted = choice.posters ? facts.best : [];
    const [images, part] = await Promise.all([Promise.all(wanted.map((b) => picture(b.po))), picturesPart().catch(() => null),
      ...["800 80px " + DISPLAY, "500 40px " + BODY, "700 40px " + BODY].map((f) => Promise.race([document.fonts?.load(f).catch(() => {}), new Promise((r) => setTimeout(r, 3000))]))]);
    if (!showing(mine)) return;
    if (!part) { note.textContent = "This needs a connection the first time. Try again once you’re online."; return; }
    part.paintShare(canvas, facts, images, choice);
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
