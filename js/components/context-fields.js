// "Where" and "With", used by the quick log window and the full form. Changes go
// straight into the object passed in.
import { esc } from "../core/dom.js";
import { knownPeople, knownServices, lastPlace, okPeople, PLACES, PRIORITIES } from "../core/viewing-context.js";
import { raw } from "../core/library.js";

const USUAL = ["Netflix", "Prime Video", "Disney+", "Apple TV+", "BBC iPlayer", "ITVX", "Channel 4", "NOW", "Paramount+", "MUBI", "Blu-ray or DVD"];
const button = (name, value, label, on) => '<button type="button" class="tg" data-ctx-' + name + '="' + esc(value) + '" aria-pressed="' + !!on + '">' + esc(label) + "</button>";
const list = (id, values) => '<datalist id="' + id + '">' + values.map((v) => '<option value="' + esc(v) + '">').join("") + "</datalist>";

export const contextFields = () => '<div class="ctx"><div class="f"><span class="lab">Where, if you like</span><div class="toggles" data-ctx="place"></div>' +
  '<div class="ctx-via" hidden><input type="text" maxlength="40" list="ctx-services" autocomplete="off" aria-label="Streaming service, if any" placeholder="Streaming service, if any">' + list("ctx-services", [...new Set([...knownServices(), ...USUAL])]) + "</div></div>" +
  '<div class="f"><span class="lab">With</span><div class="toggles" data-ctx="people"></div><div class="ctx-add"><input type="text" maxlength="40" list="ctx-people" autocomplete="off" aria-label="Add a person" placeholder="Add a name">' + list("ctx-people", knownPeople()) + '<button type="button" class="btn sm" data-ctx-add>Add</button></div></div>' +
  '<p class="note">Friends never see where or with whom.</p></div>';

export function wireContext(root, v) {
  const box = root.querySelector(".ctx"), get = (s) => box.querySelector(s), via = get(".ctx-via input"), add = get(".ctx-add input"), usual = knownPeople().slice(0, 6);
  const has = (name) => (v.company || []).some((x) => x.toLowerCase() === name.toLowerCase());
  const paint = () => {
    get('[data-ctx="place"]').innerHTML = Object.entries(PLACES).map(([k, t]) => button("place", k, t, v.place === k)).join("");
    get('[data-ctx="people"]').innerHTML = okPeople([...usual, ...(v.company || [])]).map((n) => button("person", n, n, has(n))).join("");
    get(".ctx-via").hidden = v.place !== "home";
  };
  const join = () => { if (add.value.trim()) { v.company = okPeople([...(v.company || []), ...add.value.split(",")]); add.value = ""; paint(); } };
  via.value = v.via || "";
  via.oninput = () => { v.via = via.value; };
  // Leaving the box adds the name too, so a typed name is never lost on Save.
  add.onchange = join;
  add.onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); ev.stopPropagation(); join(); } };
  box.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"), d = b?.dataset;
    if (!b) return;
    if ("ctxAdd" in d) { join(); return add.focus(); }
    if (d.ctxPlace) v.place = v.place === d.ctxPlace ? "" : d.ctxPlace;
    if (d.ctxPerson) v.company = has(d.ctxPerson) ? v.company.filter((x) => x.toLowerCase() !== d.ctxPerson.toLowerCase()) : okPeople([...(v.company || []), d.ctxPerson]);
    paint();
    box.querySelector(d.ctxPlace ? '[data-ctx-place="' + d.ctxPlace + '"]' : '[data-ctx-person="' + CSS.escape(d.ctxPerson || "") + '"]')?.focus({ preventScroll: true });
  });
  paint();
}

export const planFields = () => '<div class="f" id="plan-fields"><span class="lab">Priority</span><div class="toggles"></div></div>';
export function wirePlan(root, v) {
  const box = root.querySelector("#plan-fields .toggles"), before = v.upnext;
  const paint = () => { box.innerHTML = Object.entries(PRIORITIES).map(([k, t]) => button("prio", k, t, (v.prio || "normal") === k)).join("") + button("next", "1", "Up next", v.upnext); };
  box.onclick = (ev) => {
    const d = ev.target.closest("button")?.dataset;
    if (!d) return;
    if (d.ctxPrio) v.prio = d.ctxPrio === "normal" ? "" : d.ctxPrio;
    else v.upnext = v.upnext ? 0 : before || lastPlace(raw());
    paint();
    box.querySelector(d.ctxPrio ? '[data-ctx-prio="' + d.ctxPrio + '"]' : "[data-ctx-next]").focus({ preventScroll: true });
  };
  paint();
}
