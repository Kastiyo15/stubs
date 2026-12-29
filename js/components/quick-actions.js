import { pageScrollY } from "../core/page-scroll.js";
import { candidateFromItem, candidateTitle } from "../core/title-candidates.js";
import { openQuickLog } from "../features/quick-log.js";
import { setPriority, toggleUpNext } from "../features/up-next.js";
import { PRIORITIES } from "../core/viewing-context.js";
import { addWl } from "../features/metadata.js";
import { openCandidateLog } from "../features/candidate-actions.js";
import { suggestionInfo } from "../features/suggestion-details.js";
import { openDetail } from "../features/title-details.js";
import { markCard } from "./review-motion.js";
import { popMenu, exitMenu } from "../core/motion.js";
import { toast } from "./toast.js";
import { $, esc } from "../core/dom.js";
import { raw } from "../core/library.js";
import { handpickedLists, withoutListItem } from "../core/lists.js";
import { fmtDate, uid } from "../core/format.js";
import { copyName } from "../core/smart-list-model.js";
import { smartEdit, smartLists } from "../features/smart-lists.js";
import { revealListType } from "../pages/lists.js";
import { render } from "../core/navigation.js";
import { isFav, setFav } from "../features/favourites.js";
import { addToList, newList, openList } from "../features/list-editor.js";
import { openSheet } from "../features/review-editor.js";
import { removeEntry, saveEntry, removeList, saveList, transaction } from "../services/writes.js";

/* ---------- quick actions menu (the ⋯ on cards) ---------- */
let qm = null;

const ic = (p) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + p + "</svg>";

const QIC = {
  dots: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  edit: '<path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19z"/>',
  crown: '<path d="M4 18h16M5 18L3.5 8l5 4L12 5l3.5 7 5-4L19 18"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  again: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>',
  list: '<path d="M4 6h11M4 12h8M4 18h8M17 14v6M14 17h6"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  queue: '<path d="M4 6h16M4 12h10M4 18h10M18 11v8M15 16l3 3 3-3"/>',
  flag: '<path d="M6 21V4h12l-3 4 3 4H6"/>',
  pin: '<path d="m9 3 9 9-3 1-2 5-3-3-6 6 6-6-3-3 5-2z"/>',
};

function qaBtn(e, collection) {
  return (
    '<button type="button" class="qa" data-qa="' +
    esc(e.id || "") +
    '"' + (collection ? ' data-qa-context="' + (collection.scope || (collection.custom ? "custom" : "smart")) + '"' +
      (collection.custom ? ' data-qa-collection="' + esc(collection.id) + '" data-qa-index="' +
        e.itemIndex + '" data-qa-membership="' + esc(JSON.stringify(collection.item)) + '"' : "") : "") +
    ' aria-label="Quick actions for ' +
    esc(e.title) +
    '" aria-haspopup="menu" aria-expanded="false">' +
    ic(QIC.dots) +
    "</button>"
  );
}

function smartQaBtn(l) {
  return '<button type="button" class="qa smart-menu" data-qa="' + esc(l.id) +
    '" data-qa-list aria-label="Actions for ' + esc(l.name) + '" aria-haspopup="menu" aria-expanded="false">' +
    ic(QIC.dots) + '</button>';
}

function qItem(act, icon, label, cls) {
  return (
    '<button type="button" role="menuitem" class="qi' +
    (cls || "") +
    '" data-qact="' +
    act +
    '">' +
    ic(icon) +
    "<span>" +
    label +
    "</span></button>"
  );
}

function collectionLists() { return [...smartLists(), ...handpickedLists()]; }

function smartBody() {
  const l = collectionLists().find((x) => x.id === qm.id);
  if (!l) return "";
  if (qm.mode === "confirm")
    return '<p class="qt">Delete <b>' + esc(l.name) + '</b>? Your titles will stay in your library.</p>' +
      '<div class="qb"><button type="button" role="menuitem" class="btn sm" data-qact="back">Cancel</button>' +
      '<button type="button" role="menuitem" class="btn sm dng" data-qact="delete-yes">Delete</button></div>';
  return qItem("edit", QIC.edit, l.rule ? "Edit rules" : l.franchise ? "Edit franchise" : "Edit list") +
    qItem("duplicate", QIC.copy, l.franchise ? "Duplicate franchise" : "Duplicate list") +
    qItem("pin", QIC.pin, l.pinned ? (l.franchise ? "Unpin franchise" : "Unpin list") : (l.franchise ? "Pin franchise" : "Pin list"), l.pinned ? " on" : "") +
    '<div class="qsep"></div>' + qItem("confirm", QIC.trash, "Delete…", " dng");
}

