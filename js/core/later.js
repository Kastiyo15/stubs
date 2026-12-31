// Work that can wait a moment, so a tap answers first. Only the newest job waits.
let timer = 0, job = null;
export function dropLater() {
  clearTimeout(timer);
  job = null;
}
export function doNow() {
  const run = job;
  dropLater();
  run?.();
}
export function doLater(run, wait) {
  dropLater();
  job = run;
  timer = setTimeout(doNow, wait);
}
