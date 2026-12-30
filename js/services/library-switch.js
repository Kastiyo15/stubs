// Opening or closing an account library. Local only: no diary data is copied,
// uploaded or removed. The reload clears every in-memory trace of the old one.
import { activeLibrary, pointToLibrary } from "../core/library-scope.js";
import { revokeWidgets } from "../myspace/stubs.js";
import { stored } from "../core/storage.js";
import { backupQueue } from "./backups.js";

const NOTICE = "stubs:cloud:notice";
const settle = (promise) => Promise.race([promise, new Promise((done) => setTimeout(done, 3000))]);

// `home` also lands on Home, for someone who has just signed in.
export async function switchLibrary(library, notice = "", home = false) {
  // Widget consent was given for the library being closed, not the next one.
  await settle(revokeWidgets());
  await settle(backupQueue);
  await settle(stored());
  pointToLibrary(library);
  try { sessionStorage.setItem(NOTICE, notice); } catch {}
  if (home) history.replaceState(null, "", location.pathname + location.search + "#/home");
  location.reload();
}
export function takeNotice() {
  try {
    const text = sessionStorage.getItem(NOTICE) || "";
    sessionStorage.removeItem(NOTICE);
    return text;
  } catch { return ""; }
}
export { activeLibrary };
