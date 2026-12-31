# FIX-17: iPhone edit view, speed and clean-up

Install after FIX-16. No SQL and no settings to change.

## What changed
- **Typing on an iPhone:** the edit view no longer drops behind the keyboard. The installed app's page slides up when you tap a low box, and Stubs was moving the panel down by the same distance. It now stays where it is and scrolls the box into view.
- **Date boxes on an iPhone** should no longer run off the right edge.
- **Like and favourite:** the heart or crown changes as soon as you tap. The page behind catches up a moment later, or as soon as you close the panel.
- **Smaller first download:** the sign-in part now loads alongside the app instead of inside it, and the Stats world map loads the first time you open Taste. Both still work offline once the app has saved itself.
- **Reconnecting:** if the sign-in part can't load, Stubs tries again when the connection returns.
- **Small links:** tags, and links that stand alone in Stats, take a tap from a finger's width around them. They look the same.
- **Counts** are written by one shared piece of code, so large numbers always have a comma, such as 1,204 titles.
- Old files that nothing uses are gone. A ZIP can't delete them for you, so the list is below.

## Speed
Simulated phone running four times slower than the test computer.

| | Before | After |
|---|---|---|
| Like, 400 titles | 257 ms | 69 ms |
| Like, 2,000 titles | 897 ms | 201 ms |
| First script, compressed | 415 KB | 317 KB |

Start-up and moving between pages take about as long as before once the app is downloaded.

## Install
1. Unzip `stubs-fix-17.zip`.
2. Upload everything inside it to the repository, replacing the files already there. `generated` now has two new files, `account.js` and `map.js`. Both are needed.
3. On your iPhone, close Stubs completely, open it, then close and open it once more so it picks up the new version.

## Check on your iPhone
1. Edit an entry, scroll down and tap Review. The panel should stay still, with the box above the keyboard.
2. Do the same with "Add a name" under Where and with whom, and with Release year.
3. Date watched should fit on the screen beside Release year.
4. Tap the heart on a title. It should fill straight away.
5. Open Stats, Taste. The map should appear.
6. Settings, Account should still show you as signed in.

## Old files you can delete
Optional, and nothing breaks if you leave them. Delete these in GitHub:
- `js/bootstrap.js`
- `generated/local.js`
- In the main folder only, not in `docs/notes`: `AUD-1-2.md`, `AUD-3-4.md`, `CLD-1.md`, `CLD-2A.md`, `CLD-2B.md`, `CLD-2C.md`, `CLD-2D.md`, `CLD-3A.md`, `CLD-3B.md`, `CLD-3C.md`, `CLD-3D.md`, `FEAT-1A.md`, `FEAT-1B.md`, `FEAT-1C.md`, `FEAT-1D.md`, `FEAT-2A.md`, `INF-4.md`, `INF-7.md`, `SOC-1A.md`

Keep `README.md` and `THIRD-PARTY-NOTICES.md`.

## Limits
- The keyboard fix was tested in a simulation that repeats what the iPhone recording shows. It has not been run on a real iPhone.
- The date box fix uses iPhone-only styling that couldn't be tested here.
- Not tested with a signed-in account or on the live site.
