// The radio: one song after another, for as long as it is left alone. What
// comes next, and when, is decided here. The songs are written by the
// composer, and how one becomes the other is the engine's crossfade.
import { onAir } from "./broadcast.ts";
import { type Need, type Song, type StyleName, compose, styleNames } from "./composer.ts";
import { STYLES } from "./styles.ts";

export interface Track {
  name: string;
  code: string;
  /** How long it is. Without it, it stays for about two minutes. */
  cycles?: number;
  /** How many cycles it shares with the one that follows. */
  fade?: number;
  /** What has to be loaded before it can begin. */
  needs?: Need[];
  /** When it is on the air, in milliseconds since 1970, if everyone hears it at the same time. */
  airs?: number;
}

// --- stations ----------------------------------------------------------------

/** All styles, one of them, the player's own patterns and the examples, or what everyone hears at the same time. */
export type Station = "all" | StyleName | "patterns" | "gmt";
export const stations: Station[] = ["all", ...styleNames, "patterns", "gmt"];
export const stationName = (station: Station): string => (station === "all" ? "Everything" : station === "patterns" ? "Your patterns" : station === "gmt" ? "GMT" : STYLES[station].title);
export const asStation = (name: string): Station | undefined => stations.find((station) => station === name);

/** What the radio plays: a song of the composer's, or a pattern somebody saved. */
export type Program = (Track & { path?: string; example?: boolean; style?: undefined }) | Song;

/** More than this and the tempo would audibly lurch from one song to the next. */
const LEAP = 1.6;
/** How many others are heard before a style comes back, at least. */
const REST = 2;
/** One of the styles that were not heard for the longest is next: chance picks among this many. */
const CHOICES = 3;

/** Picks what plays on a station. Each song goes with the one before it, in key and in tempo. */
export function createProgram(patterns: () => Program[], random: () => number = Math.random, now: () => number = Date.now) {
  const deal = createBag(patterns, random);
  const pick = <V>(choices: V[]): V => choices[Math.floor(random() * choices.length)];
  /** The styles, from the one heard last to the one not heard for the longest. */
  let heard = [...styleNames].sort(() => random() - 0.5);
  return (station: Station, after?: Program): Program | undefined => {
    if (station === "gmt") return onAir(now(), after);
    if (station === "patterns") return deal(after?.name);
    const before = after?.style ? after : undefined;
    let style = station as StyleName;
    if (station === "all") {
      const near = heard.slice(REST).filter((name) => {
        const [slowest, fastest] = STYLES[name].bpm;
        const bpm = (slowest + fastest) / 2;
        return !before || Math.max(bpm / before.bpm, before.bpm / bpm) < LEAP;
      });
      style = pick((near.length ? near : heard).slice(-CHOICES));
      heard = [style, ...heard.filter((name) => name !== style)];
    }
    return compose({ seed: Math.floor(random() * 2 ** 32), style, after: before });
  };
}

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

// --- playing -----------------------------------------------------------------

export interface RadioHooks<T extends Track> {
  /** What to play after this one. */
  next: (after: T | undefined) => T | undefined;
  /** Loads what a track needs. False when it cannot be had. */
  prepare?: (track: T) => Promise<boolean>;
  /** Plays a track, fading it in over this many cycles. False when it cannot be played. */
  play: (track: T, fadeCycles: number) => Promise<boolean>;
  /** Where the track is, in cycles since it began. */
  position: () => number;
  /** Cycles per second. */
  cps: () => number;
}

/** How many cycles two tracks play together, when they do not say. */
export const FADE = 4;
/** Seconds that a track without a length stays. */
const STAY = 120;
/** Cycles before its beginning in which a track can be put on. Further back only a clock that was set back can bring it. */
const LEAD = 8;
/** How often something else is tried when a track cannot be loaded or played. */
const TRIES = 12;

export type Radio = ReturnType<typeof createRadio>;

export function createRadio<T extends Track>({ next, prepare = async () => true, play, position, cps }: RadioHooks<T>) {
  let on = false;
  let changing = false;
  let playing: T | undefined;
  /** The cycle at which the one that plays starts to give way. */
  let until = Infinity;
  /** The next one, which is chosen and loaded while this one still plays. */
  let coming: Promise<T | undefined> | undefined;

  async function choose(): Promise<T | undefined> {
    for (let tries = 0; tries < TRIES; tries++) {
      const track = next(playing);
      if (!track) return undefined;
      if (await prepare(track)) return track;
    }
    return undefined;
  }

  /** Moves on to a track that plays. One that is broken is passed over, and what played goes on meanwhile. */
  async function change(): Promise<boolean> {
    changing = true;
    let played = false;
    try {
      for (let tries = 0; tries < TRIES && on; tries++) {
        const chosen = (coming ??= choose());
        const track = await chosen;
        // Another station may have been picked meanwhile.
        if (coming !== chosen) continue;
        coming = undefined;
        if (!track) break;
        if (!on || !(await play(track, playing?.fade ?? FADE))) continue;
        playing = track;
        // Whole phrases of four, so that a pattern that goes round is left where it began.
        const length = track.cycles ?? Math.max(2, Math.round((STAY * cps()) / 4)) * 4;
        // What is on the air is not faded: it is over before the next one is put on.
        until = track.airs === undefined ? length - (track.fade ?? FADE) : length + 1;
        played = true;
        // Another station was picked while this one was being put on.
        if (coming) continue;
        coming = choose();
        return true;
      }
      return played;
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
    get playing() {
      return playing;
    },
    /** Turns it on, with something that goes after this. False when nothing could be played. */
    async start(after?: T): Promise<boolean> {
      on = true;
      playing = after;
      coming = undefined;
      if (!(await change())) on = false;
      return on;
    },
    stop() {
      on = false;
      coming = undefined;
    },
    /** Goes on to the next one without waiting for the end. */
    async skip(): Promise<boolean> {
      return on && !changing && change();
    },
    /** Chooses anew what comes next, because something else is wanted now. */
    reconsider(): void {
      if (on) coming = choose();
    },
    /** To be called often: changes the track when it comes to its end. */
    async tick(): Promise<void> {
      // The fade begins with the next whole cycle, so ask for it during the one before.
      if (!on || changing || (position() <= until - 1 && position() > -LEAD)) return;
      // Without a next one this goes round once more; the network may be back by then.
      if (!(await change())) until = Math.ceil(position()) + 4 * FADE;
    },
  };
}
