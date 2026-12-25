// Preserve each Home shelf independently, across tab changes and DOM redraws.
// Positions are session-only UI state; no diary or preference writes.
const positions = new Map();

function shelfAnchor(left, stride, count) {
  if (!(left > 1) || !(stride > 0) || !count) return { atStart: true };
  const index = Math.min(count - 1, Math.max(0, Math.round(left / stride)));
  return { index, fraction: left / stride - index };
}
export function shelfPosition(left, stride, keys) {
  const anchor = shelfAnchor(left, stride, keys.length);
  return anchor.atStart ? anchor : { ...anchor, key: keys[anchor.index] };
}

export function shelfOffset(saved, stride, keys, max) {
  if (!saved || saved.atStart || !(stride > 0) || !keys.length || !(max > 0)) return 0;
  const match = saved.key ? keys.indexOf(saved.key) : -1;
  const index = match >= 0 ? match : Math.min(keys.length - 1, saved.index);
  return Math.max(0, Math.min(max, (index + saved.fraction) * stride));
}

const visible = row => row?.isConnected && !row.closest("[hidden]") && row.getClientRects().length > 0;
const rows = root => [...root.querySelectorAll("[data-home-row]")];
function key(card) {
  const data = card.dataset;
  const entry = card.querySelector("[data-id], [data-detail]");
  if (data.homeKey) return data.homeKey;
  if (data.openCollection) return "collection:" + data.openCollection;
  if (data.openFranchise) return "franchise:" + data.openFranchise;
  return entry ? "entry:" + (entry.dataset.id || entry.dataset.detail) : "";
}
function measure(row) {
  const items = row.children;
  if (!items.length) return { stride: 0, items };
  const first = items[0].getBoundingClientRect();
  const stride = items[1]
    ? items[1].getBoundingClientRect().left - first.left
    : first.width + (parseFloat(getComputedStyle(row).columnGap) || 0);
  return { stride, items };
}
export function rememberHomeRow(row) {
  const id = row?.dataset.homeRow;
  if (!id || !visible(row)) return;
  const { stride, items } = measure(row);
  if (!items.length || !(stride > 0)) return;
  // A favourites shelf can contain hundreds of cards. During a swipe,
  // inspect just the nearest anchor instead of querying every card.
  const anchor = shelfAnchor(row.scrollLeft, stride, items.length);
  positions.set(id, anchor.atStart ? anchor : { ...anchor, key: key(items[anchor.index]) });
}

export function rememberHomeRows(root) {
  for (const row of rows(root)) rememberHomeRow(row);
}

export function restoreHomeRows(root) {
  for (const row of rows(root)) {
    const saved = positions.get(row.dataset.homeRow);
    if (!saved || !visible(row)) continue;
    const { stride, items } = measure(row);
    row.scrollLeft = shelfOffset(saved, stride, Array.from(items, key), row.scrollWidth - row.clientWidth);
  }
}
