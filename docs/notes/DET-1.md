# DET-1: Tidier title details and edit screen

Install this on top of FIX-9 (PRO-1, PRO-2 and FIX-9 go in first). It has no SQL and no new setting. It goes before FIX-10.

## Title details
- **Always visible:** the description, your stars, tags and review. A TV show's status and progress, and collection links, also stay visible.
- **Closed sections with a short summary:** Friends (who rated it), About (genres and director), Where to watch (for example "Disney Plus") and Similar titles.
- Detailed ratings, Reflections and Viewing history are closed sections too, when a title has them.
- **One cast list**, with photos, inside About. The country and language line moved there as well.
- **Likes and comments on your review** are directly under that review. Ones on your other viewings of the same title are in Friends, with their dates.
- **Bottom bar:** + List, crown, then a heart that likes this viewing. On phones, a show's bar shortens "+ List" to "+" to fit Episodes.
- A section you open stays open while you go to a person or another title and come back. Everything is closed again the next time you open a title.
- Similar titles are only looked up when you open that section, which saves lookups. Until then it says how they are matched.

## Edit screen
- The buttons say **Like**, **Rewatch** and **Favourite**.
- **Hide from friends** is a switch under "Save to". It replaces "Private viewing", works the same way and keeps your existing choices. As before, it only shows in an account library or on a viewing that is already hidden.
- **More details** starts closed, also after you pick a title with Find.
- The Privacy page and other notes now say "hidden from friends" instead of "private viewing".

## Setup
1. Unzip `stubs-det-1.zip` over your copy of the app, keeping the folders, and upload it to GitHub as usual.
2. Wait for GitHub Pages to finish, open Stubs, wait a few seconds, then close and open it again.

## Tests
- 538 automated tests pass, 0 fail. Eight are new.
- Checked in Chrome at computer width and at phone widths from 346 to 430 px, and in WebKit, the engine Safari uses, at 360 and 390 px. The bottom buttons stay on one line without overlapping.
- These used made-up titles and a simulated account. Not tested on a real iPhone or on your live site.

## Check
1. Open a film a friend has rated. Friends should show their name and stars while closed.
2. Tap the heart at the bottom, then Edit: Like should be on.
3. Turn on Hide from friends, save, and check "Hidden from friends" shows on the title.
4. On your iPhone, open a TV show and check the bottom buttons.
