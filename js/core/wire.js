import { canonical } from "./merge.js";

// PostgreSQL rejects NUL characters and half of an emoji, which text shortened
// mid-character can contain. One such review must not block a whole library.
export function wire(value) {
  if (typeof value === "string") return value.replaceAll("\u0000", "").toWellFormed();
  if (Array.isArray(value)) return value.map(wire);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [wire(k), wire(v)]));
  return value;
}
// Two copies are the same when they would be stored identically.
export const wireText = (record) => JSON.stringify(canonical(wire(record)));
// The same, ignoring when each copy was last saved.
export function contentText(record) {
  const { u, repairBase, ...content } = record;
  return wireText(content);
}
