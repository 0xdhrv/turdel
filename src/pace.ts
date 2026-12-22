// The beat that frames are drawn to. Input does not draw by itself: it only
// makes sure that the next beat comes soon, so frames keep an even distance.
export function createPace(draw: () => void, rest: () => number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = 0;
  let due = 0;
  const at = (time: number) => {
    clearTimeout(timer);
    due = time;
    timer = setTimeout(beat, Math.max(0, time - performance.now()));
  };
  function beat(): void {
    const now = performance.now();
    // Counted from when this beat was due, so that a late one does not delay all that follow.
    last = now - due < 8 ? due : now;
    draw();
    at(Math.max(last + rest(), performance.now() + 1));
  }
  at(performance.now());
  return {
    /** Something changed: draws as soon as the pace allows. */
    wake(quickest: number): void {
      const time = Math.max(performance.now(), last + quickest);
      if (time < due) at(time);
    },
    stop: () => clearTimeout(timer),
  };
}
