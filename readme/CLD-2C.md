# CLD-2C: automatic sync

Apply over CLD-2B, keeping every other file. **No new SQL and no Supabase settings to change.**

## Install

1. Export a diary backup from Settings → Library, in each library you use.
2. Copy the ZIP contents over your Stubs source and publish. Generated files are already built.
3. Update **every** device before you rely on sync: close other Stubs tabs and reload. A device still on CLD-2B doesn't sync.

## Try it

1. If you haven't copied your library yet, sign in under Settings → Connections and choose **Preview copy** first (see CLD-2B.md).
2. Choose **Open account library** on two devices. The first sync may ask you to choose between versions if you edited the account library before this update.
3. Rate or review something on one device. It should appear on the other within a minute, or as soon as you return to it.
4. Turn off the connection on both devices, change the same review differently on each, then reconnect. A **1 title needs your choice** button appears on the device that reconnects second.

## How it behaves

- Only an open account library syncs. The device's own library stays local, or on GitHub if you set that up, and is never uploaded unless you copy it.
- Stubs syncs shortly after each edit, when it opens, when you return to it, when the connection comes back, and once a minute while visible. Failures retry by themselves, waiting from 15 seconds up to 5 minutes.
- Offline edits need no action. What is waiting is worked out by comparing the saved diary with the last synced copy, so it survives closing the app or a crash.
- Changes to different details of the same title are combined. If the same detail was changed in two places, the account's version is shown, this device's version is kept, and you choose. Everything else keeps syncing.
- An edit beats a deletion: the title is kept and you are asked.
- Device clocks don't decide who wins once a device has synced.
- Syncing waits while an entry form or a tool window is open.
- Region, Home, sorting, sections, hidden collections, followed franchises, streaming services and discovery feedback follow the account. Layouts, column counts, page sizes and motion stay with each device. API keys, tokens and drafts are never uploaded.
- **Sign out** removes this browser's copy of the account library, including API keys entered in it, but only if everything has synced. Otherwise it warns you and keeps the copy.

## Limitations and security

- Choices are stored on the device that needs to make them, not in the account.
- A signed-in browser holds a readable copy of the library. Sign out on shared devices, and use a separate browser profile for each person.
- TV status, seasons and watched episodes are decided together, so ticking different episodes on two offline devices asks you to choose.
- Each visible device makes one small request a minute. Nothing is sent in the background while Stubs is closed.
- If the account's data is ever reset on the server, syncing stops instead of deleting this browser's copy. Export a backup at that point.
- Password reset has no screen yet, and there is no single full account export (both CLD-2D).
