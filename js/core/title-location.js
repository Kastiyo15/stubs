// Country and original language are independent. Search/discover movie rows
// often have no country until the details endpoint is loaded; never infer it.
// Browser name lookups are slow and every page asks for the same few codes for
// every title, so answers are kept. Codes have at most three letters.
const names = {}, known = new Map(), codes = new Map();
function displayName(code, type) {
  const key = type + ":" + code;
  if (known.has(key)) return known.get(key);
  let name = code;
  try {
    names[type] ||= new Intl.DisplayNames(["en-GB"], { type, fallback: "code" });
    name = names[type].of(code) || code;
  } catch {}
  known.set(key, name);
  return name;
}
export function languageCode(value) {
  const code = String(value || "").trim().toLowerCase();
  if (!/^[a-z]{2,3}$/.test(code) || ["xx", "und", "mul", "mis", "zxx"].includes(code)) return "";
  // Normalize ISO 639-2 aliases (e.g. eng → en) before language matching.
  if (codes.has(code)) return codes.get(code);
  let language = code;
  try { language = new Intl.Locale(code).language || ""; } catch {}
  codes.set(code, language);
  return language;
}
// TMDB has its own code for Cantonese, which browsers don't know.
const tmdbLanguages = { cn: "Cantonese" };
export function languageName(value) {
  const code = languageCode(value);
  return Object.hasOwn(tmdbLanguages, code) ? tmdbLanguages[code] : code ? displayName(code, "language") : "";
}
// Merge the common TMDB, ISO and manually-entered aliases without changing
// any saved tag. Unknown values remain unknown, never a guessed origin.
const countryAliases = {
  uk: "GB", "u.k.": "GB", "great britain": "GB", "united kingdom": "GB",
  usa: "US", "u.s.": "US", "u.s.a.": "US", "united states": "US", "united states of america": "US",
  "republic of korea": "KR", "korea, republic of": "KR", "south korea": "KR",
  "korea, democratic people's republic of": "KP", "north korea": "KP",
  "czech republic": "CZ", "czechia": "CZ", "turkey": "TR", "türkiye": "TR",
  "russian federation": "RU", "russia": "RU", "north macedonia": "MK",
  "hong kong sar china": "HK", "taiwan, province of china": "TW",
  "viet nam": "VN", "vietnam": "VN", "iran, islamic republic of": "IR",
  "iran": "IR", "syrian arab republic": "SY", "syria": "SY",
};
const unknown = /^(unknown|unspecified|n\/?a|not recorded|xx|zz|und)$/i;
export function countryName(value) {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || unknown.test(name)) return "";
  const alias = Object.hasOwn(countryAliases, name.toLowerCase()) ? countryAliases[name.toLowerCase()] : "";
  return alias ? displayName(alias, "region") : /^[a-z]{2}$/i.test(name) ? displayName(name.toUpperCase(), "region") : name;
}
export function recordedLanguageName(value) {
  const name = String(value || "").trim();
  if (!name || unknown.test(name)) return "";
  return /^[a-z]{2,3}$/i.test(name) ? languageName(name) || name : name;
}
function uniqueNames(values) {
  const seen = new Set();
  return values.filter(v => v && !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()));
}
export function locationFromResult(result) {
  const production = (Array.isArray(result.production_countries) ? result.production_countries : [])
    .map(c => countryName(c?.iso_3166_1 || c?.name));
  const origin = (Array.isArray(result.origin_country) ? result.origin_country : []).map(countryName);
  const originalLanguage = languageCode(result.original_language);
  return {
    countries: uniqueNames([...production, ...origin]),
    languages: originalLanguage ? [languageName(originalLanguage)] : [],
    originalLanguage,
  };
}
// Only known fields are propagated. Partial search results must never replace
// complete detail metadata or wipe previously stored, manually entered tags.
export function knownLocation(item) {
  const countries = uniqueNames((Array.isArray(item.countries) ? item.countries : []).map(countryName));
  const originalLanguage = languageCode(item.originalLanguage || item.lang);
  const languages = uniqueNames((Array.isArray(item.languages) ? item.languages : []).map(recordedLanguageName));
  if (!languages.length && originalLanguage) languages.push(languageName(originalLanguage));
  return {
    ...(countries.length ? { countries } : {}),
    ...(languages.length ? { languages } : {}),
    ...(originalLanguage ? { originalLanguage } : {}),
  };
}
export function fillLocation(target, source) {
  let changed = false;
  const location = knownLocation(source);
  for (const key of ["countries", "languages", "originalLanguage"]) {
    if (!target[key]?.length && location[key]?.length) {
      target[key] = location[key];
      changed = true;
    }
  }
  return changed;
}
// Compact lines retain full country names in the detail view / tooltip.
export function locationText(item, compact = false) {
  const { countries = [], languages = [], originalLanguage } = knownLocation(item);
  const lang = originalLanguage ? languageName(originalLanguage) : languages.join(", ");
  const country = compact && countries.length > 1 ? countries[0] + " +" + (countries.length - 1) : countries.join(", ");
  return [country, lang].filter(Boolean).join(" · ");
}

// Read-only metadata summaries used by title-level filters and statistics.
export function locationSummary(views, representative = {}) {
  const rows = [representative, ...views];
  const countries = uniqueNames(rows.flatMap(e => (e.countries || []).map(countryName)));
  const languages = uniqueNames(rows.flatMap(e => (e.languages || []).map(recordedLanguageName)));
  const originalLanguage = rows.map(e => languageCode(e.originalLanguage)).find(Boolean) || "";
  return { countries, languages, originalLanguage };
}
export function matchesCountry(e, value) {
  const countries = knownLocation(e).countries || [];
  if (value === "unknown") return !countries.length;
  const name = countryName(value).toLowerCase();
  return !!name && countries.some(c => c.toLowerCase() === name);
}
export function matchesRecordedLanguage(e, value) {
  const name = recordedLanguageName(value).toLowerCase();
  return !!name && (e.languages || []).map(recordedLanguageName).some(l => l.toLowerCase() === name);
}
export const originalLanguageLabel = value =>
  value === "unknown" ? "Unknown" : value === "non-en" ? "Non-English" : languageName(value);
export function matchesOriginalLanguage(e, value) {
  const code = languageCode(e.originalLanguage);
  if (value === "unknown") return !code;
  if (value === "non-en") return !!code && code !== "en";
  return !!code && code === languageCode(value);
}