function qBody() {
  if (qm.smart) return smartBody();
  const e = raw().find((x) => x.id === qm.id);
  const custom = qm.context === "custom";
  const item = qm.membership;
  if (custom && !currentMembership()) return "";
  if (!e && !custom) return "";
  const nm = esc(custom ? item.title : e.title);
  if (custom && qm.mode === "confirm")
    return '<p class="qt">Remove <b>' + nm + '</b> from this list? Your diary and watchlist will stay unchanged.</p>' +
      '<div class="qb"><button type="button" role="menuitem" class="btn sm" data-qact="back">Cancel</button>' +
      '<button type="button" role="menuitem" class="btn sm dng" data-qact="remove-membership">Remove</button></div>';
  const destructive = custom
    ? '<div class="qsep"></div>' + qItem("confirm", QIC.trash, handpickedLists().some(l=>l.franchise&&l.id===qm.collection)?"Remove from this franchise…":"Remove from this list…", " dng")
    : qm.context ? "" : '<div class="qsep"></div>' +
        qItem("confirm", QIC.trash, e.wl ? "Remove from watchlist…" : e.watched ? "Delete viewing…" : "Remove watched title…", " dng");
  if (qm.mode === "confirm") {
    const w = e.wl ? "Remove" : "Delete";
    return (
      '<p class="qt">' +
      w +
      " <b>" +
      nm +
      "</b>" +
      (e.wl ? " from your watchlist?" : e.watched ? " viewing? Other viewings and lists will stay unchanged." : " from Watched? Other logs and lists will stay unchanged.") +
      '</p><div class="qb"><button type="button" role="menuitem" class="btn sm" data-qact="back">Cancel</button><button type="button" role="menuitem" class="btn sm dng" data-qact="delete-yes">' +
      w +
      "</button></div>"
    );
  }
  if (qm.mode === "lists") {
    const ls = handpickedLists().filter(l => l.id !== qm.collection).sort((a, b) => b.u - a.u);
    return (
      qItem("back", QIC.back, "Back") +
      '<div class="qsep"></div>' +
      ls
        .map(
          (l) =>
            '<button type="button" role="menuitem" class="qi" data-qact="list-add" data-l="' +
            esc(l.id) +
            '">' +
            ic(QIC.list) +
            "<span>" +
            esc(l.name + (l.franchise ? " · Franchise" : "")) +
            "</span></button>",
        )
        .join("") +
      qItem("list-new", QIC.plus, "New list…") + qItem("franchise-new", QIC.plus, "New franchise…")
    );
  }
  if (qm.mode === "priority" && e?.wl)
    return qItem("back", QIC.back, "Back") + '<div class="qsep"></div>' + Object.entries(PRIORITIES).map(([k, t]) =>
      '<button type="button" role="menuitem" class="qi' + ((e.prio || "normal") === k ? " on" : "") + '" data-qact="set-priority" data-v="' + k + '">' + ic((e.prio || "normal") === k ? QIC.check : QIC.flag) + "<span>" + t + "</span></button>").join("");
  if (!e) return qItem("view", QIC.check, "View title") +
    qItem("log", QIC.check, "Log title") + qItem("watchlist", QIC.plus, "Add to watchlist") +
    qItem("lists", QIC.list, "Add to list…") + destructive;
  if (e.wl)
    return (
      qItem("view", QIC.check, "View title") +
      qItem("log", QIC.check, "Log title") +
      qItem("queue", QIC.queue, e.upnext ? "Remove from Up next" : "Add to Up next", e.upnext ? " on" : "") +
      qItem("priority", QIC.flag, "Priority: " + PRIORITIES[e.prio || "normal"]) +
      qItem("edit", QIC.edit, "Edit watchlist item") +
      qItem("lists", QIC.list, "Add to list…") +
      destructive
    );
  const fv = isFav(e);
  return (
    qItem("view", QIC.check, "View title") +
    qItem("edit", QIC.edit, e.watched ? "Edit viewing" : "Edit watched title") +
    qItem("fav", QIC.crown, fv ? "Remove from favourites" : "Add to favourites", fv ? " on" : "") +
    qItem("like", QIC.heart, (e.liked ? "Unlike viewing" : "Like viewing") + (qm.context && e.watched ? " · " + esc(fmtDate(e.watched)) : ""), e.liked ? " on" : "") +
    qItem("again", QIC.again, e.watched ? "Log another viewing" : "Log a viewing") +
    qItem("lists", QIC.list, "Add to list…") +
    destructive
  );
}

