import { readPreferenceRaw } from "./preference-store.js";
// Shared runtime state. Only the store and configuration are persisted as app data.

/* ---------- state ---------- */
const ui = {
  view: "diary",
  facet: null,
  fav: false,
  lq: "",
  ltab: "all",
  lkind: "all",
  lsort: "recent",
  franchiseFilter: "all",
  franchiseSort: "priority",
  collectionQuery: "",
  collectionFilter: "all",
  collectionSort: "priority",
  cm: "",
  cd: "",
  watching: false,
  seenq: "",
  seenkind: "all",
  seenstatus: "all",
  seenextra: {},
  seenFacet: null,
  seensort: "title",
  seenlayout: "poster",
  wq: "",
  wkind: "all",
  wgenre: "",
  wextra: {},
  wsort: "added",
  q: "",
  kind: "all",
  liked: false,
  fy: "all",
  fm: "all",
  fr: "any",
  diaryLog: "all",
  sort: "recent",
  year: "all",
  skind: "all",
  layout: (() => {
    try {
      const v = readPreferenceRaw("layout");
      return v === "list" || v === "poster" || v === "calendar" ? v : "grid";
    } catch (e) {
      return "grid";
    }
  })(),
};

const appState = { store: null, config: null };

const editor = {
  draft: null,
  sheetKind: null,
  lastFocus: null,
  rateDrag: false,
  epsOpen: false,
  epsData: null,
  results: [],
  searchTimer: 0,
  episodeDraft: null,
  person: null,
  collection: null,
  collectionReturn: null,
  detail: null,
  suggestion: null,
};

const syncState = { message: "", failed: false, remoteBytes: null };

const viewState = {
  undoTime: 0,
  undoTimer: 0,
  settingsBuilt: false,
  recommendations: [],
  homeContinuationKeys: [],
  recommendationRequest: 0,
  list: null,
  smartDetail: null,
  // The page open inside Friends, or null for its overview (see friendHash).
  friendPage: null,
  // The tab or page open inside Profile, "" for its first one (see profilePages in routes.js).
  profilePage: "",
  // The year or month in review open inside Stats, or null.
  summary: null,
  lres: [],
  listTimer: 0,
  listQuery: "",
  genreOrder: "count",
  personMin: 3,
};

export { appState, editor, syncState, ui, viewState };
