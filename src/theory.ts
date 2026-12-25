// What a songwriter knows before there is a song: chances, chords, and how a
// bass or a tune finds its way through them. Everything here ends up as notes
// in mini-notation, one string per bar.

// --- chance ----------------------------------------------------------------

export type Chance = ReturnType<typeof createChance>;

/** Dice with a memory: the same seed always throws the same. */
export function createChance(seed: number) {
  let state = seed >>> 0;
  /** 0 to 1, without the 1. */
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const whole = (from: number, to: number): number => from + Math.floor(next() * (to - from + 1));
  const pick = <T>(choices: readonly T[]): T => choices[Math.floor(next() * choices.length)];
  return {
    next,
    /** A whole number, both ends included. */
    whole,
    pick,
    /** Several different ones, in random order. */
    some<T>(choices: readonly T[], count: number): T[] {
      const left = [...choices];
      return Array.from({ length: Math.min(count, left.length) }, () => left.splice(Math.floor(next() * left.length), 1)[0]);
    },
    maybe: (share: number): boolean => next() < share,
  };
}

// --- chords ----------------------------------------------------------------

/** A bar of four has sixteen steps, whatever is played on them. Other time signatures have as many as their grids are long. */
export const STEPS = 16;

export interface Chord {
  /** As Strudel's `chord()` takes it. */
  name: string;
  /** Pitch class, 0 for C. */
  root: number;
  /** What the chord is made of, in semitones above the root. */
  tones: number[];
  /** What a tune may pass through while it sounds: no note that rubs against it. */
  scale: number[];
  at: number;
}
export type Bar = Chord[];

const QUALITIES: Record<string, [tones: number[], scale: number[]]> = {
  "": [[0, 4, 7], [0, 2, 4, 7, 9]],
  add9: [[0, 2, 4, 7], [0, 2, 4, 7, 9]],
  69: [[0, 4, 7, 9], [0, 2, 4, 7, 9]],
  "^7": [[0, 4, 7, 11], [0, 2, 4, 7, 9, 11]],
  "^9": [[0, 2, 4, 7, 11], [0, 2, 4, 7, 9, 11]],
  m: [[0, 3, 7], [0, 2, 3, 5, 7, 10]],
  m6: [[0, 3, 7, 9], [0, 2, 3, 5, 7, 9]],
  m7: [[0, 3, 7, 10], [0, 2, 3, 5, 7, 10]],
  m9: [[0, 2, 3, 7, 10], [0, 2, 3, 5, 7, 10]],
  m11: [[0, 3, 5, 7, 10], [0, 2, 3, 5, 7, 10]],
  7: [[0, 4, 7, 10], [0, 2, 4, 7, 9, 10]],
  9: [[0, 2, 4, 7, 10], [0, 2, 4, 7, 9, 10]],
  13: [[0, 4, 7, 9, 10], [0, 2, 4, 7, 9, 10]],
  "9sus": [[0, 2, 5, 7, 10], [0, 2, 5, 7, 9, 10]],
  "7b9": [[0, 1, 4, 7, 10], [0, 1, 4, 7, 10]],
  "7b13": [[0, 4, 8, 10], [0, 4, 8, 10]],
  h7: [[0, 3, 6, 10], [0, 3, 5, 6, 8, 10]],
  o7: [[0, 3, 6, 9], [0, 3, 6, 9]],
};

const FLATS = ["c", "db", "d", "eb", "e", "f", "gb", "g", "ab", "a", "bb", "b"];
const SHARPS = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];
const DEGREES: Record<string, number> = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 };

export interface Key {
  tonic: number;
  minor: boolean;
}

/** Whether a key is written with sharps. C major and A minor are not: what they borrow is mostly flat. */
function sharp({ tonic, minor }: Key): boolean {
  return [7, 2, 9, 4, 11, 6].includes((tonic + (minor ? 3 : 0)) % 12);
}
export const keyName = (key: Key): string => {
  const name = (sharp(key) ? SHARPS : FLATS)[key.tonic];
  return `${name[0].toUpperCase()}${name.slice(1)} ${key.minor ? "minor" : "major"}`;
};
export const noteName = (pitch: number, key: Key): string => (sharp(key) ? SHARPS : FLATS)[pitch % 12] + (Math.floor(pitch / 12) - 1);

