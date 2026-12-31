# STAT-2: new Activity, Ratings, Taste, People, TV, Watchlist and Goals tabs

Install after STAT-1. No SQL and no settings to change.

## What changed
- **Activity** opens on your viewings by year, with your ratings by year underneath, then a calendar of the year, one dot for every viewing by weekday, and films against shows.
- **Ratings** opens on your star scores, then compares you with TMDB on a scale, in a chart and in two lists: the ones you loved more and the ones that didn't convince you.
- **Taste** opens on your genres, sized by how many you have logged. Then the genres you rate above the ones you watch most, the world map, languages and decades. Cantonese is now named instead of showing as "cn".
- **People** opens on your most watched actor, then your highest rated actors, then directors placed by how many of their titles you have seen and how you rate them. On phones the directors are lists.
- **TV** opens on your episode count and one tile for every show, then season ratings side by side, best episodes and seasons, and episodes with a date.
- **Watchlist** opens on how many titles are waiting, with a ticket for each one grouped by length. Then titles added against watched, the longest waits and genres.
- **Goals** opens on your nearest goal with a ticket for each title, then your pace. Other goals sit below as before.
- Nothing was dropped to make room. Longer lists open from links such as "View all" and "Show your top 20".
- Bars, dots, people, countries and posters still open the matching titles.

## Choosing a year, films or TV
- Headlines are written from your own data, so they change with the year and type you pick.
- With little logged, headlines become plainer and a chart that would be almost empty is left out or shown as a list.
- The directors chart needs four rated directors with at least three different title counts.
- Season by season shows the shows with more than one rated season first.

## Install
1. Unzip `stubs-stat-2.zip`.
2. Upload everything inside it to the repository, replacing the files already there.
3. Open the site and refresh once.
4. Open Stats and go through each tab on your computer and your phone.

## Limits
- Tested in Chrome on a computer, at PC and phone sizes, with sample libraries. Not tested on a real iPhone, in Safari or on the live site.
- Film artwork and photos could not be downloaded during testing, so small pictures cut from your screenshots stood in for them.
- Loading missing TMDB scores and episode lengths from the internet was not tested.

## Tested
578 simulated tests pass, 14 of them new. Also checked with one title, six titles, films only, TV only and single years.
