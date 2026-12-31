# STAT-3: People tab on large screens

Install after STAT-2. No SQL and no settings to change.

## What changed
- **Most watched actors**: the number 1 photo is about half the size it was. Numbers 2 to 10 are now a ranked list, where before only 2 to 5 showed. Each actor has a small graph with one bar for each title, taller and brighter the higher you rated it.
- **Highest rated actors**: the five faces sit in one row.
- **Directors**: the chart is about half as tall, has its heading beside it and shows more directors. Anyone who would end up too far from their real rating stays in the lists underneath.
- Phones get the same ranked actor list with the graphs.

## Install
1. Unzip `stubs-stat-3.zip`.
2. Upload everything inside it to the repository, replacing the files already there.
3. Open the site and refresh once.
4. Open Stats, then People.

## Limits
- Tested in Chrome with a sample library, from phone size up to 2560 pixels wide. Not tested on a real iPhone, in Safari or on the live site.
- An actor's graph stops at 40 bars.
