// Discover preferences affect only new discovery candidates, never the diary,
// deliberate title searches, similar-title lookup or saved Watchlist entries.
import { languageCode } from "./title-location.js";

export const COUNTRY_OPTIONS = [
  ["GB", "United Kingdom"], ["US", "United States"], ["CA", "Canada"], ["AU", "Australia"],
  ["IE", "Ireland"], ["NZ", "New Zealand"], ["FR", "France"], ["DE", "Germany"],
  ["ES", "Spain"], ["IT", "Italy"], ["SE", "Sweden"], ["DK", "Denmark"],
  ["NO", "Norway"], ["NL", "Netherlands"], ["JP", "Japan"], ["KR", "South Korea"],
  ["CN", "China"], ["HK", "Hong Kong"], ["IN", "India"], ["TW", "Taiwan"],
  ["MX", "Mexico"], ["BR", "Brazil"], ["AR", "Argentina"],
];
export const EXCLUSION_OPTIONS = [
  [10767, "Talk shows", "tv"], [10764, "Reality TV", "tv"], [10763, "News", "tv"],
  [10766, "Soap operas", "tv"], [10762, "Kids", "tv"],
  [99, "Documentaries", "both"], [16, "Animation", "both"],
];
export const discoverDefaults = () => ({
  region: "GB", language: "prefer", countries: ["GB", "US"],
  excluded: [10767, 10764, 10763, 10766],
});
const countryCodes = new Set(COUNTRY_OPTIONS.map(([code]) => code));
const exclusionIds = new Set(EXCLUSION_OPTIONS.map(([id]) => id));
function unique(values, allowed) {
  return [...new Set(values.filter(value => allowed.has(value)))];
}
export function normalizeDiscoverPreferences(value) {
  const defaults = discoverDefaults(), p = value && typeof value === "object" ? value : {};
  return {
    region: p.region === "" || countryCodes.has(p.region) ? p.region : defaults.region,
    language: ["prefer", "english", "all"].includes(p.language) ? p.language : defaults.language,
    countries: Array.isArray(p.countries) ? unique(p.countries, countryCodes) : defaults.countries,
    excluded: Array.isArray(p.excluded) ? unique(p.excluded.map(Number), exclusionIds) : defaults.excluded,
  };
}

const genreIds = value => String(value ?? "").split(/[,|]/).map(Number).filter(n => n > 0);
const candidateLanguage = c => languageCode(c.originalLanguage || c.lang);
export function applicableExclusions(prefs, kind, params = {}) {
  const explicitlyIncluded = new Set(genreIds(params.with_genres));
  return prefs.excluded.filter(id =>
    EXCLUSION_OPTIONS.some(([n, , k]) => n === id && (k === kind || k === "both"))
      && !explicitlyIncluded.has(id));
}
export function discoverPolicy(prefs, params = {}, explicit = false) {
  // Only deliberate user-chosen Explore filters may override exclusions or
  // original-language preferences. Automatic taste shelves cannot override.
  const country = explicit && params.with_origin_country ? String(params.with_origin_country) : "";
  const language = explicit && params.with_original_language ? languageCode(params.with_original_language) : "";
  return {
    ...prefs,
    region: country || language ? "" : prefs.region,
    countries: country || language ? [] : prefs.countries,
    language: language || country ? "all" : prefs.language,
    requestedLanguage: language,
    include: explicit ? params.with_genres : null,
    without: params.without_genres,
  };
}
export function discoverQueryPlans(kind, params, policy) {
  const p = { ...params };
  if (kind === "film" && policy.region && !p.region) p.region = policy.region;
  const excluded = [...new Set([
    ...genreIds(p.without_genres),
    ...applicableExclusions(policy, kind, { with_genres: policy.include }),
  ])];
  if (excluded.length) p.without_genres = excluded.join(",");
  if (policy.requestedLanguage) p.with_original_language = policy.requestedLanguage;
  if (p.with_original_language) return [p];
  if (policy.language === "english") return [{ ...p, with_original_language: "en" }];
  // A bounded second lane supplies English-language candidates while retaining
  // an international lane. This avoids an English-only filter masquerading as
  // a preference. Explicit sort order is respected in each lane.
  if (policy.language === "prefer") return [{ ...p, with_original_language: "en" }, p];
  return [p];
}

export function candidateAllowed(c, policy) {
  const lang = candidateLanguage(c);
  if (policy.requestedLanguage && lang !== policy.requestedLanguage) return false;
  if (policy.language === "english" && lang !== "en") return false;
  const excluded = new Set([
    ...applicableExclusions(policy, c.kind, { with_genres: policy.include }),
    ...genreIds(policy.without),
  ]);
  return !(c.gids || []).some(id => excluded.has(Number(id)));
}

const regionNames = new Map(COUNTRY_OPTIONS);
function preferredCountry(c, prefs) {
  if (!prefs.countries.length) return 0;
  const countries = c.originCountries || [];
  const names = c.countries || [];
  return prefs.countries.some(code => countries.includes(code) || names.includes(regionNames.get(code))) ? 1 : 0;
}
export function discoveryPriority(c, policy) {
  return (policy.language === "prefer" && candidateLanguage(c) === "en" ? 2 : 0) + preferredCountry(c, policy);
}
export function orderDiscoverCandidates(rows, policy, limit = 12) {
  const seen = new Set();
  const sorted = rows.filter(c => {
    const key = c.kind + c.id;
    if (seen.has(key) || !candidateAllowed(c, policy)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => preferredCountry(b, policy) - preferredCountry(a, policy));
  if (policy.language !== "prefer") return sorted.slice(0, limit);
  const english = sorted.filter(c => candidateLanguage(c) === "en");
  const other = sorted.filter(c => candidateLanguage(c) !== "en");
  const internationalLimit = Math.max(1, Math.floor(limit / 4));
  // Up to a quarter of the shelf is international. Fill unused slots with
  // English titles, not unwanted content. All languages restores full results.
  const international = other.slice(0, internationalLimit);
  return [...english.slice(0, Math.max(0, limit - international.length)), ...international].slice(0, limit);
}
