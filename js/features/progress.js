const airedEp = (x) => {
  if (x.u) return false; // listed, but not scheduled yet
  const d = Date.parse(x.d);
  return isNaN(d) || d <= Date.now();
};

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
  if (S.eps.length && S.eps.every((x) => airedEp(x) && covered(x))) {
    set.add(s);
    t.sn[key] = Math.max(...S.eps.map((x) => x.e));
    cur.clear();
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

export { airedEp, epDone, epProgress, epToggle, fmtSeasons, freezeSn, parseSeasons, seasonToggle };
