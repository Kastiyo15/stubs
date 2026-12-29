// FEAT-2D: a whole Letterboxd export. Made-up files in the export's layout, not a real one.
import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";

globalThis.localStorage = { length: 0, key: () => null, getItem: () => null, setItem() {}, removeItem() {} };
const { fileKind, plainText, readExport, readList, readOne, stageExport, wantedFile } = await import("../js/core/letterboxd-export.js");
const { unzip } = await import("../js/core/unzip.js");
const { norm } = await import("../js/core/library.js");
const { missingImportPatch } = await import("../js/core/import-match.js");

const F = "Date,Name,Year,Letterboxd URI", u = (x) => "https://boxd.it/" + x;
const files = () => new Map(Object.entries({
  "diary.csv": F + `,Rating,Rewatch,Tags,Watched Date\n2024-01-02,Heat,1995,${u("d1")},4.5,,"cinema, crime",2024-01-01\n2025-01-02,Heat,1995,${u("d2")},,Yes,,2025-01-01\n2025-02-02,"Film, The",2000,${u("d3")},,,,2025-02-01`,
  "reviews.csv": F + `,Rating,Rewatch,Review,Tags,Watched Date\n2024-01-02,Heat,1995,${u("d1")},4.5,,"<b>Great</b> &amp; loud<br>I <3 it, ""truly""\nSecond line",,2024-01-01\n2025-02-05,"Film, The",2000,${u("r9")},3,,Later thoughts,,\n2023-01-01,Loose,2001,${u("r8")},2,,No date,,`,
  "watched.csv": F + `\n2024-01-02,Heat,1995,${u("f1")}\n2020-05-05,Old One,1980,${u("f2")}\n2023-01-01,Loose,2001,${u("f3")}\n2025-02-02,"Film, The",2000,${u("f4")}`,
  "ratings.csv": F + `,Rating\n2025-03-03,Heat,1995,${u("f1")},5\n2020-05-05,Old One,1980,${u("f2")},3.5\n2025-02-02,"Film, The",2000,${u("f4")},4`,
  "likes/films.csv": F + `\n2025-01-02,Heat,1995,${u("f1")}\n2020-05-05,Old One,1980,${u("f2")}\n2020-05-05,Never Seen,1990,${u("f7")}`,
  "watchlist.csv": F + `\n2024-06-01,Soon,2030,${u("f5")}\n2024-06-01,Heat,1995,${u("f1")}`,
  "lists/best.csv": `Letterboxd list export v7\nDate,Name,Tags,URL,Description\n2024-01-01,Best ever,,${u("L1")},My <i>favourites</i>\n\nPosition,Name,Year,URL,Description\n1,Heat,1995,${u("f1")},Top\n2,Soon,2030,${u("f5")},`,
  "deleted/diary.csv": F + "\n2024-01-02,Gone,1995,x", "profile.csv": "Username,Email Address\nx,secret@example.com",
}));
const stage = (entries = [], lists = [], x = readExport(files())) => stageExport(x, entries, lists);
const brief = (e) => [e.title, e.watched, e.rating, e.liked, e.rewatch, e.review];

test("Diary, reviews, ratings and likes become one entry per viewing", () => {
  const s = stage();
  assert.deepEqual(s.dated.map(brief), [
    ["Heat", "2024-01-01", 4.5, false, false, 'Great & loud\nI <3 it, "truly"\nSecond line'],
    ["Heat", "2025-01-01", 0, true, true, ""],
    ["Film, The", "2025-02-01", 3, false, false, "Later thoughts"]], "a like and a loose review go with the latest viewing");
  assert.deepEqual(s.dated[0].tags, ["cinema", "crime"]);
  assert.deepEqual(s.undated.map(brief), [["Loose", "", 2, false, false, "No date"], ["Old One", "", 3.5, true, false, ""]], "no invented viewing dates");
  assert.deepEqual(s.watchlist.map((e) => [e.title, e.wl, new Date(e.added).toISOString().slice(0, 10)]), [["Soon", true, "2024-06-01"]]);
  assert.deepEqual([s.watchedAlready, s.lostLikes, s.notes, s.fill.length, s.possible.size], [1, 1, 1, 0, 0]);
  assert.deepEqual(s.lists.map((l) => [l.id, l.name, l.desc, l.items.map((i) => i.title)]), [["lb-L1", "Best ever", "My favourites", ["Heat", "Soon"]]]);
});

