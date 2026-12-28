// How this browser looks films and TV up: with the person's own TMDB key if they
// saved one, otherwise through the shared service for people who are signed in.
// The shared key stays on the server (supabase/functions/stubs-film/index.ts).
import { appState } from "../core/state.js";
import { net } from "./network.js";

const RETRY_OFF = 10 * 60000;
let state = () => ({}), session = async () => null;
let unavailable = 0, pausedUntil = 0;
// Given the account's functions at startup, so nothing here depends on them.
export function connectFilmAccess(cloudState, filmSession) { state = cloudState; session = filmSession; }

const ownKey = () => appState.config?.tmdb?.trim() || "";
const shared = () => { const s = state(); return !!(s.signedIn && s.config) && Date.now() > unavailable; };
export const usingSharedLookups = () => !ownKey() && shared();
export const canLookUp = () => !!ownKey() || shared();
// Changes whenever the source does, so answers and pages from the last one aren't reused.
export const lookupSource = () => ownKey() || (shared() ? "shared:" + state().accountId : "");
// What to do when nothing can be looked up. `then` finishes the sentence.
export function lookupHelp(then = "look titles up") {
  const s = state();
  if (s.signedIn && s.config) return "Shared film lookups are unavailable right now. Try again later, or add your own TMDB key in Settings to " + then + ".";
  return (s.supported && s.config ? "Sign in to your account, or add a TMDB key in Settings, to " : "Add a TMDB key in Settings to ") + then + ".";
}
// Where in Settings that can be done.
export const lookupTab = () => { const s = state(); return s.supported && s.config && !s.signedIn ? "account" : "connections"; };
export function lookupFailed() {
  return ownKey() ? "Couldn’t reach TMDB. Check your API key in Settings." : "Couldn’t look titles up. Check your connection and try again.";
}

const problem = (message, status) => Object.assign(new Error(message), { status });
const waitText = (seconds) => seconds > 5400 ? "tomorrow" : seconds > 90 ? "in " + Math.ceil(seconds / 60) + " minutes" : "in a minute";
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

// The gap between lookups in a long run, such as filling in missing details. Slower
// when shared, so a run stays inside the per-minute allowance with room to spare.
export const lookupPause = (ms) => pause(usingSharedLookups() ? Math.max(ms, 700) : ms);

export async function sharedLookup(path, params = {}) {
  for (let attempt = 0; ; attempt++) {
    if (!shared()) throw problem(lookupHelp());
    if (globalThis.navigator?.onLine === false) throw problem("You’re offline.");
    if (Date.now() < pausedUntil) throw problem("That’s a lot of lookups. Try again " + waitText((pausedUntil - Date.now()) / 1000) + ".", 429);
    const access = await session();
    if (!access) throw problem("Couldn’t reach your account. Check your connection, or sign in again.", 401);
    const body = { path, params: "query" in params ? { ...params, query: [...String(params.query)].slice(0, 200).join("") } : params };
    const r = await net(access.url + "/functions/v1/stubs-film", { method: "POST", body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", apikey: access.key, Authorization: "Bearer " + access.token } }, "the film lookup service");
    if (r.ok) return r.json();
    const { error, seconds } = await r.json().catch(() => ({}));
    if (r.status === 429) {
      const wait = Number(seconds) || 2;
      // Brief waits happen when several people look things up at once.
      if (wait <= 3 && attempt < 3) { await pause(wait * 1000 * (0.6 + Math.random() * 0.8)); continue; }
      if (wait > 3) pausedUntil = Date.now() + wait * 1000;
      throw problem("That’s a lot of lookups. Try again " + waitText(wait) + ".", 429);
    }
    if (r.status === 401) throw problem("Your sign-in has ended. Sign in again to look titles up.", 401);
    // Turned off, or not installed on this project. A missing lookup says "missing".
    if (error === "off" || error === "setup" || (r.status === 404 && error !== "missing")) {
      unavailable = Date.now() + RETRY_OFF;
      throw problem(lookupHelp(), 503);
    }
    throw problem(r.status === 404 ? "TMDB doesn’t list that any more." : "The film lookup service had a problem. Try again.", r.status);
  }
}
