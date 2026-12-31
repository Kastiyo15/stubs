# LIST-1: the Lists page redesign

Built as shown in the approved mockup. Install on top of FIX-11.
Full order if you are behind: PRO-1, PRO-2, FIX-9, DET-1, FIX-10, FIX-11, LIST-1.

## What changed
- **Tabs** are All, Your lists, Franchises and Collections.
- **Continue** (All tab) shows up to 8 franchises you've started as picture banners, with your progress, the next title and your average rating. Finished and unstarted franchises are under Franchises.
- **Your lists** shows Smart Lists and custom lists together as large poster cards, each labelled Smart or Custom. All / Smart / Custom buttons filter them.
- **Smart Lists are all still there.** Create, edit rules, pin, duplicate and delete work as before, and no saved list is changed.
- **Quick lists** suggests up to four ready-made Smart Lists. Add saves one, and it then leaves the suggestions. A suggestion only appears if it would contain something. Hide removes the section on that device; View brings it back.
- **Follow** moved from the franchise cards to each franchise's own page.

## Install
1. Unzip and upload everything over the existing files, keeping the folders.
2. Include `index.html`, `sw.js` if present, and the whole `generated` folder together.
3. Close and reopen Stubs once so it picks up the new version.

No SQL and no settings to change.

## Test results
- Full automated suite: 550 passed, 0 failed (7 new).
- Real Chrome at PC and phone sizes with made-up data: tabs, filters, search, adding and hiding quick lists, opening lists and franchises and going back, card menu, creating a list.
- WebKit, the engine family Safari uses: phone layout checked, nothing runs off the side.

## Please check live
1. Lists on your iPhone and PC, with your real lists and franchises.
2. Smart and Custom buttons, then edit one Smart List's rules.
3. Add a quick list, then delete it if you don't want it.
4. Open a franchise and check Follow is there.

## Limits
- Not tested on a real iPhone or the live site.
- Hiding Quick lists applies to that device only.
- "Watched this year" from the mockup is called "Logged in" plus the year, matching the Smart List it creates.
- Averages use only titles you've rated.
