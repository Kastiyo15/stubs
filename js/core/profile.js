// Rules for a profile, shared by the page and its tests. The database enforces
// the same ones (supabase/migrations/202612280006_soc1a.sql).
import { okRating, safeImg } from "./validation.js";

export const LEVELS = [["me", "Only me"], ["friends", "Friends"], ["everyone", "Everyone on Stubs"]];
export const PARTS = [
  ["favourites", "Favourite films and shows", "The ones you pick for your profile."],
  ["activity", "Watched titles, ratings and activity", "Titles, dates, stars, likes, rewatches and your most watched genres."],
  ["reviews", "Reviews", "Only shown to people who can also see your activity."],
  ["watchlist", "Watchlist", "Titles only. Your notes stay private."],
  ["badges", "Badges", "The ones you’ve earned, with their dates. Viewings hidden from friends never count."],
  ["stats", "Stats", "Totals, actors, directors, decades and countries. No titles or exact dates."],
  ["level", "Level", "Your level, rank and XP, and a place in your friends’ monthly table. Viewings hidden from friends never count."],
];
// What the window for a new profile has chosen to begin with. A profile that already
// exists keeps its own choices: one that was never made still counts as Only me.
export const STARTING = { favourites: "friends", activity: "friends", reviews: "friends", watchlist: "me", badges: "friends", stats: "friends", level: "friends" };
export const PER_KIND = 4, BIO = 300, PHOTO = 60000;
// Anything missing or unknown is private, as it is in the database.
export const levelOf = (choices, key) => (LEVELS.some(([k]) => k === choices?.[key]) ? choices[key] : "me");
export const okUsername = (v) => /^[a-z0-9_]{3,20}$/.test(v);
export const cleanUsername = (v) => String(v || "").trim().replace(/^@/, "").toLowerCase();
export const suggestUsername = (name) => String(name || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 20);
// Only the small JPEG this app makes. Never a link, which could track who looks.
export const safePhoto = (v) => (typeof v === "string" && v.length <= PHOTO && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v) ? v : "");
export const isPrivate = (e) => e.priv === true;

const linked = (e) => Number.isSafeInteger(e.tmdb) && e.tmdb > 0;
export const favouriteKey = (x) => x.kind + "#" + x.tmdb;
// Titles that can go on a profile: watched, linked to TMDB and not private.
export function pickable(entries) {
  const found = new Map();
  for (const e of entries) {
    if (e.wl || !linked(e) || isPrivate(e)) continue;
    const key = favouriteKey(e), had = found.get(key);
    found.set(key, { key, kind: e.kind, tmdb: e.tmdb, title: had?.title || e.title, year: had?.year || e.year, po: had?.po || safeImg(e.po),
      fav: !!(had?.fav || e.fav), rating: Math.max(had?.rating || 0, okRating(e.rating)) });
  }
  return [...found.values()].sort((a, b) => b.fav - a.fav || b.rating - a.rating || a.title.localeCompare(b.title));
}
// What choosing Friends for activity and reviews would make visible.
export function shareable(entries, from = "") {
  const rows = entries.filter((e) => !e.wl && !isPrivate(e) && (!from || (e.watched && e.watched >= from)));
  return { ratings: rows.filter((e) => e.rating > 0).length, reviews: rows.filter((e) => String(e.review || "").trim()).length };
}
