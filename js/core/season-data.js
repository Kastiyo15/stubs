function seasonIds(values) {
  return Array.isArray(values)
    ? [...new Set(values.map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 60))].sort(
        (a, b) => a - b,
      )
    : [];
}

function countedSeasons(total) {
  const n = Number(total);
  return Number.isInteger(n) && n > 0 ? Array.from({ length: Math.min(n, 60) }, (_, i) => i + 1) : [];
}

function seasonInfo(target, d) {
  const ids = seasonIds(d.seasons?.map((s) => s.season_number));
  const available = ids.length ? ids : countedSeasons(d.number_of_seasons);
  if (!available.length) return false;
  target.availableSeasons = available;
  target.ns = available.at(-1);
  return true;
}

export { countedSeasons, seasonIds, seasonInfo };
