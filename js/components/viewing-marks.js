// The marks on a viewing: like, favourite, rewatch and hidden from friends.
import { esc } from "../core/dom.js";
import { FAVI } from "../features/favourites.js";

const LIKEI = '<svg class="i fi" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/></svg>';
export const markLabel = (act, on) => (act === "d-fav" ? (on ? "Remove from favourites" : "Add to favourites") : on ? "Unlike this viewing" : "Like this viewing");
const mark = (e, act, on, icon) => '<button class="btn" data-act="' + act + '" data-id="' + esc(e.id) + '" type="button" aria-pressed="' + on + '" aria-label="' + markLabel(act, on) + '" title="' + markLabel(act, on) + '">' + icon + "</button>";
export const barMarks = (e, favourite) => mark(e, "d-fav", !!favourite, FAVI) + mark(e, "d-like", !!e.liked, LIKEI);
export const markPills = (e, favourite) => [e.liked && "♥ Liked", favourite && "♛ Favourite", e.rewatch && "↻ Rewatch", e.priv && "Hidden from friends"].filter(Boolean);

const flag = (name, text) => '<button class="tg" data-flag="' + name + '" type="button" aria-pressed="false">' + text + "</button>";
export const flagButtons = () => '<div class="f"><div class="toggles">' + flag("liked", '<span class="heart-icon" aria-hidden="true">♥</span> Like') + flag("rewatch", "↻ Rewatch") + flag("fav", FAVI + " Favourite") + "</div></div>";
export const hideSwitch = (on) => '<label class="switch f hide-viewing"><span>Hide from friends<small class="note">Only you will see this viewing</small></span><input type="checkbox" id="f-priv"' + (on ? " checked" : "") + "></label>";
