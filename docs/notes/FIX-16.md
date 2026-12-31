# FIX-16: Matching popups and buttons

Install after FIX-15. No SQL and no settings to change.

## What changed
- **Buttons in popups:** Cancel is on the left and the main action is bottom right. The row stays in view while the rest of the popup scrolls. On phones the buttons fill the width.
- **Delete buttons:** one style, pink text with a pink outline. Beside a Save button they sit on the left.
- **"Are you sure?":** always the app's own window, never the browser's grey box. It opens over what you were doing, so Cancel takes you back to it.
- **Selected pills:** purple everywhere.
- **Tabs:** Lists and Discover now have the same underlined tabs as Stats, Friends and Settings. The calendar's Month and List switch is boxed, like other view switches.
- **Close button and heading:** the same round close button and heading font in popups and side panels.
- **Settings:** the streaming region saves as soon as you leave the box. Only Connections (API keys and GitHub) still has a Save button.
- **Wording:** "Log" on a title and "Log a title" everywhere else.
- **Going back:** Back closes the open panel, one layer at a time. An entry with unsaved changes asks first.
- **Watch Tonight:** the picks scroll into view when they are ready, because the button is now always on screen.

## Install
1. Unzip `stubs-fix-16.zip`.
2. Upload everything inside it to the repository, replacing the files already there.
3. On your iPhone, close Stubs completely, open it, then close and open it once more so it picks up the new version.

## Check
1. Open Watch Tonight and scroll. Reset and Find five picks should stay at the bottom.
2. Edit an entry, change the review, then swipe back. It should ask before discarding.
3. Delete a list from its three-dot menu, press Cancel, and check that the list is still there.
4. In Settings, General, change the streaming region and leave the box. It should say it has saved.
5. If you're signed in, open Edit profile and one shared watchlist's options, because those were not tested with a real account.

## Limits
- Tested in simulated phone and computer browsers, not on a real iPhone or with a signed-in account.
- If Stubs has no earlier page to go back to, Back can't close a panel. Use the close button.
- Choices between two equal options, such as "Use this device's" and "Keep the account's", keep their own layout.
