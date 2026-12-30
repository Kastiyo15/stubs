# FEAT-1B: release calendar

Apply over FEAT-1A, keeping every other file. A new Calendar page shows what is coming out for the titles you follow. There is no SQL, and no function change beyond the one in 1A.

## Install

1. Install FEAT-1A first, including its `stubs-film` update. Episodes in the calendar need it for anyone without their own TMDB key.
2. Export a diary backup from Settings → Library.
3. Copy the ZIP contents over your Stubs source and publish. Close other Stubs tabs, then reload.

## Try it

1. Open Calendar. On a phone it is under More.
2. Leave it open while it checks your titles. The line at the bottom counts them.
3. Switch between Month and List, and between All, Films and TV.
4. Choose a day with something due, then open a title from it.
5. Check one film's date against another source, for the country set as Streaming region in Settings.
6. Turn off the internet and reload. The dates should still be there.

## What it shows

| Title | What appears |
| --- | --- |
| Films on your watchlist | Cinema, digital and TV or streaming dates for your region |
| Shows on your watchlist | The first day of a new season |
| Shows marked Watching or Caught up | Every dated episode, and announced seasons |

- The month view starts at the current month. The diary's calendar of past viewings stays in Diary.
- Films with no date yet are listed at the bottom.
- Spoiler-free mode hides episode names here too.
- The Upcoming episodes popup is gone. Its button on Home now opens the calendar.

## Tests

- All 410 automated tests pass, 6 of them new. They use imitation TMDB answers.
- The page was checked in Chrome at desktop and phone sizes, with made-up titles.
- Not tested: real TMDB dates, a real phone, or Safari.

## Limits

- Dates come from TMDB and can be missing or wrong. A film with no date for your region shows its main release date, labelled "Release".
- Titles are checked once a day, only while the page is open. A large watchlist takes a few minutes the first time.
- With shared lookups, a changed film date or a newly announced season can take up to a week to appear, because the film service keeps those answers that long. Episode dates take a day.
- Watchlist films from before last year aren't checked, which keeps the number of lookups down.
- Dates stay on each device and aren't synced. Each device checks for itself.
