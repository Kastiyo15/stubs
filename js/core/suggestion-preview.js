import { norm } from "./library.js";
import { knownLocation } from "./title-location.js";
import { candidateTitle } from "./title-candidates.js";

// A preview is never a library entry: only public metadata crosses this boundary.
export function suggestionPreview(c, metadata = {}) {
  return norm({
    ...candidateTitle(c),
    ...(metadata.title ? { title: metadata.title } : {}),
    year: metadata.year || c.year,
    po: metadata.po || c.po,
    bd: metadata.bd || c.backdrop || c.bd,
    runtime: metadata.runtime || c.runtime,
    ns: metadata.ns || c.ns,
    genres: metadata.genres?.length ? metadata.genres : c.genres,
    cast: metadata.cast?.length ? metadata.cast : c.cast,
    castSource: metadata.castSource || c.castSource,
    directors: metadata.directors?.length ? metadata.directors : c.directors,
    imdb: metadata.imdb || c.imdb,
    countries: metadata.countries?.length ? metadata.countries : knownLocation(c).countries,
    languages: metadata.languages?.length ? metadata.languages : knownLocation(c).languages,
    originalLanguage: metadata.originalLanguage || c.originalLanguage || c.lang,
    id: "preview:" + c.kind + ":" + (c.id || c.title + ":" + c.year),
    wl: false,
  });
}
