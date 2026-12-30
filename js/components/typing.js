// Search boxes redraw once typing pauses, not after every letter.
const PAUSE = 120;
export function whenTypingStops(box, run) {
  let timer;
  box.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => run(box.value), PAUSE);
  });
}
