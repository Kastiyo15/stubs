import { readPref, writePref } from "./preferences.js";
import { normalizeDiscoverPreferences } from "./discover-preferences.js";

const key = "discoverPreferences";
export const discoverPreferences = () => normalizeDiscoverPreferences(readPref(key, null));
export const saveDiscoverPreferences = value => writePref(key, normalizeDiscoverPreferences(value));
