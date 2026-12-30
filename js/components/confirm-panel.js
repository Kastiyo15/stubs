// Asks before something that is hard to take back. run(open) returns true once it is
// done; open() says whether the window is still up, because the reader may have moved on.
import { esc } from "../core/dom.js";
import { popup, tool } from "./dialog.js";

export function confirmPanel(title, note, label, run) {
  popup(title, '<p class="hint">' + esc(note) + '</p><div class="cloud-actions friend-confirm"><button type="button" class="btn danger" id="confirm-yes">' + esc(label) + '</button> <button type="button" class="btn" id="confirm-no">Cancel</button></div>');
  tool.querySelector("#confirm-no").onclick = () => tool.close();
  tool.querySelector("#confirm-yes").onclick = async ({ target: yes }) => {
    yes.disabled = true;
    const done = await run(() => tool.open && yes.isConnected);
    if (!yes.isConnected) return;
    if (done) tool.close();
    else yes.disabled = false;
  };
}
