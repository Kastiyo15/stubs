import { suggestionPreview } from "../core/suggestion-preview.js";
import { keyer, norm, raw } from "../core/library.js";
import { uid } from "../core/format.js";
import { candidateTitle, libraryMatch } from "../core/title-candidates.js";
import { openSheet } from "./review-editor.js";

export function openCandidateLog(c, metadata = {}, { watchedOnly = false } = {}) {
  const rows = raw(), item = candidateTitle(c), key = keyer([...rows, item]);
  const active = item.kind === "tv" && rows.find(e => !e.wl && e.status === "watching" && key(e) === key(item));
  const known = active || libraryMatch(c, rows);
  if (known && !known.wl && known.kind === "tv" && known.status === "watching") return openSheet(known.id, { logEpisode: !watchedOnly });
  if (known && !known.wl) return watchedOnly ? openSheet(known.id) : openSheet(null, { again: known });
  const draft = known || norm({ ...suggestionPreview(c, metadata), id: uid(), wl: true, added: Date.now() });
  return openSheet(null, { fromWl: draft, watchedOnly });
}
