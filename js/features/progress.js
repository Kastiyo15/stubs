import { countedSeasons, seasonIds } from "../core/season-data.js";

const airedEp = (x) => {
  if (x.u) return false; // listed, but not scheduled yet
  const d = Date.parse(x.d);
  return isNaN(d) || d <= Date.now();
};

// Regular seasons are numbered 1..N. A catalogue with a gap must never
// cause a full-season mark to imply watching missing episodes.
function contiguousEpisodes(episodes) {
  const numbers = [...new Set(episodes.map(x => x.e))].sort((a,b) => a-b);
  return numbers.length === episodes.length && numbers.every((n,i) => n === i + 1);
}

function epDone(t, set, s, n) {
  const lim = t.sn && t.sn[s];
  return (set.has(s) && (!lim || n <= lim)) || (t.eps[s] || []).includes(n);
}

function epProgress(t, data) {
  const set = t.sel instanceof Set ? t.sel : parseSeasons(t.seasons),
    per = {};
  let w = 0,
    tot = 0,
    next = null;
  for (const S of data.seasons) {
    const ps = { w: 0, t: 0 };
    for (const x of S.eps) {
      if (!airedEp(x)) continue;
      ps.t++;
      if (epDone(t, set, S.n, x.e)) ps.w++;
      else if (!next) next = { s: S.n, e: x.e, t: x.t };
    }
    per[S.n] = ps;
    w += ps.w;
    tot += ps.t;
  }
  return { w: w, t: tot, next: next, per: per };
}

function epToggle(t, S, n) {
  const set = t.sel,
    s = S.n,
    key = String(s),
    lim = (t.sn && t.sn[s]) || 0,
    cur = new Set(t.eps[key] || []);
  if (epDone(t, set, s, n)) {
    if (set.has(s)) {
      set.delete(s);
      delete t.sn[key];
      S.eps.forEach((x) => {
        if ((!lim || x.e <= lim) && x.e !== n) cur.add(x.e);
      });
    }
    cur.delete(n);
  } else cur.add(n);
  const covered = (x) => cur.has(x.e) || (set.has(s) && (!lim || x.e <= lim));
  if (S.eps.length && contiguousEpisodes(S.eps) && S.eps.every((x) => airedEp(x) && covered(x))) {
    set.add(s);
    t.sn[key] = Math.max(...S.eps.map((x) => x.e));
    for (const n of cur) if (n <= t.sn[key]) cur.delete(n);
  }
  if (cur.size) t.eps[key] = [...cur].sort((a, b) => a - b);
  else delete t.eps[key];
}

function seasonToggle(t, S) {
  const s = S.n,
    key = String(s),
    aired = S.eps.filter(airedEp);
  const done = aired.length ? aired.every((x) => epDone(t, t.sel, s, x.e)) : t.sel.has(s);
  delete t.eps[key];
  if (done) {
    t.sel.delete(s);
    delete t.sn[key];
    return;
  }
  if (S.eps.length && aired.length === S.eps.length) {
    t.sel.add(s);
    t.sn[key] = Math.max(...S.eps.map((x) => x.e));
  } else {
    t.sel.delete(s);
    delete t.sn[key];
    if (aired.length) t.eps[key] = aired.map((x) => x.e).sort((a, b) => a - b);
  }
}

function freezeSn(t, data) {
  let ch = false;
  for (const S of data.seasons) {
    if (!t.sel.has(S.n) || (t.sn && t.sn[S.n])) continue;
    const aired = S.eps.filter(airedEp);
    if (aired.length) {
      t.sn[String(S.n)] = Math.max(...aired.map((x) => x.e));
      ch = true;
    }
  }
  return ch;
}

function parseSeasons(s) {
  const set = new Set(),
    re = /S?(\d+)\s*[–-]\s*S?(\d+)|S?(\d+)/gi;
  let m;
  while ((m = re.exec(String(s || "")))) {
    if (m[3]) {
      set.add(+m[3]);
    } else {
      const a = +m[1],
        b = +m[2];
      for (let i = Math.min(a, b); i <= Math.max(a, b) && i <= 60; i++) set.add(i);
    }
  }
  return set;
}

function fmtSeasons(set) {
  const a = [...set].sort((x, y) => x - y),
    out = [];
  for (let i = 0; i < a.length; ) {
    let j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    out.push(j > i ? "S" + a[i] + "–S" + a[j] : "S" + a[i]);
    i = j + 1;
  }
  return out.join(", ");
}


// Completing a show means its known seasons were watched. Keep personal
// episode dates/ratings untouched and use the same aired-episode boundary
// as the episode panel; a later release must not extend that boundary.
function completedSeasonProgress(t, data = null) {
  if (t.kind !== "tv" || t.wl || t.status !== "completed") return {};
  const sel = new Set(t.sel instanceof Set ? t.sel : parseSeasons(t.seasons));
  const sn = { ...t.sn }, eps = { ...t.eps };
  const catalog = new Map((data?.seasons || []).map((s) => [s.n, s.eps || []]));
  const listed = seasonIds(t.availableSeasons);
  const known = seasonIds([...(listed.length ? listed : countedSeasons(t.ns)), ...catalog.keys(), ...(!listed.length && !t.ns && !catalog.size ? countedSeasons(t.manualCount) : [])]);
  for (const n of known) {
    const episodes = catalog.get(n);
    const aired = episodes?.filter(airedEp);
    // A future-only season is not watched just because it is announced.
    if (episodes && !aired.length) continue;
    sel.add(n);
    if (aired?.length) {
      const limit = Math.max(...aired.map((x) => x.e));
      sn[n] = Math.max(sn[n] || 0, limit);
      // Keep explicitly ticked episodes beyond a frozen season boundary.
      const extra = (eps[n] || []).filter((e) => e > sn[n]);
      if (extra.length) eps[n] = extra;
      else delete eps[n];
    }
    // Without a catalogue, keep any frozen boundary; the Episodes panel
    // freezes new season markers the first time it learns their lengths.
  }
  return { seasons: fmtSeasons(sel), sn, eps };
}

function resumeIncomplete(t) {
  if (t.kind === "tv" && !t.wl && ["completed", "caught"].includes(t.status)) {
    t.status = "watching";
    t.ongoing = true;
    t._completeSeasons = false;
    t._autoSeasons = [];
  }
}

export { contiguousEpisodes, completedSeasonProgress, resumeIncomplete, airedEp, epDone, epProgress, epToggle, fmtSeasons, freezeSn, parseSeasons, seasonToggle };