test("Importing the same export twice adds nothing, even after titles are linked and renamed", () => {
  const s = stage(), linked = [...s.dated, ...s.undated, ...s.watchlist].map((e, i) => norm({ ...e, tmdb: 50 + i, title: e.title === "Heat" ? "Heat (Remastered)" : e.title, year: e.title === "Heat" ? 1996 : e.year }));
  const again = stage(linked, s.lists);
  assert.deepEqual([again.dated, again.undated, again.watchlist, again.lists, again.fill].map((x) => x.length), [0, 0, 0, 0, 0]);
});

test("What is already in the library is never replaced; only blanks are offered", () => {
  const mine = [norm({ id: "a", title: "Heat", year: 1995, kind: "film", tmdb: 9, po: "/h.jpg", watched: "2024-01-01", rating: 2, tags: ["mine"] }), norm({ id: "b", title: "Old One", year: 1980, kind: "film", watched: "1999-01-01", review: "Mine" }), norm({ id: "c", title: "Soon", year: 2030, kind: "film", wl: true })];
  const copy = structuredClone(mine), s = stage(mine, [{ id: "z", name: "best EVER", items: [] }]);
  assert.deepEqual(s.fill.map((f) => [f.e.id, f.patch]), [["a", { review: 'Great & loud\nI <3 it, "truly"\nSecond line' }], ["b", { rating: 3.5, liked: true }]]);
  assert.deepEqual([s.dated.map((e) => e.watched), s.undated.map((e) => e.title), s.watchlist.length], [["2025-01-01", "2025-02-01"], ["Loose"], 0]);
  assert.ok(s.possible.has(s.lists[0].id), "a list with a name already used is left unticked");
  assert.deepEqual([s.lists[0].items[0].tmdb, s.lists[0].items[0].po], [9, "/h.jpg"], "list films use what the library knows");
  assert.deepEqual(mine, copy);
});

test("Two viewings on one day survive, and a year that is one out is only suggested", () => {
  const x = readOne(F + ",Rating,Rewatch,Tags,Watched Date\n2024-01-01,Heat,1995,a,,,,2024-01-01\n2024-01-01,Heat,1995,b,,Yes,,2024-01-01", "diary");
  const first = stage([], [], x);
  assert.equal(first.dated.length, 2);
  assert.equal(stage(first.dated, [], x).dated.length, 0);
  assert.equal(stage(first.dated.slice(1), [], x).dated.length, 1);
  const near = stage([norm({ id: "n", title: "Heat", year: 1996, kind: "film", watched: "2024-01-01" })], [], x);
  assert.equal(near.possible.size, 2);
});

test("Files that share columns are asked about, and the answer decides", () => {
  const f = files();
  assert.deepEqual(["diary.csv", "reviews.csv", "watched.csv", "watchlist.csv", "likes/films.csv", "ratings.csv", "lists/best.csv", "profile.csv"].map((k) => fileKind(f.get(k))), ["diary", "reviews", "ask", "ask", "ask", "ask-ratings", "list", ""]);
  const four = f.get("watched.csv");
  assert.deepEqual([stage([], [], readOne(four, "watchlist")).watchlist.length, stage([], [], readOne(four, "watched")).undated.length], [4, 4]);
  assert.ok(stage([], [], { ...readOne(four, "likes"), likesOnly: true }).undated.every((e) => e.liked));
  assert.deepEqual(stage([], [], readOne(f.get("ratings.csv"), "ratings")).undated.map((e) => [e.watched, e.rating]), [["", 5], ["", 3.5], ["", 4]]);
  assert.equal(stage([], [], readOne(f.get("ratings.csv"), "diary")).dated[0].watched, "2025-03-03");
});

