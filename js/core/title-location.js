// Country and original language are independent. Search/discover movie rows
// often have no country until the details endpoint is loaded; never infer it.
const names = {};
function displayName(code, type) {
  try {
    names[type] ||= new Intl.DisplayNames(["en-GB"], { type, fallback: "code" });
    return names[type].of(code) || code;
  } catch { return code; }
}
export function languageCode(value) {
  const code = String(value || "").trim().toLowerCase();
  return /^[a-z]{2,3}$/.test(code) && code !== "xx" && code !== "und" ? code : "";
}
export function languageName(value) {
  const code = languageCode(value);
  return code ? displayName(code, "language") : "";
}
function countryName(value) {
  const name = typeof value === "string" ? value.trim() : "";
  return /^[A-Z]{2}$/.test(name) ? displayName(name, "region") : name;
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
  const languages = uniqueNames((Array.isArray(item.languages) ? item.languages : []).map(v => String(v || "").trim()));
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
