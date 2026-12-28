// Downloads everything stored in the signed-in account as one Stubs backup.
import { popup } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { esc } from "../core/dom.js";
import { activeLibrary } from "../core/library-scope.js";
import { readConflicts, waiting } from "../services/account-sync.js";
import { accountAccess } from "../services/cloud-account.js";
import { syncNow } from "../services/sync.js";
import { statNote } from "../stats/charts.js";
import { backupFile, download } from "./import-export.js";

const plural = (n, one, many) => n.toLocaleString() + " " + (n === 1 ? one : many);
let running = false;
// `next` adds a button to carry on with whatever offered the download.
export async function exportAccount(next) {
  if (running) return;
  const access = accountAccess();
  const show = (title, body) => {
    popup(title, body + (next ? '<button type="button" class="btn" id="export-next">' + next.label + "</button>" : ""));
    if (next) document.getElementById("export-next").onclick = next.run;
  };
  if (!access) return show("Download account data", statNote("Your account can’t be reached right now. Check your connection, then try again. Export diary, under Library, works offline."));
  running = true;
  toast("Collecting everything in your account…");
  try {
    if (activeLibrary) await syncNow();
    const { entries, lists, tomb, preferences, other } = await access.provider.everything();
    const choices = activeLibrary ? readConflicts() : [], left = activeLibrary ? waiting() : 0;
    download(backupFile({ type: "account", account: access.library.email, entries, lists, tomb, preferences,
      ...(choices.length ? { choices } : {}), ...(Object.keys(other).length ? { other } : {}) }), "stubs-account");
    show("Account data downloaded", statNote(plural(entries.length, "entry", "entries") + " and " + plural(lists.length, "list", "lists") + " from " + esc(access.library.email || "your account") +
      ", with your preferences. The file is readable by anyone who has it, so keep it somewhere private. It contains no passwords or API keys.") +
      statNote("To restore it, open the library you want it in, then choose Import under Settings, Library.") +
      (left ? statNote(plural(left, "change", "changes") + " in this browser haven’t synced, so they aren’t in the file. Export diary, under Library, includes them.") : ""));
  } catch (e) {
    show("Download account data", statNote(esc(e.message) + " Nothing was downloaded."));
  } finally { running = false; }
}
