# Stubs

## Deploy the included release

Export a diary backup from Settings before changing the site. Copy the contents of this folder into the existing site directory, keeping index.html at its current URL. Keep the same browser profile and site origin so the browser can find your existing diary and settings. Leave your diary JSON and any other personal files in place.

The release is ready to host. Keep index.html, manifest.webmanifest, sw.js, assets/, css/, js/ and generated/ together. Upload them as a single release. Open the app online once and check the offline status in Settings before disconnecting. Offline caching needs HTTPS or localhost.

You can also open index.html directly from the extracted folder. Browsers may isolate storage for local files, so opening a new copy can show an empty diary. Use the original site to access existing browser data.

## Find the code

| Location | Responsibility |
| --- | --- |
| index.html | Page structure, navigation and dialog containers |
| css/ | Stylesheets, joined in the order listed in css/app.css. Keep that order when moving styles. |
| js/app.js | Entry point: loads data and connects handlers |
| generated/ | The script and stylesheet the page loads, the two parts it loads later (account and map), and the offline file list. Made by npm run build |
| assets/fonts/ | The two typefaces and their licences |
| js/pages/ and js/stats/ | Page rendering and individual statistics sections |
| js/components/ | Shared controls and reusable UI |
| js/events/ and js/features/ | User interactions and workflows |
| js/core/ | State, browser storage, diary format, merge rules, credits and seasons |
| js/services/ | GitHub and TMDB requests, sync, storage providers, cloud accounts, backups and writes |
| supabase/ | Database migrations, run in file-name order, account isolation checks, and the stubs-film function for shared film lookups |
| js/data/ | Map geometry |
| sw.js | Offline requests and cache lifecycle |
| docs/notes/ | What changed in each earlier batch |
| tests/ | Regression checks using synthetic data |

## Develop

For a local preview run `python -m http.server 8000` in this directory and open http://localhost:8000 in a separate browser profile with sample data. The page loads generated/, so run npm run build after each change to js/ or css/ to see it.

Use Node.js 22 or newer for development. Run `npm ci` once. After editing source files run the following commands from this folder.

```sh
npm test
npm run build
npm run check
```

The build refreshes the script, the stylesheet, the offline file list and the two version numbers in index.html. Commit generated/ and index.html with the source changes. The check command fails if any of them is stale. Keep personal exports and credentials outside the public app folders.

Before releasing, try adding and editing a review, restoring a draft, switching diary layouts and reloading offline. Use a disposable repository for live sync testing.

## Where the library is stored

The main copy is one record in IndexedDB (`js/core/library-store.js`), with the save before it kept beside it. `js/core/storage.js` is the only code that opens and saves the open library. It also keeps the older copy in localStorage (`stubs:v2`) up to date while that fits, so the version before FIX-5A can still open it. Anything that records what has been synced must wait for `stored()` first.
