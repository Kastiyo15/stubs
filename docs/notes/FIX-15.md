# FIX-15: Popups stay still while you type

Install after STAT-3. No SQL and no settings to change.

## What changed on phones
- **Popups with a box to type in stay fixed to the top of the screen.** Before, they were centred, so they dropped and jumped back each time the results changed.
- **Popups and panels stay above the keyboard when the iPhone zooms in.** Before, a slight zoom switched off the part of the app that allows for the keyboard.
- **Every box and menu now uses 16px text**, so the iPhone has no reason to zoom in when you tap one. A few menus look slightly larger.
- **Search results stay in view.** Boxes low down in a popup, such as the title search in New Custom List or the actor search in Filters, move up when you tap them, so the results aren't hidden behind the buttons or the keyboard.
- The Filters panel, and title and log panels, fill the space above the keyboard while you type.

Computers and larger screens are unchanged.

## Install
1. Unzip `stubs-fix-15.zip`.
2. Upload everything inside it to the repository, replacing the files already there.
3. On your iPhone, close Stubs completely, open it, then close and open it once more so it picks up the new version.

## Check on your iPhone
1. Home, search button, type a film name slowly. The popup should not move.
2. Lists, New list, tap the title search at the bottom and type. The results should appear under the box.
3. Watch Tonight, change a menu, then type in Actor. The page should not zoom in.
4. Log a title and type a review. The box and the Save buttons should both be visible above the keyboard.
5. Close the keyboard. The bottom bar should come back in its usual place.

## Limits
- Tested with a simulated keyboard, not on a real iPhone.
- If you pinch to zoom in a long way yourself, popups no longer follow the keyboard.
