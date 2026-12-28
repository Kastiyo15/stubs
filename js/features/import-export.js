import { isImportDuplicate } from "../core/import-identity.js";
import { parseCSV, fromLetterboxd, isWatchedHistory, newWatchedHistory, letterboxdKey } from "../core/letterboxd.js";
import { previewCleanup } from "./import-cleanup.js";
import { repairImported } from "./import-repair.js";
import { noteExport } from "../myspace/recovery.js";
import { option, popup, tool } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { $, esc } from "../core/dom.js";
import { cleanName, today, uid } from "../core/format.js";
import { keyer, norm, raw } from "../core/library.js";
import { normList } from "../core/lists.js";
import { render } from "../core/navigation.js";
import { appState, viewState } from "../core/state.js";
import { PREFIX } from "../core/library-scope.js";
import { applyPreferenceProfile, preferenceProfile } from "../core/preference-store.js";
import { saveCfg } from "../core/storage.js";
import { okDate } from "../core/validation.js";
import { toolFailure } from "./library-manager.js";
import { saveEntry, saveList, transaction } from "../services/writes.js";
import { statNote } from "../stats/charts.js";

/* ---------- backup ---------- */
const backupFile = (content) => ({ app: "stubs", version: 3, exported: new Date().toISOString(), ...content });
function download(payload, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
  );
  a.download = name + "-" + today() + ".json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  noteExport();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function doExport() {
  // Preferences come from the portable allowlist, so never include keys or tokens.
  download(backupFile({ entries: raw(), lists: appState.store.lists.map(normList), preferences: preferenceProfile(appState.config) }), "stubs-diary");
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
  // Spaced-out JSON is much larger than the diary it holds.
  if (file.size > 40 * 1024 * 1024) return toast("File exceeds 40 MB.");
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
      return previewImport({ incoming, letterboxd: true, watchedHistory: isWatchedHistory(rows), bad: rows.length - 1 - incoming.length });
    }
    const j = JSON.parse(text);
    if (j?.app === "stubs-import-cleanup") return previewCleanup(j);
    const a = Array.isArray(j) ? j : j.entries;
    if (!Array.isArray(a)) throw Error();
    const incoming = a
      .filter((e) => e && cleanName(e.title))
      .map((e) => norm({ ...e, id: String(e.id || uid()), title: cleanName(e.title) }));
    previewImport({
      incoming,
      lists: Array.isArray(j.lists) ? j.lists : [],
      bad: a.length - incoming.length,
      preferences: j?.app === "stubs" && j.preferences?.values ? j.preferences : null,
      preserveViewingIds: j?.app === "stubs" && a.every(e => typeof e?.id === "string" && e.id.trim()),
    });
  } catch {
    popup(
      "Import failed",
      statNote(
        "Choose a Stubs JSON backup, Letterboxd diary.csv or watched.csv, or Netflix history CSV with Title and Date columns.",
      ),
    );
  }
}

