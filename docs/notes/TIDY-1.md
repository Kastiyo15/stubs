# TIDY-1: navigation, names and missions on Home

Goes on top of SHARE-1. There is no SQL to run.

## What's new
- **Back, reload and the menu work inside your profile.** Every tab on your profile, plus Your level, Who can see what and Preview as a friend, now has its own address. Back returns to where you were, reload stays on the page, and pressing Profile in the menu takes you back to the first tab.
- **Badges is a tab on your own profile**, the same as on a friend's.
- **Level and missions on Home.** A small strip shows your level and this month's three missions. Press it to open your level page. You can move or hide it in Customise Home, and "Hide levels and XP" in Settings removes it.
- **Star ratings are no longer cut off** under Recently watched and Loved by. The posters drop to fewer per row when there isn't room.
- **Cancel buttons** in New challenge, New goal, New shared watchlist, Customise Home and the other windows that were missing one.
- **Finished challenges** have their own section on the Friends page, and the number on the Challenges tab only counts current ones.
- **The privacy page** now explains that badges, stats and your level can be shared, and what new profiles start with.

## Names that changed
- The Friends tab "This month" is now "XP table".
- "Favourites" on profiles is now "Top picks". Favourites still means the titles you crowned.
- "Stats" on your own profile is now "Shared stats", because it shows what friends see. It links to your full Stats page.

## What stays the same
- Nothing in your library, sharing choices, XP or badges changes.

## Install
1. Upload everything in `stubs-tidy-1.zip` over the same folders. SHARE-1 needs to be uploaded first.
2. Wait for GitHub Pages to finish, then close and reopen Stubs.

## Quick check
1. Open Profile, then Your level, and press Back. You should be on your profile.
2. Open Badges and reload. You should still be on Badges.
3. On Home, press the missions strip.
4. Open Friends, then Challenges, and check finished ones are at the bottom.

## Tests
- 675 of 676 automated tests pass. The one failure is the old text size one in `css/details.css` (season ratings), which was there before this batch.
- Checked in a desktop browser at phone and PC sizes with made-up accounts. Not tested on a real iPhone or the live site.

## Good to know
- Someone who is signed in but has no profile yet is taken to "Create your profile" when they press the strip on Home, because the level page is part of the profile.