function placeQM() {
  const m = $("#qmenu");
  if (!qm || !m) return;
  const r = qm.btn.getBoundingClientRect(),
    w = m.offsetWidth,
    h = m.offsetHeight;
  let x = r.right - w,
    y = r.bottom + 6;
  if (x + w > innerWidth - 8) x = innerWidth - w - 8;
  if (x < 8) x = 8;
  if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 6);
  y = Math.max(8, Math.min(y, innerHeight - h - 8));
  m.style.left = x + "px";
  m.style.top = y + "px";
}

// Keep the menu anchored through scroll anchoring or responsive reflow.
// If the originating card leaves the viewport, dismiss it instead of floating.
function syncQMPosition() {
  if (!qm) return;
  const r = qm.btn.getBoundingClientRect();
  if (!qm.btn.isConnected || !r.width || r.bottom <= 0 || r.top >= innerHeight ||
      r.right <= 0 || r.left >= innerWidth) return closeQM(false);
  placeQM();
}

function paintQM() {
  const m = $("#qmenu");
  if (!qm || !m) return;
  const b = qBody();
  if (!b) return closeQM(false);
  m.innerHTML = b;
  m.hidden = false;
  placeQM();
  popMenu(m, qm.btn.getBoundingClientRect());
  const f = m.querySelector(qm.mode === "confirm" ? '[data-qact="back"]' : "button");
  if (f) f.focus({ preventScroll: true });
}

function currentMembership() {
  const list = handpickedLists().find((l) => l.id === qm.collection);
  return withoutListItem(list, qm.index, qm.membership);
}

function openQM(btn) {
  if (qm && qm.btn === btn) return closeQM(true);
  if (qm) closeQM(false);
  qm = { id: btn.dataset.qa, btn: btn, smart: btn.hasAttribute("data-qa-list"), mode: "main", sy: pageScrollY(),
    context: btn.dataset.qaContext, collection: btn.dataset.qaCollection, index: Number(btn.dataset.qaIndex),
    membership: btn.dataset.qaMembership ? JSON.parse(btn.dataset.qaMembership) : null };
  btn.setAttribute("aria-expanded", "true");
  paintQM();
}

function closeQM(refocus) {
  const m = $("#qmenu");
  if (m) {
    exitMenu(m);
    m.classList.remove("menu-enter");
    m.hidden = true;
    m.innerHTML = "";
  }
  if (!qm) return;
  const b = qm.btn;
  qm = null;
  b.setAttribute("aria-expanded", "false");
  if (refocus && document.contains(b)) b.focus({ preventScroll: true });
}

function refocusQA(id) {
  setTimeout(() => {
    const b = [...document.querySelectorAll('.qa[data-qa="' + CSS.escape(id) + '"]')]
      .find(n => n.getClientRects().length);
    if (b) b.focus({ preventScroll: true });
  }, 0);
}

function smartAction(a) {
  const l = collectionLists().find((x) => x.id === qm.id);
  if (!l) return closeQM(false);
  if (a === "back" || a === "confirm") {
    qm.mode = a === "back" ? "main" : "confirm";
    return paintQM();
  }
  if (a === "edit") {
    closeQM(true);
    return l.rule ? smartEdit(l) : openList(l.id);
  }
  closeQM(false);
  let focusId = l.id;
  if (a === "pin") {
    if (!saveList({ ...l, pinned: !l.pinned })) return refocusQA(l.id);
    render();
    toast(l.pinned ? "List unpinned." : "List pinned.");
  } else if (a === "duplicate") {
    const copy = { ...l, id: uid(), name: copyName(l.name, collectionLists()), pinned: false, items: l.rule ? [] : structuredClone(l.items) };
    if (!saveList(copy)) return refocusQA(l.id);
    focusId = copy.id;
    revealListType(l.rule ? "smart" : l.franchise ? "franchises" : "custom");
    render();
    toast(l.franchise ? "Franchise duplicated." : "List duplicated.");
  } else if (a === "delete-yes") {
    if (!removeList(l.id)) return refocusQA(l.id);
    render();
    $("#fab").focus({ preventScroll: true });
    return;
  }
  refocusQA(focusId);
}

