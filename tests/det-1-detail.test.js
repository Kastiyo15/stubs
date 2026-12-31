// DET-1: sections on a title's details, and the buttons when editing a viewing.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

globalThis.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, documentElement: { dataset: {} } };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window = globalThis;
globalThis.localStorage = { length: 0, key: () => null, getItem: () => null, setItem() {}, removeItem() {} };
const { aboutMarkup, aboutNote, fold, friendsNote, shortList, watchNote } = await import("../js/components/detail-folds.js");
const { barMarks, flagButtons, hideSwitch, markPills } = await import("../js/components/viewing-marks.js");
const words = (html) => html.replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const e = { id: "a", kind: "film", genres: ["Action", "Thriller"], directors: ["Michael Bay"], cast: ["Sean Connery", "Ed Harris"], countries: ["United States"], languages: ["English"] };

test("A section is closed unless it was opened, and says what is inside", () => {
  const closed = fold("d-x", "Friends", "Ann <5>", "<p>Body</p>");
  assert.match(closed, /^<details class="dfold" id="d-x"><summary>/);
  assert.match(closed, /Friends<small>Ann &lt;5&gt;<\/small>/);
  assert.match(fold("d-x", "Friends", "", "", { open: true, hidden: true }), /^<details class="dfold" id="d-x" open hidden>/);
});
test("Long lists are cut short in plain words", () => {
  assert.deepEqual([[], ["A"], ["A", "B"], ["A", "B", "C"], ["A", "B", "C", "D"]].map((x) => shortList(x)), ["", "A", "A and B", "A, B and 1 more", "A, B and 2 more"]);
});
test("Friends says who rated it", () => {
  const row = (name, rating) => ({ person: { name }, rating });
  assert.equal(friendsNote([row("Ann", 4.5), row("Ben", 0)]), "Ann 4.5★ and Ben");
  assert.equal(friendsNote([]), "No friends have logged it yet");
});
test("Where to watch leads with streaming, then free, then rent or buy", () => {
  const d = (more) => ({ rg: "GB", flatrate: [], free: [], rent: [], buy: [], ...more });
  assert.equal(watchNote(d({ flatrate: ["Disney Plus"], rent: ["Sky Store"] })), "Disney Plus");
  assert.equal(watchNote(d({ free: ["ITVX"], buy: ["Sky Store"] })), "Free on ITVX");
  assert.deepEqual([watchNote(d({ rent: ["A"], buy: ["B"] })), watchNote(d({ rent: ["A"] })), watchNote(d({ buy: ["B"] }))], ["Rent or buy", "Rent", "Buy"]);
  assert.equal(watchNote(d()), "Nothing listed for GB");
});
test("About has one cast list, with photos once they are known and nobody lost", () => {
  assert.equal(aboutNote(e), "Action, Thriller · Michael Bay");
  const plain = aboutMarkup(e), rich = aboutMarkup(e, [{ name: "Sean Connery", character: "Mason", profile_path: "/s.jpg" }]);
  for (const html of [plain, rich]) for (const name of e.cast) assert.equal(html.split('data-fv="' + name + '"').length, 2, name);
  assert.doesNotMatch(plain, /caststrip/);
  assert.match(rich, /caststrip/);
  assert.match(words(rich), /United States · English/);
  assert.equal(aboutMarkup({ ...e, genres: [], directors: [], cast: [], countries: [], languages: [] }), "");
});
test("The bar has the crown, then a heart for this viewing", () => {
  const html = barMarks({ id: "a", liked: true }, false);
  assert.ok(html.indexOf("d-fav") < html.indexOf("d-like"));
  assert.match(html, /data-act="d-fav"[^>]*aria-pressed="false" aria-label="Add to favourites"/);
  assert.match(html, /data-act="d-like"[^>]*aria-pressed="true" aria-label="Unlike this viewing"/);
});
test("Edit buttons are one word each, and hiding is a switch of its own", () => {
  assert.equal(words(flagButtons()), "♥ Like ↻ Rewatch Favourite");
  assert.doesNotMatch(flagButtons(), /priv/);
  assert.equal(words(hideSwitch(false)), "Hide from friends Only you will see this viewing");
  assert.doesNotMatch(hideSwitch(false), / checked/);
  assert.match(hideSwitch(true), /type="checkbox" id="f-priv" checked/);
  assert.deepEqual(markPills({ liked: true, priv: true, rewatch: true }, true), ["♥ Liked", "♛ Favourite", "↻ Rewatch", "Hidden from friends"]);
});
test("The switch sits under Save to, and More details never opens itself", async () => {
  const editor = await readFile(new URL("../js/features/review-editor.js", import.meta.url), "utf8");
  const at = ["f-log-hint", "hideSwitch(!!", "rate-l"].map((x) => editor.indexOf(x));
  assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2], String(at));
  assert.match(editor, /'<details class="more" id="more"><summary>More details<\/summary>'/);
  assert.doesNotMatch(await readFile(new URL("../js/features/title-search.js", import.meta.url), "utf8"), /#more"\)\.open/);
});
