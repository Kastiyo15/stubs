# PRO-2: the new Friends page

Install this on top of PRO-1. If PRO-1 isn't in yet, do that first: its ZIP and its SQL file.

## What changed

- **Four tabs:** Activity, People, Watchlists and Challenges. The Overview tab with the big pictures is gone, and Activity is where the page opens. Old links still work.
- **Activity** is now short rows: who, what they watched, their stars, liked and rewatch marks, and on the same row your own stars or a **+ Watchlist** button.
  - Three or more titles a friend logged for the same day share one row of small posters.
  - TV rows say which season, when your friend filled that in.
  - Reviews show a little larger, with Like and Comments. A review of something you haven't seen stays covered.
  - Likes and comments on your own reviews appear in the same list, with what was said and a Reply button. They are marked New the first time and count as read once they've been on screen, so there is no "Mark as read" any more.
  - Filters: Everything, Reviews, Films, TV. On a computer you can also pick one friend.
- **Beside it on a computer** (below it on a phone): Waiting for you, You and a friend both watched, Loved by friends and not seen by you, Your friends with a match percentage, Shared watchlists, Challenges.
- **On a phone** your friends are a strip of faces at the top, then anything waiting for an answer, then the activity.
- **People, Watchlists and Challenges** use the same quiet rows. Friend requests, search and blocked people are all under People.
- Friends' photos are always round. On the old picture cards they could show as a cropped rectangle.

## Setup, in this order

1. In Supabase, open **SQL Editor**, paste all of `202612280016_pro2.sql` and press **Run**. It should say "Success. No rows returned". Run it once.
2. Unzip `stubs-pro-2.zip` over your copy of the app, keeping the folders, and upload it to GitHub as usual.
3. Wait for GitHub Pages to finish, then close and reopen Stubs.
4. Optional: run `cld3d_beta_check.sql` in the SQL Editor. All 19 rows should say PASS. It undoes everything it does.

If the files go up before the SQL is run, the page still opens and shows activity, with a line asking you to run the SQL file. The filters and side sections appear once it has run.

## The SQL

It adds two read-only functions, `stubs_friends_activity` and `stubs_friends_glance`. No tables are added and no saved data is changed. Both follow the same sharing rules as before, and private viewings stay out. One new thing is shared: friends who can already see your activity also see which seasons a TV entry covers.

## Tests

All of these ran on a test copy of the database and in test browsers, not on your live site or a real iPhone.

- 527 automated tests passed, 0 failed. 14 are new for this batch: who can see what (strangers, requests, friends, blocked, sharing off), filters, paging, grouping, comments and escaping.
- The beta check passes with this SQL installed.
- Checked at 1890, 1200, 1000 and 428 wide in Chromium, and at 428 and 375 in WebKit, the engine Safari uses: nothing runs off the page and no buttons overlap.
- With a friend who has 5,000 entries the side sections took 0.15 seconds.

## Things to know

- A match needs five titles you have both rated. Until then it shows a dash.
- Activity goes back one year. Entries without a date don't appear in it.
- Picking one friend is only on a computer. On a phone, tap their face and open their Diary.
- Coming back from a friend's page starts the list at the newest rows again.
