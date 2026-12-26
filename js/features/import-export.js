import { noteExport } from "../myspace/recovery.js";
import { option, popup, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { $, esc } from "../core/dom.js";
import { cleanName, today, uid } from "../core/format.js";
import { keyer, norm, raw } from "../core/library.js";
import { normList } from "../core/lists.js";
import { render } from "../core/navigation.js";
import { appState, viewState } from "../core/state.js";
import { okDate } from "../core/validation.js";
import { toolFailure } from "./library-manager.js";
import { saveEntry, saveList, transaction } from "../services/writes.js";
import { statNote } from "../stats/charts.js";

/* ---------- backup ---------- */
function doExport() {
  const payload = {
    app: "stubs",
    version: 3,
    exported: new Date().toISOString(),
    entries: raw(),
    lists: appState.store.lists.map(normList),
  };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
  );
  a.download = "stubs-diary-" + today() + ".json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  noteExport();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function parseCSV(text) {
  const rows = [];
  let row = [],
    f = "",
    q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          f += '"';
          i++;
        } else q = false;
      } else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(f);
      f = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(f);
      f = "";
      rows.push(row);
      row = [];
    } else f += c;
  }
  if (f || row.length) {
    row.push(f);
    rows.push(row);
  }
  return rows;
}

function fromLetterboxd(rows) {
  if (!rows.length) return null;
  const head = rows[0].map((h) =>
      h
        .trim()
        .toLowerCase()
        .replace(/^\ufeff/, ""),
    ),
    ix = (n) => head.indexOf(n);
  const iN = ix("name"),
    iY = ix("year"),
    iR = ix("rating"),
    iRe = ix("rewatch"),
    iW = ix("watched date"),
    iD = ix("date");
  if (iN < 0 || (iW < 0 && iD < 0)) return null;
  return rows
    .slice(1)
    .filter((r) => r[iN] && r[iN].trim())
    .map((r) =>
      norm({
        id: uid(),
        title: cleanName(r[iN]),
        kind: "film",
        year: iY >= 0 ? +r[iY] || 0 : 0,
        rating: iR >= 0 ? +r[iR] || 0 : 0,
        rewatch: iRe >= 0 && /^yes$/i.test((r[iRe] || "").trim()),
        watched: (iW >= 0 && r[iW]) || (iD >= 0 && r[iD]) || "",
      }),
    );
}

// Staged imports: parse and review before a single write.
function historyDate(s, us) {
  const iso = okDate(String(s).trim());
  if (iso) return iso;
  const m = String(s)
    .trim()
    .match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2}|\d{4})$/);
  if (!m) return "";
  return okDate(
    (m[3].length === 2 ? "20" : "") +
      m[3] +
      "-" +
      m[us ? 1 : 2].padStart(2, "0") +
      "-" +
      m[us ? 2 : 1].padStart(2, "0"),
  );
}

function netflix(rows, us) {
  const titles = new Map();
  let bad = 0,
    collapsed = 0;
  for (const row of rows.slice(1)) {
    const title = cleanName(row[0]),
      date = historyDate(row[1], us);
    if (!title || !date) {
      bad++;
      continue;
    }
    const m = title.match(
      /^(.+?):\s*(?:(?:season|series|episode)\s+\d+|(?:part|volume|book|chapter|collection)\s+\d+(?=\s*:)|(?:limited|mini)[ -]?series|S\d+\s*E\d+)(?:\b|:)/i,
    );
    const name = m ? cleanName(m[1]) : title,
      key = (m ? "tv" : "film") + name.toLowerCase();
    const prev = titles.get(key);
    if (prev) {
      collapsed++;
      if (prev.watched >= date) continue;
    }
    titles.set(
      key,
      norm({ id: uid(), kind: m ? "tv" : "film", title: name, watched: date, status: m ? "hold" : "" }),
    );
  }
  return { incoming: [...titles.values()], bad, collapsed };
}

async function doImport(file) {
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) return toast("File exceeds 10 MB.");
  try {
    const text = (await file.text()).replace(/^\ufeff/, "");
    if (/\.csv$/i.test(file.name) || file.type === "text/csv") {
      const rows = parseCSV(text),
        h = rows[0]?.map((x) => x.trim().toLowerCase()) || [];
      if (h[0] === "title" && h[1] === "date") {
        const us = rows.some((r) => /^\d{1,2}[\/.-](1[3-9]|[23]\d)[\/.-]/.test(r[1]));
        return previewImport({ ...netflix(rows, us), rows, us });
      }
      const incoming = fromLetterboxd(rows);
      if (!incoming) throw Error();
      return previewImport({ incoming, bad: rows.length - 1 - incoming.length });
    }
    const j = JSON.parse(text),
      a = Array.isArray(j) ? j : j.entries;
    if (!Array.isArray(a)) throw Error();
    const incoming = a
      .filter((e) => e && cleanName(e.title))
      .map((e) => norm({ ...e, id: String(e.id || uid()), title: cleanName(e.title) }));
    previewImport({
      incoming,
      lists: Array.isArray(j.lists) ? j.lists : [],
      bad: a.length - incoming.length,
    });
  } catch {
    popup(
      "Import failed",
      statNote(
        "Choose a Stubs JSON backup, Letterboxd diary.csv or Netflix history CSV with Title and Date columns.",
      ),
    );
  }
}