function previewImport({ incoming, rows, us, letterboxd = false, watchedHistory = false, lists = [], bad = 0, collapsed = 0, preserveViewingIds = false, preferences = null }) {
  const cur = raw(),
    kf = keyer([...cur, ...incoming]),
    ids = new Set(cur.map((e) => e.id)),
    key = (e) => kf(e) + "|" + e.watched + "|" + e.wl,
    seen = new Set(cur.map(key)),
    existing = new Set(cur.filter((e) => !e.wl).map((x) => x.title.toLowerCase()));
  const diarySourceKey = e => letterboxdKey(e) ? letterboxdKey(e) + "|" + e.watched : "";
  const diarySeen = new Set(cur.filter(e => !e.wl).map(diarySourceKey).filter(Boolean));
  const add = [],
    skipped = [];
  const history = watchedHistory ? newWatchedHistory(incoming, cur) : null;
  if (history) skipped.push(...history.skipped);
  for (const e of history ? history.add : incoming) {
    if (!e.title || isImportDuplicate(e, ids, seen, key, preserveViewingIds) || (letterboxd && !watchedHistory && diarySeen.has(diarySourceKey(e))) || (rows && existing.has(e.title.toLowerCase()))) {
      skipped.push(e.title);
      continue;
    }
    ids.add(e.id);
    seen.add(key(e));
    if (diarySourceKey(e)) diarySeen.add(diarySourceKey(e));
    add.push(e);
  }
  const listIds = new Set(appState.store.lists.map((l) => l.id)),
    newLists = [];
  for (const l of lists)
    if (l?.id && !listIds.has(String(l.id))) {
      newLists.push(normList(l));
      listIds.add(String(l.id));
    }
  // A Stubs backup must always be restorable, however large the library was.
  const most = preserveViewingIds ? 20000 : 3000, mostLists = preserveViewingIds ? 2000 : 100;
  const shown = preserveViewingIds ? add.slice(0, 500) : add;
  if (add.length > most || newLists.length > mostLists || lists.some((l) => l?.items?.length > 500))
    return popup(
      "Import too large",
      statNote("Use up to " + most.toLocaleString() + " new entries, " + mostLists.toLocaleString() + " new lists and 500 titles per list."),
    );
  const snapshot = JSON.stringify(appState.store);
  popup(
    "Review import",
    (preserveViewingIds ? statNote("Stubs backup: dated viewings are matched by their original IDs. Separate same-day viewings are preserved; existing IDs are never overwritten.") : "") +
    (watchedHistory ? statNote("Letterboxd watched history: only films not already logged will be added. The date marked watched is not a viewing date, so new films will appear in Watched, not your dated Diary. Your existing entries will not change. Possible duplicate titles with a different year are unchecked for review.") : "") +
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
        (add.length - (history?.possible.size || 0)) +
          (history?.possible.size ? " new entries selected by default · " : " new entries · ") +
          (history?.possible.size ? history.possible.size + " possible duplicates to review · " : "") + +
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
      shown
        .map(
          (e, i) =>
            '<div class="preview-item"><input type="checkbox" ' +
            (history?.possible.has(e.id) ? "" : "checked ") + 'aria-label="Include ' +
            esc(e.title) +
            '" data-import="' +
            i +
            '"><span>' +
            esc(e.title) +
            "<small>" +
            (e.wl ? "Watchlist" : e.watched || "Undated") +
            (history?.possible.has(e.id) ? " · Possible duplicate — review (" + esc(String(e.year)) + ")" : "") +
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
      (add.length > shown.length ? "<p>And " + (add.length - shown.length).toLocaleString() + " more entries, all included.</p>" : "") +
      newLists.map((l) => "<p>List · " + esc(l.name) + "</p>").join("") +
      "</div>" +
      (preferences ? '<label class="preview-item"><input type="checkbox" id="import-prefs"><span>Restore preferences too<small>Replaces this library’s sorting, layout, sections and discovery choices.</small></span></label>' : "") +
      '<button class="btn pri" id="confirm-import">Import selected</button>',
  );
  if (rows) {
    $("#date-order").value = us ? "us" : "uk";
    $("#date-order").onchange = (ev) => {
      const us = ev.target.value === "us";
      previewImport({ ...netflix(rows, us), rows, us });
    };
  }
  const ready = () => { $("#confirm-import").disabled = !add.length && !newLists.length && !$("#import-prefs")?.checked; };
  if (preferences) $("#import-prefs").onchange = ready;
  ready();
  $("#confirm-import").onclick = () => {
    if (JSON.stringify(appState.store) !== snapshot) return toolFailure();
    const selected = [...tool.querySelectorAll("[data-import]:checked")].map((b) => {
      const e = add[+b.dataset.import];
      return rows
        ? norm({ ...e, kind: b.parentElement.querySelector("select").value, status: "hold" })
        : e;
    }).concat(add.slice(shown.length));
    const restore = preferences && $("#import-prefs").checked;
    if (
      !transaction(() => {
        selected.forEach((e) => saveEntry(e, true));
        newLists.forEach((l) => saveList(l, true));
      }, "import")
    )
      return toolFailure();
    if (restore) restorePreferences(preferences);
    tool.close();
    viewState.settingsBuilt = false;
    render();
    toast("Imported " + selected.length + " entries and " + newLists.length + " lists." + (restore ? " Reload to see every restored preference." : ""));
    if (letterboxd && selected.length) void repairImported(selected.map(e => e.id));
  };
}

function restorePreferences(profile) {
  try { applyPreferenceProfile(profile, PREFIX, undefined, true); } catch { toast("Some preferences couldn’t be saved."); }
  const { region, home } = profile.settings || {};
  appState.config = { ...appState.config, ...(/^[A-Z]{2}$/.test(region) ? { region } : {}), ...(typeof home === "boolean" ? { home } : {}) };
  saveCfg();
}

export { backupFile, doExport, doImport, download, previewImport };
