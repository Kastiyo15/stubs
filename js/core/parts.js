// The large parts of the app that the first screen doesn't need. The build
// makes each one its own script, and index.html names their current versions.
// They are plain scripts because browsers block module imports in a page opened from disk.
const page = typeof document === "undefined" ? null : document.currentScript, loading = {};
function script(name, holder) {
  return (loading[name] ||= new Promise((done, failed) => {
    const node = document.createElement("script"), fail = () => {
      node.remove();
      delete loading[name]; // The next try asks again.
      failed(new TypeError("Couldn’t load " + name));
    };
    node.src = page?.dataset[name] || "generated/" + name + ".js";
    node.onload = () => (globalThis[holder] ? done(globalThis[holder]) : fail());
    node.onerror = fail;
    document.head.append(node);
  }));
}
// BUILT is set by tools/build.mjs. Tests use the files themselves.
export const accountPart = () => (typeof BUILT === "undefined" ? import("../vendor/supabase.js") : script("account", "stubsAccount"));
export const mapPart = () => (typeof BUILT === "undefined" ? import("../data/world-map.js") : script("map", "stubsMap"));
export const picturesPart = () => (typeof BUILT === "undefined" ? import("../components/picture-part.js") : script("badges", "stubsBadges"));
export const letterboxdPart = () => (typeof BUILT === "undefined" ? import("../features/letterboxd-part.js") : script("letterboxd", "stubsLetterboxd"));
