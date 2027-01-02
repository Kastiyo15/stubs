import { episodeLabel } from "../core/episode-diary.js";
import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { fmtDate } from "../core/format.js";
import { locationText } from "../core/title-location.js";
import { FAVI } from "../features/favourites.js";
import { tileScore } from "../services/scores.js";
import { personalStars } from "./ratings.js";
import { qaBtn } from "./quick-actions.js";

// Keep the same artwork, metadata and rating vocabulary across title pages.
export function titleArtwork(e, layout) {
  const portrait = layout === "poster" || layout === "list";
  const path = portrait ? e.po || e.bd : e.bd || e.po;
  return path ? {path, url:IMG+(path===e.po ? "w342" : "w780")+path} : {path:"",url:""};
}
export function titleLocation(e) {
  const location=locationText(e,true);
  return location ? '<span class="card-location" title="'+esc(locationText(e))+'">'+esc(location)+'</span>' : "";
}
export function titleKind(e, seasons=false) {
  const kind=e.kind==="tv"?"tv":"film";
  return '<span class="kind '+kind+'">'+(kind==="tv"?"TV"+(seasons&&e.seasons?" · "+esc(e.seasons):""):"Film")+'</span>';
}
export function titleFlags(e,{favourite=e.fav, liked=e.liked, summary=false, rewatch=false}={}) {
  const rating = personalStars(e.rating);
  return (summary && rating ? rating.replace('class="stars"', 'class="stars" title="'+esc("Rating from " + (fmtDate(e.watched) || "an undated viewing"))+'"') : rating) +
    (liked?'<span class="heart" aria-label="'+(summary?"Has liked viewings":"Liked viewing")+'" title="'+(summary?"At least one viewing is liked":"Liked viewing")+'">♥</span>':"")+
    (favourite?'<span class="favi" aria-label="Favourite title" title="Favourite title">'+FAVI+'</span>':"")+
    (rewatch&&e.rewatch?'<span aria-label="Rewatch" title="Rewatch">↻</span>':"");
}
const genres=(e,n)=>e.genres?.length?'<div class="tags">'+e.genres.slice(0,n).map(g=>'<span class="tag">'+esc(g)+'</span>').join("")+'</div>':"";

// What a button needs to open one episode, or a day of them.
export const episodeAttrs=e=>e.episodes ? 'data-episode-day="'+esc(e.diaryKey)+'"' : 'data-episode-season="'+e.episode.season+'" data-episode-number="'+e.episode.number+'" data-episode-date="'+esc(e.episode.date)+'"';
const RATED=4;
function dayRatings(e) {
  const rated=e.episodes.filter(x=>x.rating);
  return rated.length?'<ul class="ep-ratings">'+rated.slice(0,RATED).map(x=>'<li><span>E'+x.episode.number+'</span>'+personalStars(x.rating)+'</li>').join("")+(rated.length>RATED?'<li>+'+(rated.length-RATED)+' more</li>':"")+'</ul>':"";
}

export function libraryCard(e,{mode="diary",layout="grid",lazyBackground=false,dateBadge="",statusHtml="",favourite=e.fav,summary=false}={}) {
  const watch=mode==="watch", seen=mode==="watched", eps=!!(e.episode||e.episodes);
  const artwork=titleArtwork(e,layout);
  // Keep the Diary/Watchlist handoff observer, while Watched retains its existing
  // stable lazy image nodes across incremental filter changes.
  const artAttr=seen ? "" : lazyBackground ? ' data-art="'+esc(artwork.url)+'"' : artwork.url?' style="--img:url(\''+esc(artwork.url)+'\')"':"";
  const image=seen && artwork.url?'<img alt="" loading="lazy" decoding="async" src="'+esc(artwork.url)+'">':"";
  const placeholder=seen&&!image?'<span class="watched-placeholder">'+esc(e.title)+'</span>':"";
  const art='<div class="cimg'+(seen?' watched-art':'')+'"'+artAttr+'>'+image+placeholder+dateBadge+(eps?"":tileScore(e))+'</div>';
  const kind=eps ? '<span class="kind tv">'+episodeLabel(e)+(e.episodes?' · '+e.episodes.length+' episodes':"")+'</span>' : titleKind(e,!watch&&!seen);
  const title='<div class="t"><span class="title">'+esc(e.title)+'</span>'+(!watch&&e.year?'<span class="yr">'+e.year+'</span>':"")+'</div>';
  const where=titleLocation(e);
  const notes=watch?e.note:seen?"":e.review;
  const details=watch ? '<div class="wl-meta">'+kind+(e.year?' · '+e.year:"")+(where?' · '+where:"")+(e.prio?' · <span class="prio-'+e.prio+'">'+(e.prio==="high"?"High":"Low")+' priority</span>':"")+'</div>'
    : '<div class="meta"><span class="row-kind">'+kind+statusHtml+'</span><span class="rating-group">'+titleFlags(e.episodes?{}:e,{favourite:!eps&&favourite,liked:!eps&&e.liked,summary:seen||summary,rewatch:!seen})+'</span></div>'+
      (e.episodes?dayRatings(e):"")+(where?'<div class="card-location-row">'+where+'</div>':"");
  const date=!watch&&!seen?'<span class="row-date">'+esc(fmtDate(e.watched)||"Undated")+'</span>':"";
  const cta=watch?'<button type="button" class="btn pri sm wl-act" data-act="login" data-id="'+esc(e.id)+'" aria-label="Log '+esc(e.title)+'">Log</button>':"";
  const label=e.episodes?e.title+", "+episodeLabel(e)+" on "+fmtDate(e.watched):eps?"Edit "+e.title+" "+episodeLabel(e)+" viewing on "+fmtDate(e.episode.date):"";
  return '<article class="card library-card'+(eps?' episode-card':'')+(watch?' wl':seen?' watched-card':'')+'"'+(eps?' data-k="'+esc(e.diaryKey)+'"':'')+'><button type="button" class="cmain" style="--card-fy:'+Number(e.focus??25)+'%" data-id="'+esc(e.id)+'"'+(eps?' '+episodeAttrs(e)+' aria-label="'+esc(label)+'"':"")+'>'+art+
    '<div class="cbody">'+title+details+date+(notes?'<p class="rev">'+esc(notes)+'</p>':"")+(seen&&layout==="poster"?"":genres(e,watch?3:4))+'</div></button>'+cta+
    (eps?"":qaBtn(e, seen&&e.views || summary?{scope:"summary"}:undefined))+'</article>';
}
