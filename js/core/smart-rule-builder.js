// Keep the saved flat rule schema and AND semantics used by existing Smart Lists.
const distinct = (values) => [...new Set(values.filter(Boolean).map(String))].sort((a, b) => a.localeCompare(b));
const pairs = (values, label = String) => values.map((v) => [String(v), label(v)]);

function ruleFields(data, saved = {}) {
  const fields = {
    source: { label: "Collection", choices: [["diary", "Diary"], ["watch", "Watchlist"]] },
    kind: { label: "Type", choices: [["film", "Film"], ["tv", "TV"]] },
    genre: { label: "Genre", choices: pairs(distinct(data.flatMap((e) => e.genres))) },
    tag: { label: "Tag", choices: pairs(distinct(data.flatMap((e) => e.tags))) },
    rating: { label: "Rating", choices: pairs([3, 3.5, 4, 4.5, 5], (v) => v + " ★ or higher") },
    length: { label: "Runtime", choices: pairs([90, 120, 150, 180], (v) => v + " min or less") },
    year: { label: "Release year", choices: pairs(distinct(data.map((e) => e.year)).sort((a, b) => +b - +a)) },
    fav: { label: "Favourites", choices: [["yes", "Favourites only"]] },
  };
  // Retain imported or older filter values, even if not currently in the library.
  for (const [key, field] of Object.entries(fields)) {
    if (saved[key] && !field.choices.some(([v]) => v === String(saved[key]))) {
      field.choices.push([String(saved[key]), String(saved[key])]);
    }
  }
  return fields;
}

function activeRules(fields, saved) {
  return Object.keys(fields).filter((key) => saved[key]).map((field) => ({ field, value: String(saved[field]) }));
}

function availableFields(fields, rows, row) {
  return Object.keys(fields).filter((key) =>
    fields[key].choices.length && !rows.some((other) => other !== row && other.field === key));
}

function completeRule(fields, row) {
  return !!row.field && !!fields[row.field]?.choices.some(([v]) => v === row.value);
}

function buildRule(fields, rows, saved = {}) {
  // Retain unknown keys for compatibility, clearing only the known removed rules.
  const rule = { ...saved };
  for (const key of Object.keys(fields)) rule[key] = "";
  for (const row of rows) if (completeRule(fields, row)) rule[row.field] = row.value;
  return rule;
}

export { ruleFields, activeRules, availableFields, completeRule, buildRule };
