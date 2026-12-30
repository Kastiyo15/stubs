function strs(a) {
  return Array.isArray(a) ? a.map((x) => String(x)).filter(Boolean) : [];
}

function safeImg(p) {
  return /^\/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)$/i.test(p || "") ? p : "";
}

function okRating(v) {
  v = Number(v);
  return isFinite(v) && v > 0 ? Math.min(5, Math.round(v * 2) / 2) : 0;
}

function okYear(v) {
  v = Math.floor(Number(v));
  return v >= 1888 && v <= 2100 ? v : 0;
}

// The same few thousand dates are checked again and again, so good ones are remembered.
const goodDates = new Set();
function okDate(v) {
  v = String(v || "");
  if (goodDates.has(v)) return v;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "";
  const d = new Date(v + "T00:00:00Z");
  if (isNaN(d) || d.toISOString().slice(0, 10) !== v) return "";
  if (goodDates.size < 20000) goodDates.add(v);
  return v;
}

const STATUS = {
  watching: "Watching",
  caught: "Caught up",
  completed: "Completed",
  hold: "On hold",
  dropped: "Dropped",
};

function okEps(o) {
  const out = {};
  if (o && typeof o === "object")
    for (const k of Object.keys(o)) {
      if (!/^\d{1,2}$/.test(k) || +k < 1 || +k > 60 || !Array.isArray(o[k])) continue;
      const a = [
        ...new Set(o[k].map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 500)),
      ].sort((x, y) => x - y);
      if (a.length) out[k] = a;
    }
  return out;
}

function okMap(o, re, f) {
  const out = {};
  if (o && typeof o === "object")
    for (const k of Object.keys(o)) {
      if (!re.test(k)) continue;
      const v = f(o[k]);
      if (v) out[k] = v;
    }
  return out;
}

export { STATUS, okDate, okEps, okMap, okRating, okYear, safeImg, strs };
