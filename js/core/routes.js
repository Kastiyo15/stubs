// Hash routes work on static hosts, offline installations and file:// without
// server rewrites. Only known internal pages are accepted.
const pages = {home:"home",diary:"diary",watched:"watched",watch:"watchlist",discover:"discover",calendar:"calendar",lists:"lists",stats:"stats",friends:"friends",profile:"profile",tags:"tags",settings:"settings"};
const listTypes = ["smart","custom","franchise"];
const personId = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
// A link to someone's profile, or to one of their lists.
export const personHash = (person, list = "") => "#/friends/" + person + (list ? "/" + encodeURIComponent(list) : "");
// Pages inside Friends: a tab, a person, one of their lists, a comparison, a
// shared watchlist or a challenge.
const friendTabs = ["people","month","activity","watchlists","challenges"];
const friendPages = {compare:"compare",group:"watchlists",race:"challenges"};
export function friendHash(page) {
  if (!page) return "#/friends";
  if (page.kind === "tab") return "#/friends/" + page.id;
  return friendPages[page.kind] ? "#/friends/" + friendPages[page.kind] + "/" + page.id : personHash(page.id, page.list);
}
// The tabs and pages inside your own profile.
const profilePages = ["diary","titles","stats","reviews","badges","watchlist","lists","level","sharing","preview"];
export const profileHash = (page) => "#/profile" + (profilePages.includes(page) ? "/" + page : "");
// A year or month in review, inside Stats.
const summaryPeriod = /^\d{4}(-(0[1-9]|1[0-2]))?$/;
export const summaryHash = (of) => (summaryPeriod.test(of || "") ? "#/stats/" + of : "#/stats");
export function routeHash(view, detail = null) {
  if (!Object.hasOwn(pages, view)) return "#/home";
  if (view === "lists" && detail?.id) {
    const type = detail.franchise ? "franchise" : detail.custom ? "custom" : "smart";
    try {
      if(String(detail.id).length<=512) return "#/lists/" + type + "/" + encodeURIComponent(detail.id);
    } catch {}
    return "#/lists";
  }
  return "#/" + pages[view];
}
export function parseRoute(hash) {
  if (typeof hash !== "string" || !hash.startsWith("#/")) return null;
  const segments = hash.slice(2).split("/");
  const view = Object.keys(pages).find(k => pages[k] === segments[0]);
  if (!view) return null;
  if (segments.length === 1) return {view};
  if (view === "stats") return segments.length === 2 && summaryPeriod.test(segments[1]) ? {view, summary:segments[1]} : null;
  if (view === "profile") return segments.length === 2 && profilePages.includes(segments[1]) ? {view, profile:segments[1]} : null;
  if (view === "friends") {
    if (segments.length === 2 && friendTabs.includes(segments[1])) return {view, page:{kind:"tab", id:segments[1]}};
    const kind = Object.keys(friendPages).find(k => friendPages[k] === segments[1]);
    if (kind) return segments.length === 3 && personId.test(segments[2]) ? {view, page:{kind, id:segments[2]}} : null;
    if (segments.length > 3 || !personId.test(segments[1])) return null;
    if (segments.length === 2) return {view, person:segments[1], list:""};
    try {
      const list = decodeURIComponent(segments[2]);
      return list && list.length <= 512 ? {view, person:segments[1], list} : null;
    } catch { return null; }
  }
  if (view !== "lists" || segments.length !== 3 || !listTypes.includes(segments[1])) return null;
  try {
    const id = decodeURIComponent(segments[2]);
    return id && id.length <= 512 ? {view, type:segments[1], id} : null;
  } catch { return null; }
}
