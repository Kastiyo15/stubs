import { option, popup, tool } from "../components/dialog.js";
import { ratingOpts, stars } from "../components/ratings.js";
import { toast } from "../components/toast.js";
import { needsCast } from "../core/credits.js";
import { $, esc } from "../core/dom.js";
import { cleanName, fmtDate } from "../core/format.js";
import { keyer, raw } from "../core/library.js";
import { normItem, handpickedLists } from "../core/lists.js";
import { render } from "../core/navigation.js";
import { ui } from "../core/state.js";
import { STATUS, okDate } from "../core/validation.js";
import { enrichEntry } from "./metadata.js";
import { openSheet } from "./review-editor.js";
import { openDetail } from "./title-details.js";
import { removeEntry, saveEntry, saveList, transaction } from "../services/writes.js";
import { statNote } from "../stats/charts.js";
import { canLookUp, lookupHelp, lookupPause } from "../services/film-access.js";

function missing(e) {
  return [
    !e.tmdb && "TMDB link",
    !e.po && "Poster",
    !e.bd && "Backdrop",
    !e.year && "Year",
    !e.genres.length && "Genres",
    !e.countries.length && "Country",
    (!e.languages.length || (e.tmdb && !e.originalLanguage)) && "Language",
    (!e.cast.length || needsCast(e)) && "Cast",
    !e.directors.length && "Credits",
    e.kind === "film" && !e.runtime && "Runtime",
    e.kind === "tv" && !e.imdb && "IMDb link",
  ].filter(Boolean);
}

function changed(items) {
  const now = new Map(raw().map((e) => [e.id, e.u]));
  return items.some((e) => now.get(e.id) !== e.u);
}

