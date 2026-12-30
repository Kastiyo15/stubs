# FEAT-2A: TV and watchlist statistics

Install after FEAT-1A to 1D: upload the contents of `stubs-feat-2a.zip` over your Stubs files, keeping the folders. Reopen the app twice so the new version loads.

There is no SQL, no function change and no new setting.

## What's new
- **TV time** uses real episode lengths, and joins film time in the Overview.
- **Stats → TV** has episodes by month or year, your most watched shows, your biggest day and the average episode length. Choosing a year now counts episodes by their own dates.
- **Stats → Activity** counts dated episodes in the charts, the daily grid, the weekday chart and your streak. Selecting a day with episodes lists everything you watched that day.
- **Stats → Watchlist** is a new tab: titles and film hours waiting, how long they've waited, the oldest ones, genres and lengths. It also shows how many you added and watched in each of the last 12 months. Select a genre or length to open the watchlist filtered to it.

## How it counts
- An episode without a date counts in all-time totals only, and the TV tab says how many there are.
- If you log a show on a day that also has its dated episodes, only the episodes count for that day.
- Episodes without a known length are left out of TV time, and the page says how many.

## One step for older shows
Episode lengths are kept on each device. If some shows don't have them yet, Stats → TV shows a "Load" link, which looks up 40 shows at a time.

## Tests
427 of 427 automated tests pass, 3 of them new. I also used it in Chrome at desktop (1280 px) and phone (390 px) width with a made-up library: loading lengths, changing year and type, opening a day, and the Watchlist tab. No page errors. The new counting took about 0.1 seconds with 5,000 entries and 40,000 dated episodes.

These are simulated tests. Your real library, real TMDB data, a real phone and Safari have not been tested.

## Check it live
1. Stats → TV: use the "Load" link if it appears, then check that TV time looks right.
2. Choose this year and compare the episode count with what you've dated.
3. Stats → Activity: select a day when you watched an episode.
4. Stats → Watchlist: select a genre.

## Limits
- "Watched from it" covers titles logged on a later day than they were added. A title added and watched on the same day isn't counted, and titles you removed without watching leave no record.
- Film time waiting leaves out shows.
- Your streak and activity totals can go up after this update, because episodes now count.
