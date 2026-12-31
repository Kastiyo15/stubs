# FIX-9: Animations back, squarer corners

Install this on top of PRO-2. If PRO-1 and PRO-2 aren't in yet, do those first, with their SQL files. FIX-9 has no SQL and no new setting.

## What went wrong
The animations were still in the app but finished in under a thousandth of a second. FIX-1 began compressing the stylesheet, which rewrites "220ms" as ".22s". The animation code read only the number, so it played for 0.22 ms.

## What's new
- **Animations run at their original speeds again:** the sliding highlight on tabs and buttons, page and card movement, and the counting numbers and charts in Stats.
- **Friends and Profile tabs** now have the sliding highlight too, on your own profile and on friends'.
- **Squarer corners** everywhere: 2, 3, 4, 5 and 6px (they were 6, 10, 12, 14 and 20px). A few small chart corners that had their own size now follow the same set. Posters on shared pictures are squarer too.

## What stayed round
- Circles: profile photos, faces, the close and arrow buttons, the phone's + button, spinners.
- Pills: filter chips such as All / Films / TV, status choices, genre and tag labels, count badges, switches.
- The ends of progress and rating bars.

## Setup
1. Unzip `stubs-fix-9.zip` over your copy of the app, keeping the folders, and upload it to GitHub as usual.
2. Wait for GitHub Pages to finish, open Stubs, wait a few seconds, then close and open it again.

## Tests
- 530 automated tests pass, 0 fail. Three are new. One checks every scripted animation against the finished stylesheet, and it fails with the old code.
- In Chrome, at computer and phone width, the animation times match your original upload, and the Stats numbers count up again.
- Not tested in Safari, on a real iPhone or on your live site.

## Check
1. On your PC, click between tabs and pages: the highlight should slide.
2. Open Stats: the numbers should count up.
3. If nothing moves, look at Settings, Motion. "System" follows your device, so choose "Full" if your device is set to reduce motion.

To change the corners again, edit the five `--r-` values in `css/base.css` and run `npm run build`.
