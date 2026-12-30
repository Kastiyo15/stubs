// What to say when opening or saving the library needed something unusual.
import { popup, tool } from "../components/dialog.js";
import { $ } from "../core/dom.js";

const BACKUPS = " Copies are in Settings, Library, Backups.";
const MESSAGES = {
  stopped: ["Your library has outgrown the old storage", "It’s now saved only in this browser’s larger storage, which has plenty of room. The older copy stays on this device but has stopped updating, so please don’t go back to an older version of Stubs."],
  "old-version": ["Changes from an older version were kept", "This library was edited in an older version of Stubs. Those edits are here, and the library as it was before them is in Backups."],
  combined: ["Two copies were combined", "This library was edited in an older version of Stubs after its old copy had stopped updating. Stubs combined both copies and kept the newest version of each title." + BACKUPS],
  earlier: ["An earlier copy was opened", "The latest save couldn’t be read, so Stubs opened the most recent copy it could. Check your recent changes. If something is missing, look in Settings, Library, Backups, or sync with your account."],
  "lost-last": ["Your last change may be missing", "Stubs closed before a large change was stored. Check your recent changes. If something is missing, look in Settings, Library, Backups, or sync with your account."],
};
export function storeNotice(kind) {
  const [title, text] = MESSAGES[kind];
  const show = () => popup(title, "<p>" + text + "</p>" + '<div class="cloud-actions"><button type="button" class="btn pri" id="store-ok">OK</button></div>');
  // Wait for any open window or form rather than replace it.
  const open = () => {
    if (document.querySelector("dialog[open]") || document.hidden) return setTimeout(open, 1500);
    show();
    const ok = $("#store-ok");
    if (ok) ok.onclick = () => tool.close();
  };
  setTimeout(open, 600);
}
// Ask the browser not to clear this site when space runs low. Browsers that ask the
// person first are only asked once; the others decide by themselves.
export async function askToKeep() {
  const { storage } = navigator, ASKED = "stubs:keep-asked";
  try {
    if (!storage?.persist || (await storage.persisted())) return;
    const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    if (localStorage.getItem(ASKED) && !installed) return;
    localStorage.setItem(ASKED, "yes");
    await storage.persist();
  } catch {}
}
