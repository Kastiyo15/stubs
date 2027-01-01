// What Stubs stores and who can see it. Keep this true when features change.
import { popup } from "../components/dialog.js";

const part = (title, items) => "<h3>" + title + "</h3><ul>" + items.map((t) => "<li>" + t + "</li>").join("") + "</ul>";
export function showPrivacy() {
  popup("Privacy", '<div class="privacy">' +
    part("On this device", [
      "Without an account, your diary stays in this browser. Nothing is uploaded unless you turn on GitHub sync or copy it to an account.",
      "API keys and GitHub tokens stay in this browser. They are never added to your account or a backup.",
      "Someone else using this browser profile could read what is stored in it. Sign out when you’re finished on a shared device.",
    ]) +
    part("In your account", [
      "Your email address, diary, ratings, reviews, lists, watchlist, TV progress and some display preferences are stored with Supabase, the service that runs Stubs accounts.",
      "Other people using Stubs can’t see your library unless you create a profile and share parts of it.",
      "The person who runs Stubs can technically read the database, including your library, email address and friendships. They can’t see your password.",
      "If you were invited, your email address is also on the invitation list.",
    ]) +
    part("If you create a profile", [
      "Everyone signed in to Stubs can see your name, username, photo and bio. You choose who sees your top picks, activity, ratings, reviews, watchlist, badges, stats, level and each list. For a new profile, all of these start as Friends except your watchlist and lists, which start as Only me. You can change them before you create it, and at any time after.",
      "Your email address, notes, guided reflections, tags, detailed scores and any viewing hidden from friends are never shared.",
      "Photos are made small on your device first, which also removes details such as where they were taken.",
      "Friends are people you have both agreed to. A request on its own shows nothing extra. If you block someone, neither of you can find or see the other.",
      "Sharing your activity shows titles, dates, stars, which ones you liked or rewatched, and charts made from them: ratings, viewings a month and most watched genres. Viewings hidden from friends are left out of all of it.",
      "Sharing badges shows which ones you’ve earned and when. Some name a genre, a director or a franchise. Sharing stats shows totals such as hours, films, episodes and your longest streak, by year and for all time, with your busiest month and most watched actors, directors, decades and countries, but no titles or exact dates.",
      "Sharing your level shows your level, rank and XP, and puts you in your friends’ monthly XP table. While badges or your level are shared, a copy worked out on your device is kept with your profile. It is removed when you choose Only me. Viewings hidden from friends never count towards badges, stats or levels that others see.",
      "Friends see what you share on the Friends page, on your profile, and beside a title they open that you have also logged. They can also compare their library with what you share, including titles and ratings you have in common.",
      "A link to your profile or a list only opens for people who are signed in and allowed to see it. Anyone else is told it isn’t available.",
      "Who your friends are, and who you have blocked, is stored with your account and isn’t shown to other people.",
      "A title you recommend is stored with your note until either of you leaves or you stop being friends. Your friend sees both, and you aren’t told whether they add or dismiss it.",
      "Everyone in a challenge can see who is taking part and how many titles in each person’s diary count, but not which ones. This applies even if your profile shares nothing. Viewings hidden from friends never count. Leaving stops it at once.",
      "Friends who can see a review can like it and comment. Everyone who can do that sees who liked it and what was said, with names and photos, even if they aren’t friends with each other. You can delete your own comments, and any comment on your reviews. Comments and likes go when you stop being friends with the review’s author, and when either of you removes your profile or account.",
      "Everyone on a shared watchlist can see its titles, who is on it and who added what. When you leave, your titles stay without your name. If the owner deletes the list, their profile or their account, it goes for everyone.",
      "Changes apply at once. Remove your profile at any time, and your library stays as it is.",
    ]) +
    part("Other services", [
      "Film and TV details come from TMDB. When you’re signed in, searches go through the Stubs project at Supabase, which keeps TMDB’s answers for about a week without recording who asked, and counts how many lookups you make. With your own TMDB key, they go straight to TMDB.",
      "Artwork always loads from TMDB, which can see your internet address. Episode ratings come from OMDb if you add a key.",
      "The app and its fonts are delivered by its web host. Like any website, the host can see your internet address.",
      "Stubs has no adverts and no tracking.",
    ]) +
    part("Leaving", [
      "Download everything in your account at any time under Settings, Account.",
      "Delete account removes your account, its library, your profile, friendships and your invitation. Supabase may keep technical logs for a time.",
      "Other devices keep their copy until you remove it there.",
    ]) + "</div>");
}
