// Error text that is safe to pass on.
// Some browsers quote the data they failed on, so everything from
// the first quote mark to the last is dropped.
export function cleanError(message, stack = "") {
  const place = /([\w-]+\.js):(\d+)/.exec(String(stack));
  const text = String(message || "Unknown error").replace(/["'`“][^]*["'`”]/, "…")
    .replace(/\S+@\S+|https?:\S+/g, "…").replace(/\s+/g, " ").trim().slice(0, 160);
  return text + (place ? " (" + place[1] + ":" + place[2] + ")" : "");
}