/** Reads changes such as `IIm9 V13 | I^9` in a key: bars between the lines, chords sharing a bar evenly. */
export function readChanges(text: string, key: Key): Bar[] {
  return text.split("|").map((bar) => {
    const chords = bar.trim().split(/\s+/);
    return chords.map((chord, index) => {
      const [, accidental, degree, quality] = chord.match(/^([b#]?)(VII|VI|V|IV|III|II|I)(.*)$/) ?? [];
      const known = QUALITIES[quality];
      if (!known) throw new Error(`No such chord: ${chord}`);
      const root = (key.tonic + DEGREES[degree] + (accidental === "b" ? 11 : accidental === "#" ? 1 : 0)) % 12;
      const name = (accidental === "b" || (accidental !== "#" && !sharp(key)) ? FLATS : SHARPS)[root];
      return { name: name[0].toUpperCase() + name.slice(1) + quality, root, tones: known[0], scale: known[1], at: (index * STEPS) / chords.length };
    });
  });
}

export const chordAt = (bar: Bar, step: number): Chord => bar.findLast((chord) => chord.at <= step)!;

// --- mini-notation -----------------------------------------------------------

export interface Step {
  at: number;
  length: number;
  word: string;
}

const divisor = (a: number, b: number): number => (b ? divisor(b, a % b) : a);

/** One bar of mini-notation, with rests where nothing sounds. */
export function writeBar(steps: Step[], size = STEPS): string {
  const words: [string, number][] = [];
  let at = 0;
  for (const step of steps) {
    if (step.at > at) words.push(["~", step.at - at]);
    words.push([step.word, step.length]);
    at = step.at + step.length;
  }
  if (at < size) words.push(["~", size - at]);
  if (words.length === 1) return words[0][0];
  const [[first, each]] = words;
  if (words.every(([word, length]) => word === first && length === each)) return `${first}*${words.length}`;
  const unit = words.reduce((all, [, length]) => divisor(all, length), size);
  return `[${words.map(([word, length]) => (length === unit ? word : `${word}@${length / unit}`)).join(" ")}]`;
}

/** Bars one after another. What comes twice in a row, or all over again, is written once. */
export function writeBars(bars: string[], indent = "  "): string {
  let round = bars;
  while (round.length % 2 === 0 && round.slice(0, round.length / 2).every((bar, index) => bar === round[index + round.length / 2])) round = round.slice(0, round.length / 2);
  const runs: { bar: string; times: number }[] = [];
  for (const bar of round) {
    const last = runs.at(-1);
    if (last?.bar === bar) last.times++;
    else runs.push({ bar, times: 1 });
  }
  if (runs.length === 1) return `"${runs[0].bar}"`;
  const words = runs.map(({ bar, times }) => (times > 1 ? `${bar}!${times}` : bar));
  const line = `"<${words.join(" ")}>"`;
  if (line.length <= 72) return line;
  const lines: string[] = [];
  for (const word of words) {
    if (lines.length && lines.at(-1)!.length + word.length < 72) lines[lines.length - 1] += ` ${word}`;
    else lines.push(word);
  }
  return `\`<\n${lines.map((each) => `${indent}  ${each}`).join("\n")}\n${indent}>\``;
}

/** Where an `x` is, something begins. It lasts until the next one, or `most` steps. */
export function readGrid(grid: string, most = grid.length): { at: number; length: number }[] {
  const starts = [...grid].flatMap((mark, at) => (mark === "x" ? [at] : []));
  return starts.map((at, index) => ({ at, length: Math.min(most, (starts[index + 1] ?? grid.length) - at) }));
}
export const writeGrid = (grid: string, word: string, most?: number): string => writeBar(readGrid(grid, most).map((step) => ({ ...step, word })), grid.length);

export function writeChords(bars: Bar[]): string {
  return writeBars(bars.map((bar) => (bar.length === 1 ? bar[0].name : `[${bar.map((chord) => chord.name).join(" ")}]`)));
}

// --- bass --------------------------------------------------------------------

const lowest = (pitchClass: number, from: number): number => from + ((((pitchClass - from) % 12) + 12) % 12);

/**
 * A bass figure, moved along with the chords. `r` is the root, `3`, `5` and `7`
 * are what the chord has there, `o` is the octave, and `a` leads to the root
 * that comes next.
 */
export function bassFigure(bars: Bar[], figures: string[], key: Key, chance: Chance, low = 28): string[] {
  return bars.map((bar, index) => {
    // A figure that ignores the second chord of a bar would play the wrong root under it.
    const own = figures[index % figures.length];
    const parsed = readFigure(own);
    const figure = bar.length > 1 && !parsed.some(({ at, word }) => at === bar[1].at && word !== "~") ? readFigure("r@6 5@2 r@6 a@2") : parsed;
    const after = bars[(index + 1) % bars.length][0];
    return writeBar(
      figure
        .filter(({ word }) => word !== "~")
        .map((step) => {
          const chord = chordAt(bar, step.at);
          const root = lowest(chord.root, low);
          const tone = (index: number, otherwise: number) => root + (chord.tones.find((each) => each >= index && each < index + 2) ?? otherwise);
          const coming = lowest(after.root, low);
          const pitch: Record<string, number> = {
            r: root,
            3: tone(3, 7),
            5: root + (chord.tones.find((each) => each >= 6 && each <= 8) ?? 7),
            7: root + (chord.tones.find((each) => each >= 10) ?? 12),
            o: root + 12,
            a: coming === root ? root + 7 : coming + (coming > low && chance.maybe(0.6) ? -1 : 1),
          };
          const word = chord.at > 0 && chord.at === step.at ? "r" : step.word;
          return { ...step, word: noteName(pitch[word], key) };
        }),
      figure.reduce((all, { length }) => all + length, 0),
    );
  });
}

function readFigure(figure: string): Step[] {
  let at = 0;
  return figure.split(" ").map((each) => {
    const [word, length = "1"] = each.split("@");
    const step = { at, length: Number(length), word };
    at += step.length;
    return step;
  });
}

/** A note on every beat, four to the bar as a rule: the root where a chord begins, and from there on foot to the next one. */
export function walkingBass(bars: Bar[], key: Key, chance: Chance, low = 28, high = 48, beats = 4): string[] {
  const near = (pitchClass: number, to: number): number => {
    const choices: number[] = [];
    for (let pitch = lowest(pitchClass, low); pitch <= high; pitch += 12) choices.push(pitch);
    return choices.reduce((best, pitch) => (Math.abs(pitch - to) < Math.abs(best - to) ? pitch : best));
  };
  let last = near(bars[0][0].root, 36);
  const first = last;
  return bars.map((bar, index) => {
    const steps: Step[] = [];
    for (let beat = 0; beat < beats; beat++) {
      const at = beat * 4;
      const chord = chordAt(bar, at);
      const following = beat < beats - 1 ? chordAt(bar, at + 4) : bars[(index + 1) % bars.length][0];
      const changes = beat === beats - 1 || following !== chord;
      let pitch: number;
      if (chord.at === at) {
        pitch = near(chord.root, last);
        // The same chord again: come in on another of its notes.
        if (pitch === last) pitch = near((chord.root + chord.tones.find((tone) => tone >= 3)!) % 12, last);
      } else if (changes) {
        const goal = index === bars.length - 1 && beat === beats - 1 ? first : near(following.root, last);
        const sides = [goal - 1, goal + 1, goal + 2].filter((side) => side !== last && side >= low && side <= high);
        pitch = !sides.length ? goal : sides.reduce((best, side) => (Math.abs(side - last) < Math.abs(best - last) && chance.maybe(0.7) ? side : best));
      } else {
        const ladder = pitches(chord, "tones", low, high).filter((each) => each !== last && Math.abs(each - last) <= 7);
        pitch = ladder.length ? chance.pick(ladder) : near(chord.root, last);
      }
      last = pitch;
      steps.push({ at, length: 4, word: noteName(pitch, key) });
    }
    return writeBar(steps, beats * 4);
  });
}

// --- tunes -------------------------------------------------------------------

function pitches(chord: Chord, what: "tones" | "scale", low: number, high: number): number[] {
  const found: number[] = [];
  for (let pitch = low; pitch <= high; pitch++) if (chord[what].includes((pitch - chord.root + 120) % 12)) found.push(pitch);
  return found;
}
const nearest = (choices: number[], to: number): number => choices.reduce((best, pitch) => (Math.abs(pitch - to) < Math.abs(best - to) ? pitch : best));

export interface TuneOptions {
  low: number;
  high: number;
  /** Rhythms a bar can have, as grids. */
  rhythms: readonly string[];
  /** Which bars are alike: the same letter is the same idea, a dot is a rest. */
  plans: readonly string[];
  /** The longest a note is held, in steps. */
  most?: number;
  /** How often a short note is swapped for one that slides into the next from a semitone away. */
  slides?: number;
}

/** How far each pair of bars sits from the middle: a phrase climbs, and comes home. */
const ARCH = [0, 2, 5, 0];

/**
 * Writes a tune over some changes. It is made of a few ideas, each a rhythm
 * and a shape. An idea that returns keeps both and fits itself to the chord
 * that sounds then, which is what makes it a tune rather than a row of notes.
 */
export function writeTune(bars: Bar[], key: Key, chance: Chance, { low, high, rhythms, plans, most = 8, slides = 0 }: TuneOptions): string[] {
  const size = rhythms[0].length;
  const plan = chance.pick(plans);
  const letters = [...new Set(plan.replaceAll(".", ""))];
  const chosen = chance.some(rhythms, letters.length);
  const ideas = new Map(
    letters.map((letter, index) => {
      const grid = chosen[index % chosen.length];
      let height = 0;
      const shape = readGrid(grid).map(() => {
        // The further it has wandered, the more it is drawn back.
        const step = chance.pick(height > 2 ? [-1, -1, -2] : height < -2 ? [1, 1, 2] : [-2, -1, -1, 1, 1, 2]);
        height += step;
        return step;
      });
      return [letter, { grid, shape }];
    }),
  );
  const middle = (low + high) / 2;
  let last = middle;
  const tune = bars.map((bar, index) => {
    const idea = ideas.get(plan[index % plan.length]);
    if (!idea) return [];
    const ending = index === bars.length - 1 || (index + 1) % 8 === 0 || plan[(index + 1) % plan.length] === ".";
    if (index % 2 === 0) last = middle - 2 + ARCH[Math.floor(index / 2) % ARCH.length];
    const steps = readGrid(idea.grid, most);
    return steps.map(({ at, length }, place) => {
      const chord = chordAt(bar, at);
      const ladder = pitches(chord, "scale", low, high);
      const from = ladder.indexOf(nearest(ladder, last));
      let to = from + (index % 2 === 0 && place === 0 ? 0 : idea.shape[place]);
      // At either end of the range it turns around.
      if (to < 0 || to >= ladder.length) to = from - idea.shape[place];
      let pitch = ladder[Math.max(0, Math.min(ladder.length - 1, to))];
      const closes = ending && place === steps.length - 1;
      if (closes || at % 8 === 0 || (at % 4 === 0 && length >= 4)) pitch = nearest(pitches(chord, "tones", low, high), pitch);
      last = pitch;
      return { at, length, pitch };
    });
  });
  const line = tune.flatMap((steps, index) => steps.map((step) => ({ step, begin: index * size + step.at })));
  for (const [index, { step, begin }] of line.entries()) {
    const following = line[index + 1];
    if (!following || step.length > 2 || begin % 4 === 0 || following.begin !== begin + step.length || !chance.maybe(slides)) continue;
    step.pitch = following.step.pitch + (step.pitch < following.step.pitch || following.step.pitch >= high ? -1 : 1);
  }
  return tune.map((steps) => writeBar(steps.map(({ at, length, pitch }) => ({ at, length, word: noteName(pitch, key) })), size));
}
