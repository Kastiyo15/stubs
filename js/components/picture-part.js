// Everything in generated/badges.js: the badge pictures, the parts of levels
// that can wait until they are opened, the picture made by "Share image", Stats > Overview,
// someone's shared stats and the Privacy text.
export { pictures } from "../data/badge-pictures.js";
export * from "./level-pages.js";
export { paintShare } from "./share-picture.js";
// Pages drawn only from what they are given, which can wait until they are opened.
export * from "../stats/overview-parts.js";
export { statsPage } from "./friend-stats.js";
export { privacyHtml } from "./privacy-text.js";
export * as yearParts from "../stats/year-parts.js";
