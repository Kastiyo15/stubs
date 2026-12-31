# PRO-1: new profile pages

Install on top of FIX-8. Your own profile and a friend's now share one layout.

## Install
1. Supabase > SQL Editor: run `supabase/migrations/202612280015_pro1.sql` once. It adds no tables and changes no saved data. Everything else keeps working if you upload the app first, but the diary, title list and charts on friends' pages say the SQL is needed.
2. Optional: run `supabase/tests/cld3d_beta_check.sql`. Every row should say PASS (19 rows).
3. Upload the files in this ZIP over the ones on GitHub, keeping the folders. `generated/` and `index.html` must go up together.
4. Reopen Stubs, twice if the old page still shows.

## What changed
- A shorter header: photo, name, buttons and four figures (titles, this year, average, match).
- Profile tab: favourites, recently watched, loved by them and not seen by you, latest reviews, a diary by month, you and them, ratings, most watched genres, watchlist and lists. Three columns on a big screen, two on a smaller one, one on a phone. Anything not shared is left out.
- Diary tab: one line for each viewing, with your own rating or "+ Watchlist" beside it. Filter by films, TV, not seen by you, year and rating.
- Films and TV tab: every title once, as small posters, with the same filters and four orders.
- "You and ..." tab: the comparison, which used to be a separate page. Old links to it still work.
- Your profile: "Who can see what" is behind its own button. Parts only you can see say "Only you". Previewing uses the new layout.

## What friends can now see
Anyone who can already see your activity also sees which titles you liked or rewatched, and charts of your ratings, viewings a month and most watched genres. Viewings marked private, and anything before your "From a date" choice, stay out. The Privacy page says this too.

## Tests
Simulated: 516 automated tests on a copy of the database, plus the pages opened in Chrome at 1890, 1200, 1000, 428 and 390 wide, and in WebKit (Safari's engine) at 428 and 375 wide.
Not tested: a real iPhone, your live site or your live database.

## Limits
- The Friends page itself is unchanged. It is the next batch.
- The match needs five titles you have both rated.
- A friend's page needs a connection. Your own profile's figures come from this device's library, so they include private viewings that others don't see.
