// The radio: one pattern after another, for as long as it is left alone.
// Which one comes next, and when, is decided here; how one becomes the other
// is the engine's crossfade.

export interface Track {
  name: string;
  code: string;
}

export interface RadioHooks<T extends Track> {
  /** Everything there is to play, asked anew for every change. */
  tracks: () => T[];
  /** Plays a track, fading it in over this many cycles. False when it cannot be played. */
  play: (track: T, fadeCycles: number) => Promise<boolean>;
  /** Where the music is, in cycles. */
  cycle: () => number;
  random?: () => number;
  /** Milliseconds, from any clock that only goes forward. */
  now?: () => number;
  /** How long a track stays before the next may come, in milliseconds. */
  stay?: number;
}

/** A change begins on every fourth cycle, where most patterns come round again. */
export const PHRASE = 4;
/** How many cycles two tracks play together. */
export const FADE = 4;
const STAY = 120_000;

/** Deals every track once before any comes again, and never the one that plays. */
export function createBag<T extends Track>(tracks: () => T[], random: () => number = Math.random) {
  const dealt = new Set<string>();
  return (playing?: string): T | undefined => {
    const others = tracks().filter((track) => track.name !== playing);
    let left = others.filter((track) => !dealt.has(track.name));
    if (!left.length) {
      dealt.clear();
      // The one that plays had its turn just now.
      if (playing !== undefined) dealt.add(playing);
      left = others;
    }
    const pick = left[Math.floor(random() * left.length)];
    if (pick) dealt.add(pick.name);
    return pick;
  };
}

export type Radio = ReturnType<typeof createRadio>;

export function createRadio<T extends Track>({ tracks, play, cycle, random, now = () => performance.now(), stay = STAY }: RadioHooks<T>) {
  const deal = createBag(tracks, random);
  let on = false;
  let changing = false;
  let playing: string | undefined;
  let due = 0;

  /** Moves on to a track that plays. One that is broken is passed over, and what played goes on meanwhile. */
  async function change(): Promise<boolean> {
    changing = true;
    try {
      for (let tries = tracks().length; tries > 0 && on; tries--) {
        const track = deal(playing);
        if (!track) break;
        if (!(await play(track, FADE))) continue;
        playing = track.name;
        due = now() + stay;
        return true;
      }
      return false;
    } finally {
      changing = false;
    }
  }

  return {
    get on() {
      return on;
    },
    /** Whether a track is being put on right now. */
    get changing() {
      return changing;
    },
    /** Turns it on with a new track, after the one of this name. False when nothing could be played. */
    async start(after?: string): Promise<boolean> {
      on = true;
      playing = after;
      if (!(await change())) on = false;
      return on;
    },
    stop() {
      on = false;
    },
    /** To be called often: changes the track once it has had its time and its phrase ends. */
    async tick(): Promise<void> {
      if (!on || changing || now() < due) return;
      // The fade begins with the next whole cycle, so ask for it during the last one of a phrase.
      const next = Math.ceil(cycle());
      if (next % PHRASE !== 0) return;
      if (!(await change())) on = false;
    },
  };
}
