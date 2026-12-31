# FIX-14: Recently logged, and filters beside the headings on Lists

Install on top of FIX-13. No SQL.

## What was wrong
The Recent activity box on the Diary page and the Recently logged row on Home both used the internal style name "recent". Recent activity arrived in FEAT-3, and FIX-11 then limited it to 640px wide, which squeezed Recently logged on Home as well. No data was affected.

## What changed
- Recently logged uses the full width again, with cards the size they were before.
- Lists, Franchises: the All, In progress, Completed and Not started buttons sit on the right of the same row as "Your franchises", in the same style as "Your lists".
- Lists, Collections: a "Your collections" heading with its buttons on the right, to match.
- On a phone the buttons don't fit beside the title, so they sit directly under it and scroll sideways if needed.
- A new automated test fails if the Diary, Home and Lists pages share a style name again.

## Install
1. Upload the files in the ZIP over the ones on GitHub, keeping the folders.
2. When GitHub Pages has finished, close and reopen Stubs. Do it twice if the old page still shows.

## Tested
555 simulated tests pass. Every page was compared with how it looked before FEAT-3 on PC and phone sizes in Chrome with sample data. Friends and Profile were only seen signed out; their style names were checked in the code. Not tested on a real iPhone or the live site.
