// Read-only feedback model shared by recommendations and Discover.
// No page imports: safe to use during application module initialization.
import { scopedKey } from "./library-scope.js";
export const NOPE = scopedKey("nope");

function read(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}
export function feedback() {
  return read(scopedKey("discoveryFeedback")).filter((r) => r && r.key && (!r.until || r.until > Date.now()));
}
export function excluded() {
  return new Set(feedback().filter((r) => r.action !== "more").flatMap((r) => [r.key, ...(Array.isArray(r.parts) ? r.parts : [])]));
}
export function savedDismissals() {
  return new Set(read(NOPE));
}
export function nopeSet() {
  return new Set([...savedDismissals(), ...excluded()]);
}
