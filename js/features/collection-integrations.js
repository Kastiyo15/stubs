import { scrollPage } from "../core/page-scroll.js";
import { collectionLink, collectionContinuationSection } from "../components/collection-links.js";
import { trail } from "../components/dialog.js";
import { saveTrail, trailBack } from "../components/sheets.js";
import { collectionId } from "../core/collection-model.js";
import { collectionContinuations } from "../core/collection-integration.js";
import { collectionFilters, hiddenCollectionIds } from "../core/collection-overview.js";
import { discoverPolicy } from "../core/discover-preferences.js";
import { nopeSet } from "../core/discovery-feedback.js";
import { $ } from "../core/dom.js";
import { raw } from "../core/library.js";
import { render } from "../core/navigation.js";
import { readPref } from "../core/preferences.js";
import { editor, ui, viewState } from "../core/state.js";
import { collectionDetail, collectionForMovie, collectionSnapshot } from "../services/collections.js";
import { openCollectionDetail } from "./collection-panel.js";

export const hiddenCollections = () => hiddenCollectionIds(readPref("hiddenCollections", []));
export function continuationSection(id, { discover = false, preferences = null, represented = new Set(), representedFranchises = new Set() } = {}) {
  const rows = collectionContinuations(collectionSnapshot().collections, {
    hidden: hiddenCollections(), discover, represented, representedFranchises, policy: preferences ? discoverPolicy(preferences) : null,
    excluded: discover ? nopeSet() : new Set(),
  });
  return { html: collectionContinuationSection(rows, id), ids: rows.map(c => c.next.id) };
}

export function refreshTitleCollection() {
  const slot = $("#detail-collection"), e = editor.detail;
  if (!slot || editor.sheetKind !== "detail" || e?.kind !== "film") return;
  const c = collectionForMovie(e.tmdb);
  const markup = c ? collectionLink(c) : "";
  if (slot.dataset.markup === markup) return;
  slot.dataset.markup = markup;
  slot.innerHTML = markup;
  slot.hidden = !markup;
}

export function openLinkedCollection(id, { source = null, ref = null } = {}) {
  id = collectionId(id);
  if (!id) return;
  const c = collectionDetail(id, raw(), undefined, ref);
  if (!c) return;
  if (editor.sheetKind === "collection" && editor.collection?.id === id) return;
  if (editor.sheetKind) {
    if (trail.at(-1)?.kind === "collection" && trail.at(-1).collection?.id === id) return trailBack();
    saveTrail();
  }
  return openCollectionDetail(id, { source, ref: c });
}

export function handleCollectionIntegration(button) {
  if (button.dataset.openCollection) return openLinkedCollection(button.dataset.openCollection, { source: button });
  if (button.dataset.collectionsView) {
    const filter = button.dataset.collectionsView;
    ui.collectionFilter = collectionFilters.includes(filter) ? filter : "all";
    ui.collectionQuery = "";
    ui.ltab = "collections";
    viewState.smartDetail = null;
    ui.view = "lists";
    render();
    scrollPage(0);
    $("#collections-query")?.focus({ preventScroll: true });
    return;
  }
  return false;
}
