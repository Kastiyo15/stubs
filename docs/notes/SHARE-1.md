# SHARE-1: badges, stats and levels start as Friends

Goes on top of PRO-3. There is no SQL to run.

## What's new
- When someone creates a profile, Badges, Stats and Level now start as Friends. They used to start as Only me. They can change each one before pressing Create profile.
- After that the page doesn't ask them again to share those three.

## What stays the same
- Profiles that already exist keep the choices they have. A choice that was never made still counts as Only me, and that person still gets the "Share with friends" buttons on their profile unless they have pressed "Not now".
- Watchlist and lists still start as Only me.

## Changing it
- Your own: open your profile, press "Who can see what", then set Badges, Stats and Level. It saves straight away.
- The starting choices for new profiles are the `STARTING` line in `js/core/profile.js`. Each one can be `me`, `friends` or `everyone`. Run `npm run build` after changing it, because the site uses the built files.

## Install
1. Upload everything in `stubs-share-1.zip` over the same folders. PRO-3 needs to be uploaded first.
2. Wait for GitHub Pages to finish, then close and reopen Stubs.

## Good to know
- Stats and Level need the STAT-4 and XP-3 SQL. Until the XP-3 SQL is run, Level is hidden and Stats starts as Only me, so creating a profile still works.
- People on an older saved copy of the app get the old starting choices until it updates.