function qAction(a, t) {
  if (!qm) return;
  if (qm.smart) return smartAction(a);
  const e = raw().find((x) => x.id === qm.id);
  if (qm.context === "custom") {
    const updated = currentMembership();
    if (!updated) {
      closeQM(false);
      render();
      return toast("This list changed. Open the menu again.");
    }
    if (a === "remove-membership") {
      closeQM(false);
      if (transaction(() => saveList(updated, true), "Removed from list")) {
        render();
        toast("Removed from this list.");
        $("#fab").focus({ preventScroll: true });
      }
      return;
    }
    if (a === "delete-yes") return closeQM(false);
  }
  if (qm.context && qm.context !== "custom" && (a === "delete-yes" || a === "confirm")) return closeQM(false);
  if (!e && qm.context !== "custom") return closeQM(false);
  if (a === "back") {
    qm.mode = "main";
    return paintQM();
  }
  if (a === "lists") {
    qm.mode = "lists";
    return paintQM();
  }
  if (a === "confirm" || a === "priority") {
    qm.mode = a;
    return paintQM();
  }
  if (a === "queue" || a === "set-priority") {
    const id = qm.id, v = t.dataset.v;
    closeQM(false);
    if (a === "queue") toggleUpNext(id); else setPriority(id, v);
    return refocusQA(id);
  }
  const item = e || qm.membership;
  const id = e?.id;
  if (a === "view") {
    closeQM(true);
    return e ? openDetail(id) : suggestionInfo(candidateFromItem(item), { feedback: false });
  }
  if (a === "watchlist" && !e) {
    closeQM(true);
    if (addWl(candidateFromItem(item))) { render(); toast("Added to Watchlist."); }
    return;
  }
  if (a === "edit" && e) {
    closeQM(true);
    return openSheet(id);
  }
  if (a === "log") {
    closeQM(true);
    return e?.wl ? openQuickLog(e.id) : e ? openSheet(null, { fromWl: e }) : openCandidateLog(candidateFromItem(item));
  }
  if (a === "again" && e && !e.wl) {
    closeQM(true);
    return e.watched ? openSheet(null, { again: e }) : openSheet(id, { logHistory: true });
  }
  if (a === "fav" && e && !e.wl) {
    const on = !isFav(e);
    closeQM(false);
    if (setFav(e, on)) {
      render();
      markCard(id,"fav",on);
      toast(on ? "Added to favourites." : "Removed from favourites.");
    }
    return refocusQA(id);
  }
  if (a === "like" && e && !e.wl) {
    closeQM(false);
    if (saveEntry(Object.assign({}, e, { liked: !e.liked }))) {
      render();
      markCard(id,"liked",!e.liked);
      toast(e.liked ? "Removed the like." : "Marked as liked.");
    }
    return refocusQA(id);
  }
  if (a === "list-add") {
    const target=handpickedLists().find(x=>x.id===t.dataset.l), r = addToList(t.dataset.l, item),
      nm = target?.name || "list";
    closeQM(true);
    if (r === "failed") return;
    if (r === "added" && target?.franchise) { render(); refocusQA(e?.id || ""); }
    return toast(
      r === "added"
        ? "Added to “" + nm + "”."
        : r === "dup"
          ? "Already in “" + nm + "”."
          : "Couldn’t add to that list.",
    );
  }
  if (a === "list-new" || a === "franchise-new") {
    closeQM(false);
    return newList(item,{franchise:a === "franchise-new"});
  }
  if (a === "delete-yes" && e && !qm.context) {
    closeQM(false);
    if (removeEntry(id)) {
      render();
      toast(e.wl ? "Removed from your watchlist." : "Deleted.");
    }
    return;
  }
}

export { closeQM, openQM, qAction, qaBtn, smartQaBtn, qm, syncQMPosition };
