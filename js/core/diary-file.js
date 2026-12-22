function diaryJSON(data) {
  return JSON.stringify({
    app: "stubs",
    version: 3,
    updated: new Date().toISOString(),
    entries: data.entries,
    lists: data.lists || [],
    tomb: data.tomb,
  });
}

function readDiary(txt) {
  try {
    const p = JSON.parse(txt),
      valid = (a) =>
        Array.isArray(a) &&
        a.every((e) => e && typeof e === "object" && e.id) &&
        new Set(a.map((e) => e.id)).size === a.length;
    if (
      !valid(p.entries) ||
      !valid(p.lists ?? []) ||
      (p.tomb != null && (typeof p.tomb !== "object" || Array.isArray(p.tomb))) ||
      p.entries.some((e) => typeof e.title !== "string") ||
      Object.values(p.tomb || {}).some((t) => !Number.isFinite(t))
    )
      throw Error();
    return { entries: p.entries, lists: p.lists || [], tomb: p.tomb || {} };
  } catch {
    throw new Error("GitHub returned an invalid diary. Sync stopped before merging.");
  }
}

export { diaryJSON, readDiary };
