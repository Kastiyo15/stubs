import { appState } from "./state.js";

// The country used for release dates, certificates and streaming services.
export function regionCode() {
  return /^[A-Za-z]{2}$/.test(appState.config.region || "")
    ? appState.config.region.toUpperCase()
    : "GB";
}
