import { knownLocation } from "../core/title-location.js";
import { norm, raw } from "../core/library.js";
import { uid } from "../core/format.js";
import { candidateTitle, libraryMatch } from "../core/title-candidates.js";
import { openSheet } from "./review-editor.js";
import { openDetail } from "./title-details.js";

export function openCandidateLog(c, metadata = {}, { watchedOnly = false } = {}) {
  const known = libraryMatch(c, raw());
  if (known && !known.wl) return watchedOnly ? openSheet(known.id) : openSheet(null, { again: known });
  const draft = known || norm({ ...metadata, ...candidateTitle(c), ...knownLocation(metadata), id: uid(), wl: true, added: Date.now() });
  return openSheet(null, { fromWl: draft, watchedOnly });
}
export function openCandidateRecord(c) {
  const known = libraryMatch(c, raw());
  if (known) return openDetail(known.id);
}
