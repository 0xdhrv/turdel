// How things glide. A terminal can only move text by whole rows, so smooth means
// many small steps at an even pace: input sets where to go, frames go there.

/** Shared by everything that moves: when the current frame is, and whether another has to follow. */
export const motion = { clock: 0, moving: false };

/** The time in which a glide covers about two thirds of what is left, in milliseconds. */
const EASE = 55;

export type Scroll = ReturnType<typeof createScroll>;

export function createScroll() {
  let goal = 0;
  let place = 0;
  let most = 0;
  let last = -1;
  const clamp = (row: number) => Math.max(0, Math.min(most, row));

  return {
    /** Sets the furthest row there is. */
    fit(limit: number): void {
      most = Math.max(0, limit);
      goal = clamp(goal);
      place = clamp(place);
    },
    by(rows: number, glide = true): void {
      goal = clamp(goal + rows);
      if (!glide) place = goal;
    },
    to(row: number, glide = true): void {
      goal = clamp(row);
      if (!glide) place = goal;
    },
    /** Moves along with content that grew or shrank above, without anything appearing to move. */
    carry(rows: number): void {
      most = Math.max(most, goal + rows, place + rows);
      goal = clamp(goal + rows);
      place = clamp(place + rows);
    },
    /** Stays where it is right now. */
    halt(): void {
      goal = place = Math.round(place);
    },
    /** Goes on toward the goal, once per frame. `page` keeps long ways short: the far part is skipped. */
    step(page: number): number {
      const { clock } = motion;
      const passed = last < 0 ? 16 : Math.min(50, Math.max(0, clock - last));
      const left = goal - place;
      if (Math.abs(left) < 0.5) {
        place = goal;
        last = -1;
      } else {
        if (Math.abs(left) > page * 1.5) place = goal - Math.sign(left) * page * 1.5;
        place += (goal - place) * (1 - Math.exp(-passed / EASE));
        last = clock;
        motion.moving = true;
      }
      return Math.round(place);
    },
    get row() {
      return Math.round(place);
    },
    get goal() {
      return goal;
    },
  };
}

/**
 * How many rows a turn of the wheel is worth. A wheel with notches reports a
 * few, far apart, and each should count; a trackpad reports a stream of them,
 * which is already as long as the finger's way.
 */
export function createWheel() {
  let last = -Infinity;
  return (now: number, speed: number): number => {
    const gap = now - last;
    last = now;
    return Math.max(1, Math.round((gap < 24 ? 1 : gap < 60 ? 2 : 3) * speed));
  };
}
