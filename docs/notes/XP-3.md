# XP-2 and XP-3: monthly missions, and levels with friends

Goes on top of BADGE-3. It includes everything from XP-1, so it works whether or not you have uploaded that. One SQL file to run: `supabase/migrations/202612280019_xp3.sql`.

## What's new: missions
- Your level page shows three missions each month, the same for everyone. Each gives 200 XP.
- They tick themselves off from what you log. The message after logging says when one is done.
- January's are: watch three films, watch a film from before 1990, and watch a film from your watchlist.
- There are 15 kinds, and none comes two months running. Only viewings dated in that month count. They start with January 2027, and earlier months aren't filled in.

## What's new: levels with friends
- "Who can see what" has a new Level choice. It starts as Only me, and your profile offers once to share it with friends.
- A friend who shares theirs has their level, rank and XP under their name on their profile.
- Friends has a new "This month" tab, which ranks you and the friends who share their level by XP earned this month. It starts again on the 1st.

## What friends can't see
- Viewings hidden from friends, and anything before your first shared day, never count. So friends may see a lower level than you do.
- Only your total XP and your XP this month are saved to your account, and only while you share them. Changing the Level choice or your first shared day clears them at once, and the app then sends the right ones.

## Install
1. In Supabase, open SQL Editor, paste in all of `202612280019_xp3.sql` and run it once. It needs the BADGE-2 and STAT-4 SQL to have been run first.
2. Unzip `stubs-xp-3.zip`, upload everything in it over the same folders, wait for GitHub Pages to finish, then close and reopen Stubs.
3. If you like, run `supabase/tests/cld3d_beta_check.sql` again. It should still show 19 rows, all passing.

If you upload the files before running the SQL, missions work and nothing breaks. The Level choice stays hidden, and "This month" says which file to run.

## Check it
1. Open your profile, press your level and look at January's missions.
2. Press "Share with friends" under the Badges part, or set Level in "Who can see what". If the Badges or Stats offer is still there, it comes first.
3. Ask a friend to do the same, then open Friends, This month.
4. Set Level back to Only me. Your friend should no longer see it after reloading.

## Good to know
- Each person's own app works out their XP, so a determined friend could cheat the table.
- A friend's numbers update when their app next syncs, and they need this version of Stubs.
- "Hide levels and XP" in Settings now also hides friends' levels and the "This month" tab. It doesn't stop sharing yours. That is the Level choice.
- A mission that relies on a country, language or length needs that detail saved with the title.
- The drawing part of "Share image" moved into `generated/badges.js`, to keep the app's first file small. It looks the same.
