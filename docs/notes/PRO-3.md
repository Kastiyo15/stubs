# PRO-3: a new layout for profiles

Goes on top of XP-3. There is no SQL to run.

## What's new
- Your level is now in the header. The ring around your picture fills as you earn XP, your rank sits on its edge, and your level is under your name. Press either one to open your level page.
- Badges are at the top of the right-hand column, as six small tickets. Point at one on a PC to see the date you earned it. The Badges page still shows every date.
- Ratings and Most watched moved under the Diary, which fills the empty space that was there.
- On a phone, the badges are one short row above your favourites.
- Friends' profiles and "Preview as a friend" have the same layout.
- On narrower windows with two columns, the badges come first beside your favourites, then the diary.

## Behind the scenes
- The app's main file was at its size limit, so the code that reads Letterboxd exports is now its own file, `generated/letterboxd.js`. It loads when you choose an export, and it is saved for offline use like the rest. Importing works as before.

## Install
1. Unzip `stubs-pro-3.zip` and upload everything in it over the same folders. Include `sw.js` and the new `generated/letterboxd.js`.
2. Wait for GitHub Pages to finish, then close and reopen Stubs.

It needs XP-3's files to be uploaded first. If XP-3's SQL hasn't been run, everything except sharing levels still works.

## Check it
1. Open your profile on a PC and on your phone. Press your level, then go back.
2. Open a friend's profile.
3. If you have a Letterboxd export, choose it in Settings and check that the review window opens. You can close it without importing.

## Good to know
- On a phone the small badges don't show their names. Press "All" to see them.
- "Hide levels and XP" in Settings removes the ring and the level line.
