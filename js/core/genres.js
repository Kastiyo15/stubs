import { toast } from "../components/toast.js";
import { $, RM } from "./dom.js";
import { render } from "./navigation.js";
import { addWl } from "../features/metadata.js";
import { drawSug, nopeAdd, paintSug, saveSug, sug, sugDef, sugRun } from "../features/suggestions.js";

/* ---------- watchlist suggestions ---------- */
const SUGK = "stubs:sug",
  NOPE = "stubs:nope";

const GM = {
  Action: 28,
  Adventure: 12,
  Animation: 16,
  Comedy: 35,
  Crime: 80,
  Documentary: 99,
  Drama: 18,
  Family: 10751,
  Fantasy: 14,
  History: 36,
  Horror: 27,
  Music: 10402,
  Mystery: 9648,
  Romance: 10749,
  "Sci-Fi": 878,
  Thriller: 53,
  War: 10752,
  Western: 37,
};

const GT = {
  Action: 10759,
  Adventure: 10759,
  Animation: 16,
  Comedy: 35,
  Crime: 80,
  Documentary: 99,
  Drama: 18,
  Family: 10751,
  Fantasy: 10765,
  Mystery: 9648,
  Reality: 10764,
  "Sci-Fi": 10765,
  War: 10768,
  Western: 37,
};

const GNAME = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Sci-Fi",
  10770: "TV Movie",
  53: "Thriller",
  10752: "War",
  37: "Western",
  10759: "Action & Adventure",
  10762: "Kids",
  10763: "News",
  10764: "Reality",
  10765: "Sci-Fi & Fantasy",
  10766: "Soap",
  10767: "Talk",
  10768: "War & Politics",
};

function handleSuggestions(t, a) {
  if (a === "sug-jump") {
    const d = $("#sug-d");
    if (d) {
      d.open = true;
      d.querySelector("summary").focus({ preventScroll: true });
      d.scrollIntoView({ behavior: RM.matches ? "auto" : "smooth", block: "start" });
    }
    return;
  }
  if (t.dataset.sm) {
    sug.mode = t.dataset.sm;
    saveSug();
    return paintSug();
  }
  if (t.dataset.sk) {
    sug.kind = t.dataset.sk;
    saveSug();
    return paintSug();
  }
  if (t.dataset.sg) {
    const g = t.dataset.sg,
      i = sug.genres.indexOf(g);
    if (i >= 0) sug.genres.splice(i, 1);
    else sug.genres.push(g);
    saveSug();
    return paintSug();
  }
  if (a === "sug-go") return sugRun(false);
  if (a === "sug-more") return sugRun(true);
  if (a === "sug-clear") {
    Object.assign(sug, sugDef(), {
      items: [],
      msg: "",
      err: false,
      more: false,
      busy: false,
      page: 1,
      seq: sug.seq + 1,
    });
    saveSug();
    return paintSug();
  }
  if (a === "sug-add") {
    const c = sug.items[+t.dataset.i];
    if (!c || c.added) return;
    if (!addWl({ title: c.title, kind: c.kind, year: c.year, id: c.id, po: c.po })) return;
    c.added = true;
    render();
    return toast("Added to your watchlist.");
  }
  if (a === "sug-no") {
    const c = sug.items[+t.dataset.i];
    if (!c) return;
    nopeAdd(c.kind + c.id);
    sug.items.splice(+t.dataset.i, 1);
    return drawSug();
  }
  return false;
}

export { GM, GNAME, GT, NOPE, SUGK, handleSuggestions };
