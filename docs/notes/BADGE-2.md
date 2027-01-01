# BADGE-2: badges your friends can see

Goes on top of BADGE-1. Needs one SQL file. Nothing is shared until you choose it.

## What's new
- **A Badges choice in "Who can see what".** Only me, Friends, or Everyone on Stubs. It starts as Only me for everybody.
- **A one-time offer on your profile.** Under your badges: "Friends can't see your badges yet", with "Share with friends" and "Not now".
- **Choose your six.** On the All badges page. They show in the order you choose them. A milestone you choose moves up by itself as you reach the next level. With none chosen, your newest six show.
- **Badges on friends' profiles.** Their six are on the Profile tab, and a Badges tab has the rest. You see what they have earned, not what they haven't.

## Install
1. In Supabase, open the SQL editor, paste all of `202612280017_badge2.sql` and run it once.
2. If BADGE-1 isn't installed yet, upload its files first.
3. Unzip `stubs-badge-2.zip` and upload everything in it over the same folders.
4. Wait for GitHub Pages to finish, then close and reopen Stubs.

If the files go up before the SQL is run, Stubs still works. Sharing and choosing badges stay hidden until it is.

## Check it
1. Open Profile and press "Share with friends", or use "Who can see what".
2. On your profile, press the three dots, then "Preview as a friend". Your badges should be there.
3. On that page press "Anyone else on Stubs". They should not.
4. Ask a friend to open your profile. Blocked people and strangers see no badges when you chose Friends.

## What others can and can't see
- Viewings hidden from friends never count, so your own page can show more badges than friends see.
- If you share viewings from a chosen day, only those with a date from then on count. For TV, only episodes with their own date count.
- Badges show their name and date, and some say a little more, such as the director's name.
- A franchise you made yourself is only named to people who can also see that list.
- Changing to Only me deletes the saved badges from your account's profile straight away.

## Good to know
- Your own app works the badges out and sends them after it syncs. If you hide or delete an entry, friends can still see the old badges until your app has synced.
- Changing who can see badges, the first shared day or a list's sharing clears them for a moment, until your app sends the new ones.
- The beta check SQL is updated too, so it knows about the new function.