test("Long lists are split instead of cut short", () => {
  const l = `Letterboxd list export v7\nDate,Name,Tags,URL,Description\n2024-01-01,Big,,${u("Big")},\n\nPosition,Name,Year,URL,Description\n` + Array.from({ length: 1001 }, (_, i) => `${i + 1},Film ${i},2000,x,`).join("\n");
  const s = stage([], [], readOne(l, "list"));
  assert.deepEqual(s.lists.map((x) => [x.id, x.name, x.items.length]), [["lb-Big", "Big (1 of 3)", 500], ["lb-Big-2", "Big (2 of 3)", 500], ["lb-Big-3", "Big (3 of 3)", 1]]);
  assert.equal(readList("nothing"), null);
});

test("Review text keeps its meaning and loses its markup", () => {
  assert.equal(plainText('<p>One</p><p>Two <a href="https://x.test/a">link</a> &#39;ok&#x27;</p>'), "One\n\nTwo link (https://x.test/a) 'ok'");
  assert.equal(plainText("5 < 6 &unknown; <3 &amp;lt;"), "5 < 6 &unknown; <3 &lt;");
  assert.equal(plainText(undefined), "");
});

function zip(entries, folder = "") {
  const local = [], central = []; let at = 0;
  for (const [n, text] of entries) {
    const name = Buffer.from(folder + n), data = Buffer.from(text), body = n.startsWith("likes") ? data : deflateRawSync(data), method = body === data ? 0 : 8;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(method, 8); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(method, 10); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42);
    local.push(h, name, body); central.push(c, name); at += 30 + name.length + body.length;
  }
  const dir = Buffer.concat(central), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(entries.size, 8); e.writeUInt16LE(entries.size, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(at, 16);
  const all = Buffer.concat([...local, dir, e]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}
test("Only the files needed are opened, also from a folder that was zipped again", async () => {
  for (const folder of ["", "letterboxd-x-2024/"]) {
    const got = await unzip(zip(files(), folder), wantedFile);
    assert.deepEqual([...got.keys()].map((k) => k.slice(folder.length)), ["diary.csv", "reviews.csv", "watched.csv", "ratings.csv", "likes/films.csv", "watchlist.csv", "lists/best.csv"]);
    assert.equal(stage([], [], readExport(got)).dated.length, 3);
  }
  assert.deepEqual(["__MACOSX/diary.csv", "__MACOSX/x/._diary.csv", "orphaned/reviews.csv", "a/deleted/lists/x.csv", "comments.csv", "likes/reviews.csv", "profile.csv"].filter(wantedFile), []);
});
test("Damaged or oversized ZIPs fail cleanly", async () => {
  const good = zip(files()), bad = good.slice(0); new Uint8Array(bad).fill(255, 40, 90);
  await assert.rejects(unzip(new ArrayBuffer(10), wantedFile), /couldn’t be read/);
  await assert.rejects(unzip(bad, wantedFile), /couldn’t be read/);
  await assert.rejects(unzip(good, wantedFile, 100), /too large/);
});

test("Imported watchlist titles can be linked; ones chosen by hand are left alone", () => {
  const e = stage().watchlist[0], found = { tmdb: 5, kind: "film", year: 2030, po: "/s.jpg" };
  assert.deepEqual([missingImportPatch(e, e, found).tmdb, missingImportPatch(e, e, found).wl], [5, true]);
  const { lbTitle, lbYear, ...own } = e;
  assert.equal(missingImportPatch(own, own, found), null);
});

test("Background linking waits until Undo has closed", async () => {
  const had = globalThis.document, media = globalThis.matchMedia, msg = { hidden: false };
  globalThis.document = { addEventListener() {}, getElementById: () => null, querySelector: () => msg, querySelectorAll: () => [], documentElement: { dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} } } };
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
  try {
    const { undoClosed } = await import("../js/features/undo.js");
    let done = false;
    const wait = undoClosed().then(() => (done = true));
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(done, false);
    msg.hidden = true;
    await wait;
    assert.equal(done, true);
  } finally { globalThis.document = had; globalThis.matchMedia = media; }
});