function previewImport({ incoming, rows, us, lists = [], bad = 0, collapsed = 0 }) {
  const cur = raw(),
    kf = keyer([...cur, ...incoming]),
    ids = new Set(cur.map((e) => e.id)),
    key = (e) => kf(e) + "|" + e.watched + "|" + e.wl,
    seen = new Set(cur.map(key)),
    existing = new Set(cur.filter((e) => !e.wl).map((x) => x.title.toLowerCase()));
  const add = [],
    skipped = [];
  for (const e of incoming) {
    if (!e.title || ids.has(e.id) || seen.has(key(e)) || (rows && existing.has(e.title.toLowerCase()))) {
      skipped.push(e.title);
      continue;
    }
    ids.add(e.id);
    seen.add(key(e));
    add.push(e);
  }
  const listIds = new Set(appState.store.lists.map((l) => l.id)),
    newLists = [];
  for (const l of lists)
    if (l?.id && !listIds.has(String(l.id))) {
      newLists.push(normList(l));
      listIds.add(String(l.id));
    }
  if (add.length > 3000 || newLists.length > 100 || lists.some((l) => l?.items?.length > 500))
    return popup(
      "Import too large",
      statNote("Use up to 3,000 new entries, 100 new lists and 500 titles per list."),
    );
  const snapshot = JSON.stringify(appState.store);
  popup(
    "Review import",
    (rows
      ? '<label>Date order <select id="date-order">' +
        option("uk", "Day / month / year") +
        option("us", "Month / day / year") +
        "</select></label>" +
        statNote(
          "Check date order first. Changing it resets your selections. Recognised episodes are grouped by series using the latest date. TV shows start on hold. Check the suggested titles and types before importing. " +
            collapsed +
            " repeated rows grouped.",
        )
      : "") +
      statNote(
        add.length +
          " new entries · " +
          newLists.length +
          " new lists · " +
          skipped.length +
          " existing or repeated · " +
          bad +
          " unreadable rows",
      ) +
      (skipped.length
        ? "<details><summary>Skipped titles</summary>" +
          esc(skipped.slice(0, 100).join(", ")) +
          "</details>"
        : "") +
      '<div class="preview-rows">' +
      add
        .map(
          (e, i) =>
            '<div class="preview-item"><input type="checkbox" checked aria-label="Include ' +
            esc(e.title) +
            '" data-import="' +
            i +
            '"><span>' +
            esc(e.title) +
            "<small>" +
            (e.wl ? "Watchlist" : e.watched || "Undated") +
            "</small></span>" +
            (rows
              ? '<select aria-label="Type for ' +
                esc(e.title) +
                '">' +
                option(e.kind, e.kind === "film" ? "Film" : "TV") +
                option(e.kind === "film" ? "tv" : "film", e.kind === "film" ? "TV" : "Film") +
                "</select>"
              : e.kind === "film"
                ? "Film"
                : "TV") +
            "</div>",
        )
        .join("") +
      newLists.map((l) => "<p>List · " + esc(l.name) + "</p>").join("") +
      '</div><button class="btn pri" id="confirm-import">Import selected</button>',
  );
  if (rows) {
    $("#date-order").value = us ? "us" : "uk";
    $("#date-order").onchange = (ev) => {
      const us = ev.target.value === "us";
      previewImport({ ...netflix(rows, us), rows, us });
    };
  }
  $("#confirm-import").disabled = !add.length && !newLists.length;
  $("#confirm-import").onclick = () => {
    if (JSON.stringify(appState.store) !== snapshot) return toolFailure();
    const selected = [...tool.querySelectorAll("[data-import]:checked")].map((b) => {
      const e = add[+b.dataset.import];
      return rows
        ? norm({ ...e, kind: b.parentElement.querySelector("select").value, status: "hold" })
        : e;
    });
    if (
      !transaction(() => {
        selected.forEach((e) => saveEntry(e, true));
        newLists.forEach((l) => saveList(l, true));
      }, "import")
    )
      return toolFailure();
    tool.close();
    viewState.settingsBuilt = false;
    render();
    toast("Imported " + selected.length + " entries and " + newLists.length + " lists.");
  };
}

export { doExport, doImport, previewImport };
