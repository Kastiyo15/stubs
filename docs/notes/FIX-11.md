# FIX-11: Up next pictures and a smaller Recent activity

Install this on top of FIX-10. The order is PRO-1, PRO-2, FIX-9, DET-1, FIX-10, FIX-11. It has no SQL and no new setting.

## What went wrong
On the Watchlist page, Up next cards with a one-line title showed their picture about 12px lower than cards with a two-line title. The pictures were the same size, but the browser was centring each card's contents.

## What's new
- **Up next:** every picture starts at the top of its card and is the same size.
- **Recent activity on the Diary page starts closed.** It shows one line with the latest thing you watched. If you open it, that device remembers.
- **When open, it is smaller:** shorter rows, slightly smaller text and no lines between rows. On a computer the box is 640px wide instead of the full page.

## Setup
1. Unzip `stubs-fix-11.zip` over your copy of the app, keeping the folders, and upload it to GitHub as usual.
2. Wait for GitHub Pages to finish, open Stubs, wait a few seconds, then close and open it again.

## Tests
- 543 automated tests pass, 0 fail. Two are new.
- In Chrome at computer and phone width, before and after: the picture position was 13px down on one-line titles and now matches on every card. Recent activity went from 314px to 247px tall when open on a computer, and is 42px closed.
- The Up next fix was also checked in Safari's engine on Linux, where the same fault showed before.
- Not tested on a real iPhone or on your live site.

## Check
1. Open Watchlist. All Up next pictures should line up.
2. Open Diary. Recent activity should be closed. Open it, reload, and it should still be open.

## Limits
- Everyone starts with it closed, including on devices where it was open before.
