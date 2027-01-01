// Draws the picture of a month or year. Loaded with the badge pictures, as part of
// generated/badges.js, because it is only needed once "Share image" is open.
const DISPLAY = '"Bricolage Grotesque", "Trebuchet MS", sans-serif', BODY = 'Figtree, "Segoe UI", sans-serif';
const TICKET = "M5 6h38v6a4 4 0 0 0 0 8v6H5v-6a4 4 0 0 0 0-8z";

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
export function paintShare(canvas, facts, images, { square, posters, titles }) {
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
