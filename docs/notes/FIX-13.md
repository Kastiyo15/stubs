# FIX-13: huge pictures on the profile page

Install on top of FIX-12. No SQL.

## What was wrong
The Lists redesign (LIST-1) and the profile page both used the same internal style name, "fan". The Lists style stretched the five Watchlist posters on your own and friends' profiles across the whole screen. Nothing was wrong with how the files were uploaded, and no data was affected.

## What changed
- The profile's Watchlist posters have a style name of their own, so they are small again.
- Shared watchlists on the Friends page shared another name with the Lists page. That is separated too. Cards on the Lists page get the slightly rounder corners they were meant to have.
- A new automated test fails if the Profile or Friends styles ever share a name with the Lists page again.

## Install
1. Upload the files in the ZIP over the ones on GitHub, keeping the folders.
2. When GitHub Pages has finished, close and reopen Stubs. Do it twice if the old page still shows.