function library(mode = "bulk") {
  const rows = raw(),
    kf = keyer(rows),
    grouped = new Map(),
    issues = new Map();
  for (const e of rows) {
    const key = kf(e) + "|" + e.wl;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(e);
    issues.set(e.id, missing(e));
  }
  const groups = [...grouped.values()].filter((g) => g.length > 1);
  const gaps = rows.filter((e) => issues.get(e.id).length);
  const tabs = [
    ["bulk", "Bulk edit"],
    ["duplicates", "Duplicates · " + groups.length],
    ["missing", "Missing details · " + gaps.length],
  ];
  popup(
    "Library manager",
    '<div class="frow">' +
      tabs
        .map(
          ([k, t]) =>
            '<button class="chip" data-mode="' +
            k +
            '" aria-pressed="' +
            (k === mode) +
            '">' +
            t +
            "</button>",
        )
        .join("") +
      '</div><div id="manager"></div>',
  );
  tool.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => library(b.dataset.mode)));
  const box = $("#manager");
  if (mode === "duplicates") {
    box.innerHTML =
      statNote(
        "Repeated titles can be legitimate rewatches. Review each viewing before removing it. Different watch dates are kept by default.",
      ) +
      groups
        .map(
          (g) =>
            '<details class="dups"><summary>' +
            esc(g[0].title) +
            " · " +
            g.length +
            (g[0].wl ? " watchlist items" : " viewings") +
            "</summary>" +
            g
              .map(
                (e) =>
                  '<div class="tool-row"><span>' +
                  esc(e.wl ? "Watchlist" : fmtDate(e.watched)) +
                  " · " +
                  (e.rewatch ? "Rewatch · " : "") +
                  stars(e.rating) +
                  "<small>" +
                  esc(e.review || e.note || "") +
                  '</small></span><button class="btn sm" data-inspect="' +
                  esc(e.id) +
                  '">View</button><button class="btn sm dng" data-drop="' +
                  esc(e.id) +
                  '">Remove</button></div>',
              )
              .join("") +
            "</details>",
        )
        .join("") +
      (!groups.length ? statNote("No repeated titles found.") : "");
    box.onclick = (ev) => {
      const b = ev.target.closest("button");
      if (!b) return;
      if (b.dataset.inspect) {
        tool.close();
        return openDetail(b.dataset.inspect);
      }
      const e = rows.find((x) => x.id === b.dataset.drop);
      if (!e) return;
      popup(
        "Remove this entry?",
        "<h3>" +
          esc(e.title) +
          "</h3><p>" +
          esc(e.wl ? "Watchlist" : fmtDate(e.watched)) +
          " · " +
          stars(e.rating) +
          "</p>" +
          statNote(
            "This also removes its notes, reviews and episode progress. Other viewings stay in your diary.",
          ) +
          '<button class="btn" id="dup-no">Cancel</button> <button class="btn dng" id="dup-yes">Remove entry</button>',
      );
      $("#dup-no").onclick = () => library(mode);
      $("#dup-yes").onclick = () => {
        if (!changed([e]) && removeEntry(e.id)) {
          render();
          library(mode);
        } else toolFailure();
      };
    };
    return;
  }
  const bulk = mode === "bulk",
    pool = bulk ? rows : gaps,
    selected = new Set(),
    initial = ui.view === "watch" ? "wl" : ui.view === "diary" ? "diary" : "all";
  box.innerHTML =
    '<div class="manage-filters"><input type="search" id="manage-q" aria-label="Search titles" placeholder="Search titles"><select id="scope" aria-label="Collection">' +
    option("all", "All titles") +
    option("diary", "Diary") +
    option("wl", "Watchlist") +
    "</select>" +
    (bulk
      ? ""
      : '<select id="gap" aria-label="Missing field">' +
        option("", "Any missing field") +
        [...new Set(gaps.flatMap((e) => issues.get(e.id)))].map((x) => option(x, x)).join("") +
        "</select>") +
    '</div><div class="frow"><button id="mark-all" class="plink">Select matching</button><button id="mark-none" class="plink">Clear</button><small id="picked"></small></div><div id="manage-rows"></div>' +
    (bulk
      ? '<div class="manage-filters"><select id="edit-field" aria-label="Action">' +
        [
          ["liked", "Like / unlike"],
          ["rating", "Rating"],
          ["status", "TV status"],
          ["genre", "Add genre"],
          ["watched", "Date watched"],
          ["list", "Add to list"],
        ]
          .map((x) => option(...x))
          .join("") +
        '</select><div id="edit-value"></div></div>'
      : statNote("Fill only missing fields on linked titles. Use Edit to find an unlinked title.")) +
    '<button id="apply-many" class="btn pri">' +
    (bulk ? "Preview edits" : "Fill selected") +
    '</button><p id="manager-note" role="status"></p>';
  $("#scope").value = initial;
  let matches = [],
    limit = 50;
  function count() {
    $("#picked").textContent = selected.size + " selected · " + matches.length + " matches";
    $("#apply-many").disabled = !selected.size;
  }
  function draw() {
    const q = $("#manage-q").value.toLowerCase(),
      scope = $("#scope").value,
      gap = $("#gap")?.value;
    matches = pool.filter(
      (e) =>
        (scope === "all" || e.wl === (scope === "wl")) &&
        e.title.toLowerCase().includes(q) &&
        (!gap || issues.get(e.id).includes(gap)),
    );
    $("#manage-rows").innerHTML =
      matches
        .slice(0, limit)
        .map(
          (e) =>
            '<div class="tool-row"><label><input type="checkbox" value="' +
            esc(e.id) +
            '" ' +
            (selected.has(e.id) ? "checked" : "") +
            "><span>" +
            esc(e.title) +
            "<small>" +
            esc(
              [
                e.kind === "film" ? "Film" : "TV",
                e.year,
                e.wl ? "Watchlist" : fmtDate(e.watched),
                bulk ? stars(e.rating) : issues.get(e.id).join(", "),
              ]
                .filter(Boolean)
                .join(" · "),
            ) +
            "</small></span></label>" +
            (bulk ? "" : '<button class="btn sm" data-fix="' + esc(e.id) + '">Edit</button>') +
            "</div>",
        )
        .join("") +
      (matches.length > limit ? '<button id="load-rows" class="btn sm">Show next 50</button>' : "");
    if ($("#load-rows"))
      $("#load-rows").onclick = () => {
        limit += 50;
        draw();
      };
    count();
  }
  $("#manage-rows").onchange = (ev) => {
    const b = ev.target;
    if (b.checked) selected.add(b.value);
    else selected.delete(b.value);
    count();
  };
  $("#manage-rows").onclick = (ev) => {
    if (ev.target.dataset.fix) {
      tool.close();
      openSheet(ev.target.dataset.fix);
    }
  };
  for (const input of box.querySelectorAll("#scope,#manage-q,#gap"))
    input.oninput = () => {
      limit = 50;
      selected.clear();
      draw();
    };
  $("#mark-all").onclick = () => {
    matches.forEach((e) => selected.add(e.id));
    draw();
  };
  $("#mark-none").onclick = () => {
    selected.clear();
    draw();
  };
  draw();
  if (bulk) {
    const field = $("#edit-field");
    field.onchange = () => {
      const k = field.value;
      $("#edit-value").innerHTML =
        k === "genre" || k === "watched"
          ? '<input id="bulk-v" aria-label="New value" type="' +
            (k === "genre" ? "text" : "date") +
            '" placeholder="Genre">'
          : '<select aria-label="New value" id="bulk-v">' +
            (k === "liked"
              ? option("yes", "Like") + option("no", "Unlike")
              : k === "rating"
                ? ratingOpts(0)
                : k === "status"
                  ? Object.entries(STATUS)
                      .map((x) => option(...x))
                      .join("")
                  : handpickedLists()
                      .map((l) => option(l.id, l.name + (l.franchise ? " · Franchise" : "")))
                      .join("")) +
            "</select>";
    };
    field.onchange();
  }
  $("#apply-many").onclick = async () => {
    const chosen = pool.filter((e) => selected.has(e.id)),
      note = $("#manager-note");
    if (!bulk) {
      if (!canLookUp()) {
        note.textContent = lookupHelp("look titles up");
        return;
      }
      const linked = chosen.filter((e) => e.tmdb);
      box.querySelectorAll("input,select,button").forEach((b) => (b.disabled = true));
      let n = 0,
        i = 0;
      for (const e of linked) {
        if (!box.isConnected || !tool.open) break;
        note.textContent = "Checking " + ++i + " of " + linked.length;
        if (await enrichEntry(e.id, true)) n++;
        await lookupPause(200);
      }
      render();
      if (box.isConnected && tool.open) {
        library(mode);
        $("#manager-note").textContent =
          "Updated " +
          n +
          " of " +
          linked.length +
          " linked titles. " +
          (chosen.length - linked.length) +
          " unlinked skipped.";
      }
      return;
    }
    const k = $("#edit-field").value,
      v = $("#bulk-v").value.trim(),
      label = $("#bulk-v").selectedOptions?.[0]?.textContent || v;
    if (!v || (k === "watched" && !okDate(v))) {
      note.textContent = k === "list" ? "Choose or create a list first." : "Enter a valid value.";
      return;
    }
    const list = k === "list" ? handpickedLists().find((l) => l.id === v) : null;
    const changes = [];
    const listKey = list ? keyer([...list.items, ...chosen]) : null,
      have = new Set(list ? list.items.map(listKey) : []);
    for (const e of chosen) {
      if (k === "list") {
        if (!list || have.has(listKey(e))) continue;
        have.add(listKey(e));
      } else if (k === "genre") {
        if (e.genres.some((g) => g.toLowerCase() === v.toLowerCase())) continue;
      } else if (e.wl || (k === "status" && e.kind !== "tv")) continue;
      const patch =
        k === "genre"
          ? { genres: [...e.genres, cleanName(v)] }
          : k === "status"
            ? { status: v, ongoing: v === "watching" }
            : k === "list"
              ? {}
              : { [k]: k === "liked" ? v === "yes" : k === "rating" ? +v : v };
      if (k !== "list" && Object.keys(patch).every((f) => e[f] === patch[f])) continue;
      changes.push({ e, patch });
    }
    if (list && list.items.length + changes.length > 500) {
      note.textContent = "This would exceed the 500 title list limit.";
      return;
    }
    if (!changes.length) {
      note.textContent = "No eligible changes. Check the action and selected titles.";
      return;
    }
    popup(
      "Review bulk changes",
      "<p>" +
        esc($("#edit-field").selectedOptions[0].textContent + " → " + label) +
        "</p>" +
        statNote(
          changes.length +
            " changes · " +
            (chosen.length - changes.length) +
            " unchanged or ineligible.",
        ) +
        '<div class="preview-rows">' +
        changes
          .map(
            ({ e }) =>
              "<div>" + esc(e.title) + " · " + (e.wl ? "Watchlist" : fmtDate(e.watched)) + "</div>",
          )
          .join("") +
        '</div><button class="btn" id="back-edit">Cancel</button> <button class="btn pri" id="commit-many">Apply ' +
        changes.length +
        " changes</button>",
    );
    $("#back-edit").onclick = () => library();
    $("#commit-many").onclick = () => {
      if (changed(chosen) || (list && handpickedLists().find((l) => l.id === v)?.u !== list.u))
        return toolFailure();
      if (
        !transaction(() => {
          if (list)
            saveList({ ...list, items: [...list.items, ...changes.map((x) => normItem(x.e))] }, true);
          else changes.forEach(({ e, patch }) => saveEntry({ ...e, ...patch }, true));
        }, "bulk edit")
      )
        return toolFailure();
      tool.close();
      render();
      toast("Saved " + changes.length + " changes.");
    };
  };
}

function toolFailure() {
  popup(
    "Nothing saved",
    statNote(
      "The library changed or storage was unavailable. Reopen the tool and check the current entries.",
    ),
  );
}

export { library, missing, toolFailure };
