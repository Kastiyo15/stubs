import { IMG } from "../core/constants.js";
import { esc } from "../core/dom.js";
import { STATUS, safeImg } from "../core/validation.js";

const arrow = '<svg class="i collection-link-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
function picture(e,cls="collection-link-art") {
  const p = safeImg(e?.po);
  return '<span class="'+cls+'">'+(p?'<img src="'+IMG+'w185'+esc(p)+'" alt="" loading="lazy" decoding="async">':'')+'</span>';
}
const count = p => p.total ? p.completed+" of "+p.total+" completed" : "No released titles";
const bar = p => p.total ? '<progress class="collection-progress'+(p.status==="completed"?" complete":"")+'" max="'+p.total+'" value="'+p.completed+'" aria-label="'+p.percent+'% completed"></progress>' : "";
const progress = p => '<span class="collection-link-meta">'+esc(count(p))+(p.total?'<b>'+p.percent+'%</b>':'')+'</span>'+bar(p);
const art = p => p.titles.find(e=>e.po);
export function franchiseLinks(memberships) {
  if (!memberships.length) return "";
  return memberships.map(({l,progress:p,member:e})=>'<button type="button" class="collection-link franchise-member-link" data-open-franchise="'+esc(l.id)+'" aria-label="'+esc("View franchise "+l.name+", watch position "+e.rank+", "+count(p))+'">'+
    picture(art(p))+'<span class="collection-link-copy"><small>Part of franchise · Watch position '+e.rank+'</small><strong>'+esc(l.name)+'</strong>'+progress(p)+'</span>'+arrow+'</button>').join("");
}
function continuationCard({l,progress:p,next:e}) {
  const meta = [e.kind==="tv"?"TV":"Film",e.year,e.seen ? STATUS[e.status] || "In progress" : e.watchlisted ? "On watchlist" : ""].filter(Boolean).join(" · ");
  return '<button type="button" class="collection-resume-card franchise-resume-card" data-open-franchise="'+esc(l.id)+'" aria-label="'+esc("View franchise "+l.name+", next "+e.title)+'">'+picture(e,"collection-resume-art")+
    '<span class="collection-resume-copy"><small class="collection-resume-name" title="'+esc(l.name)+'">'+esc(l.name)+'</small><strong title="'+esc(e.title)+'">'+esc(e.title)+'</strong><small>'+esc(meta)+'</small>'+progress(p)+'</span>'+arrow+'</button>';
}
export function franchiseContinuationSection(rows,id) {
  if (!rows.length) return "";
  return '<section class="collection-resume-section franchise-resume-section" id="'+esc(id)+'"><div class="collection-resume-heading"><h2>Continue a franchise</h2><button type="button" class="plink" data-franchises-view="in-progress">View all</button></div><div class="collection-resume-strip">'+rows.map(continuationCard).join("")+'</div></section>';
}
export function franchiseStatsSection(s) {
  if (!s.tracked) return "";
  const metric = (label,n,filter) => '<button type="button" class="collection-stat-metric" data-franchises-view="'+filter+'"><strong>'+n+'</strong><span>'+label+'</span></button>';
  return '<section class="panel collection-stat-panel" id="stat-franchises"><div class="collection-resume-heading"><h2>Franchises</h2><button type="button" class="plink" data-franchises-view="all">View all</button></div>'+
    '<div class="collection-stat-metrics">'+metric("Completed",s.completed,"completed")+metric("In progress",s.inProgress,"in-progress")+metric("Not started",s.notStarted,"not-started")+'</div>'+
    (s.best.length?'<h3>Highest rated franchises</h3><div class="collection-stat-best">'+s.best.map(({l,progress:p})=>'<button type="button" class="collection-stat-rank" data-open-franchise="'+esc(l.id)+'">'+picture(art(p))+'<span><strong>'+esc(l.name)+'</strong><small>'+esc(count(p))+'</small></span><b class="collection-rating">★ '+p.averageRating.toFixed(1)+'</b>'+arrow+'</button>').join("")+'</div>':'')+'</section>';
}
