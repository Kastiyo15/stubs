// Sending a title to friends, with a short note.
import { popup, tool } from "../components/dialog.js";
import { avatar, titleRow } from "../components/profile-view.js";
import { toast } from "../components/toast.js";
import { esc } from "../core/dom.js";
import { readPeople, sendTitle, sentTo } from "../services/friends.js";
import { statNote } from "../stats/charts.js";
import { initPicker, pickerHtml } from "./title-picker.js";

const NOTE = 280, MOST = 20;
const noteField = '<div class="f"><label for="rec-note">Note</label><textarea id="rec-note" rows="2" maxlength="' + NOTE + '" placeholder="Optional. Why should they watch it?"></textarea></div><p class="note err" id="rec-error" role="alert"></p>';
// From a friend's page: choose the title, then send it to them.
export function openRecommendTo(person) {
  popup("Recommend a title to " + person.name, '<div id="rec-form">' + pickerHtml("rec", "Search for a title to recommend") + "</div>");
  const box = tool.querySelector("#rec-form");
  box.querySelector("#rec-q").focus();
  initPicker(box, "rec", { action: "Choose", pick: async (t, b) => {
    b.disabled = true;
    // Only saves a wasted send, so a lost connection doesn't matter here.
    const had = await sentTo(t.kind, t.tmdb).catch(() => null);
    if (!box.isConnected) return;
    const again = had?.includes(person.id);
    box.innerHTML = '<form><ul class="profile-logs rec-title">' + titleRow(t, again ? '<p class="note">You’ve already sent this to ' + esc(person.name) + ".</p>" : "", false) + "</ul>" + (again ? "" : noteField) +
      '<div class="cloud-actions">' + (again ? "" : '<button type="submit" class="btn pri">Send</button> ') + '<button type="button" class="btn" id="rec-back">Choose another</button></div></form>';
    const form = box.querySelector("form"), submit = form.querySelector("[type=submit]");
    box.querySelector("#rec-back").onclick = () => openRecommendTo(person);
    (submit ? box.querySelector("#rec-note") : box.querySelector("#rec-back")).focus();
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      if (!submit || submit.disabled) return;
      submit.disabled = true;
      try { await sendTitle([person.id], t, box.querySelector("#rec-note").value.trim()); }
      catch (e) { submit.disabled = false; box.querySelector("#rec-error").textContent = e.message; return; }
      if (form.isConnected) tool.close();
      toast("Sent to " + person.name + ".");
    };
  } });
}
// `sent` is who already has it. Resolves through onSent with everyone who has it now.
export async function openRecommend(e, sent, onSent) {
  popup("Recommend " + e.title, '<div id="rec-form">' + statNote("Loading your friends…") + "</div>");
  const box = tool.querySelector("#rec-form");
  let friends;
  try { friends = (await readPeople())?.friends || []; }
  catch (err) { if (box.isConnected) box.innerHTML = statNote(esc(err.message)); return; }
  if (!box.isConnected) return;
  if (!friends.length) { box.innerHTML = statNote("Add a friend first, on the Friends page."); return; }
  const has = new Set(sent);
  box.innerHTML = '<form><fieldset class="rec-people"><legend class="lab">Send to</legend>' + friends.map((p) => '<label class="rec-person"><input type="checkbox" value="' + esc(p.id) + '"' + (has.has(p.id) ? " disabled" : "") + ">" + avatar(p) +
    "<span><b>" + esc(p.name) + "</b><small>" + (has.has(p.id) ? "Already sent" : "@" + esc(p.username)) + "</small></span></label>").join("") + "</fieldset>" +
    noteField + '<div class="cloud-actions"><button type="submit" class="btn pri" disabled>Send</button> <button type="button" class="btn" id="rec-cancel">Cancel</button></div></form>';
  const form = box.querySelector("form"), submit = form.querySelector("[type=submit]"), error = box.querySelector("#rec-error");
  const chosen = () => [...form.querySelectorAll("input:checked:not(:disabled)")].map((i) => i.value);
  form.onchange = () => {
    const n = chosen().length;
    submit.disabled = !n || n > MOST;
    error.textContent = n > MOST ? "Choose up to " + MOST + " friends at a time." : "";
  };
  box.querySelector("#rec-cancel").onclick = () => tool.close();
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const to = chosen();
    if (!to.length || submit.disabled) return;
    submit.disabled = true;
    error.textContent = "";
    try { await sendTitle(to, e, form.querySelector("#rec-note").value.trim()); }
    catch (err) { submit.disabled = false; error.textContent = err.message; return; }
    onSent([...has, ...to]);
    if (form.isConnected) tool.close();
    toast(to.length === 1 ? "Sent to " + friends.find((p) => p.id === to[0]).name + "." : "Sent to " + to.length + " friends.");
  };
}
