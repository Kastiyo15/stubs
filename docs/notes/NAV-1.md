# NAV-1: five phone buttons, tabs and a bigger search

Goes on top of TIDY-1. There is no SQL to run.

## What's new on phones
- **Five buttons at the bottom:** Home, Library, +, Friends and Profile. The More menu is gone.
- **Tabs under the page title:**
  - Home holds Home, Discover and Calendar.
  - Library holds Diary, Watched, Watchlist and Lists.
  - Profile holds Profile and Stats, with a gear for Settings.
- **Friends is one tap**, and its button shows how many friend requests are waiting.
- **The + is in the row**, so it no longer covers anything. It now works on every page, including Discover and Stats. On Watchlist it adds to your watchlist, and on Watched it adds a watched title, as before.
- **Search stands out more.** Home has a full-width search box at the top. Other pages have an outlined button that says Search. It shows only the icon next to Create, and on very narrow phones.
- **Each button reopens the tab you last used there**, until you close the app. Pressing the button you are already on goes to the top of the page, then out of any open list or person, then to the first tab.
- **Settings has a back arrow.**

## Also changed
- The first tab on your own profile is now called Overview, on PC too, so "Profile" isn't there twice.
- On Lists, Create is at the top of the page, because the + logs a title there.

## What stays the same
- The PC menu, page addresses, the Back button and everything in your library.

## Install
1. Upload everything in `stubs-nav-1.zip` over the same folders. TIDY-1 needs to be uploaded first.
2. Wait for GitHub Pages to finish, then close and reopen Stubs.
3. Optional: delete `js/core/mobile-menu-position.js` and `tests/mobile-more.test.js`. Nothing in the app uses them now.

## Quick check on your iPhone
1. Press each of the five buttons, and each tab.
2. Open Library, then Watchlist, press Friends, then Library. You should be back on Watchlist.
3. Press + on Stats.
4. On Home, press the search box and type. The bottom buttons should hide behind the keyboard and come back afterwards.
5. Open Profile, press the gear, then the back arrow.

## Tests
- 675 of 676 automated tests pass. The one failure is the old text size one in `css/details.css`, which was there before this batch.
- Checked with made-up accounts at phone, tablet and PC sizes, and in the installed-app layout. Signed-out pages were also checked in WebKit, the engine Safari uses. Not tested on a real iPhone or the live site.
