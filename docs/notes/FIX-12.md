# FIX-12: Watch Tonight and search spacing

Install this on top of LIST-1. The order is PRO-1, PRO-2, FIX-9, DET-1, FIX-10, FIX-11, LIST-1, FIX-12. It has no SQL and no new setting.

## What's new
- **Watch Tonight, TV shows:** the Film runtime box disappears, and the note below only says "Streaming data uses GB." Both come back for Films or Film or TV. Streaming moves up beside Genre, and the score slider takes the full row so there is no gap.
- **Watch Tonight note:** 16px of space above it and 20px below. It was touching the buttons.
- **Search:** a highlighted row now has 10px of space on the left and right. The pictures still line up with the heading. The titles Watch Tonight picks had the same fault and are fixed too.

## Setup
1. Unzip `stubs-fix-12.zip` over your copy of the app, keeping the folders, and upload it to GitHub as usual. Include `index.html` and the whole `generated` folder together.
2. Wait for GitHub Pages to finish, open Stubs, wait a few seconds, then close and open it again.

## Tests
- 552 automated tests pass, 0 fail. Two are new.
- In Chrome at computer and phone size with made-up titles: switching between all three types, Reset filters, closing and reopening on TV shows, picking titles, and highlighting search rows. Nothing runs off the side.
- Not tested on a real iPhone or on your live site.

## Check
1. Open Watch Tonight and press TV shows, then Films.
2. Open search and move over the results.

## Limits
- Choosing TV shows clears any film runtime you had set, as before.
