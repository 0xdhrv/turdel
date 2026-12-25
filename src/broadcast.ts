// The station that everyone hears at the same time. Nothing is sent: the clock
// is all that listeners share. GMT is cut into slots of three minutes, the
// number of a slot is the seed of its song, and how much of the slot has passed
// is the place in the song. Two terminals with the right time therefore play
// the same bar at the same moment, without ever having heard of each other.
//
// That only holds while everyone's songs come out the same, so whatever is
// changed here changes the program for those who have the new version. And
// nobody may need a network, so the band has only synths: no samples at all.
import { RISE, ROLLS } from "./bands.ts";
import { type Changes, type Section, type Song, type Style, type StyleName, Writer, title } from "./composer.ts";
import { MASTERED } from "./master.ts";
import { STYLES } from "./styles.ts";
import { DRUMS, PLAYERS, type Player, type Struck } from "./synths.ts";
import { type Bar, type Chance, bassFigure, createChance, keyName, walkingBass, writeBar, writeBars, writeGrid, writeTune } from "./theory.ts";

/** Seconds from one song to the next. An hour has twenty, so one begins at every full hour. */
export const SLOT = 180;
/** Seconds of these in which the last notes ring out and the next song is put on. */
export const TAIL = 4;
const MUSIC = SLOT - TAIL;

// --- time signatures -----------------------------------------------------------

/** What can be played in a time signature. A step is a sixteenth, and every grid is one bar. */
interface Meter {
  name: string;
  steps: number;
  /** Where one would tap a foot. */
  beat: string;
  /** Between the taps. */
  off: string;
  /** A cymbal in jazz: the beats, with a skip before every other one. */
  ride: string;
  /** The beats a snare or a clap falls on. */
  back: string;
  /** One hit in the bar that all wait for, where the drums go at half the speed. */
  half: string;
  /** A kick that leaves out every other beat. */
  skip: string[];
  /** A kick that holds the bar up and no more. */
  plain: string[];
  /** One that stumbles, for R&B and lo-fi. */
  loose: string[];
  /** One that pushes, for funk. */
  busy: string[];
  /** The snare of reggaeton: three, three, two, for as long as the bar goes. */
  dembow: string;
  /** A kick that trips over itself at the end of the bar. */
  club: string;
  /** Threes, for as long as they fit. */
  three: string;
  /** What the sticks of salsa play. */
  clave: string;
  /** Long, short, short: a scraper, or a train. */
  scrape: string;
  /** Snare hits that are felt rather than heard. */
  ghost: string[];
  held: string[];
  stabs: string[];
  arp: string[];
  bass: string[];
  /** Sixteenths that hardly let up. */
  restless: string[];
  /** A bass with holes in it. */
  jumpy: string[];
  tune: string[];
}

/** They take turns, so the clock tells which one it is: 4/4 on the hour, 3/4 at three past, and so on round. */
export const METERS: Meter[] = [
  {
    name: "4/4",
    steps: 16,
    beat: "x...x...x...x...",
    off: "..x...x...x...x.",
    ride: "x...x.x.x...x.x.",
    back: "....x.......x...",
    half: "........x.......",
    skip: ["x.........x.....", "x..x......x....."],
    plain: ["x.......x.......", "x.......x.x....."],
    loose: ["x......x..x.....", "x..x......x.....", "x.....x..xx....."],
    busy: ["x.x....x..x.....", "x..x..x...x..x..", "x.x.......xx...."],
    dembow: "...x..x....x..x.",
    club: "x...x...x..x..x.",
    three: "x..x..x.x..x..x.",
    clave: "x..x..x...x.x...",
    scrape: "x.xxx.xxx.xxx.xx",
    ghost: [".......x.x.....x", ".x.....x........"],
    held: ["x...............", "x.........x....."],
    stabs: ["x.....x.........", "..x..x....x.....", "x..x......x.....", "......x.....x..."],
    arp: ["x.x.x.x.x.x.x.x.", "x..x..x...x..x.."],
    bass: ["r@6 r@2 5@4 a@4", "r@8 5@4 a@4", "r@6 5@2 r@6 a@2"],
    restless: ["r r o r ~ r 7 r r o ~ r 5 r o 7", "r ~ r o r r ~ 7 r ~ o r 3 r r o"],
    jumpy: ["r@2 ~ r ~ o r ~ r ~ 7 o ~ 5 7@2", "r@3 r ~@2 7 o ~@2 r@2 5 7 a@2", "r@7 r r@2 ~@2 5@2 a@2"],
    tune: ["x...x.x.x.......", "x.x...x...x.....", "..x.x.x...x.x...", "x.....x.x...x...", "x..x..x...x....."],
  },
  {
    name: "3/4",
    steps: 12,
    beat: "x...x...x...",
    off: "..x...x...x.",
    ride: "x...x.x.x...",
    back: "....x...x...",
    half: "........x...",
    skip: ["x.....x.....", "x.........x."],
    plain: ["x...........", "x.........x."],
    loose: ["x.....x.....", "x..x......x."],
    busy: ["x.x....x....", "x..x..x...x."],
    dembow: "...x..x....x",
    club: "x...x...x.x.",
    three: "x..x..x..x..",
    clave: "x..x..x...x.",
    scrape: "x.xxx.xxx.xx",
    ghost: ["......x...x.", "...x......x."],
    held: ["x...........", "x.......x..."],
    stabs: ["....x...x...", "x.....x.....", "..x...x....."],
    arp: ["x.x.x.x.x.x.", "x...x.x.x..."],
    bass: ["r@8 5@4", "r@4 5@4 a@4", "r@6 5@2 a@4"],
    restless: ["r r o r ~ r 7 r o ~ r 5", "r ~ r o r r ~ 7 r o r a"],
    jumpy: ["r@3 r ~@2 5@2 7@2 a@2", "r@5 ~ r@2 5@2 a@2"],
    tune: ["x...x.x.x...", "x.....x.x...", "x.x.x...x...", "x...x.......", "..x.x.x.x..."],
  },
  {
    name: "6/8",
    steps: 12,
    beat: "x.....x.....",
    off: "....x.....x.",
    ride: "x...x.x...x.",
    back: "......x.....",
    half: "......x.....",
    skip: ["x...x.......", "x.......x..."],
    plain: ["x...........", "x.........x."],
    loose: ["x...x.......", "x....x....x."],
    busy: ["x...x...x.x.", "x.x...x.x..."],
    dembow: "...x..x..x..",
    club: "x.....x..x..",
    three: "x..x..x..x..",
    clave: "x.x..x..x.x.",
    scrape: "x.xxx.x.xxx.",
    ghost: ["...x.....x..", "....x....x.x"],
    held: ["x...........", "x.....x....."],
    stabs: ["x...x.x.....", "....x.....x.", "x.....x...x."],
    arp: ["x.x.x.x.x.x."],
    bass: ["r@6 5@6", "r@4 r@2 5@4 a@2", "r@10 a@2"],
    restless: ["r ~ r o r r 7 ~ r r o 5", "r r ~ r o 7 r ~ r o r a"],
    jumpy: ["r@4 r@2 ~@2 5@2 a@2", "r@3 ~ o@2 r@4 a@2"],
    tune: ["x...x.x.....", "x.x.x.x...x.", "x.....x.x.x.", "x...x.x...x.", "x.....x....."],
  },
  {
    name: "5/4",
    steps: 20,
    beat: "x...x...x...x...x...",
    off: "..x...x...x...x...x.",
    ride: "x...x.x.x...x...x.x.",
    back: "........x.......x...",
    half: "............x.......",
    skip: ["x.........x...x.....", "x.....x.......x....."],
    plain: ["x...........x.......", "x.....x.....x......."],
    loose: ["x......x....x.....x.", "x..x........x......."],
    busy: ["x.x....x....x..x....", "x..x..x.....x.x....."],
    dembow: "...x..x....x..x....x",
    club: "x...x...x...x..x..x.",
    three: "x..x..x.x..x..x.x.x.",
    clave: "x..x..x...x.x...x...",
    scrape: "x.xxx.xxx.xxx.xxx.xx",
    ghost: ["......x.......x....x", "...x.......x......x."],
    held: ["x...................", "x...........x......."],
    stabs: ["x.....x.....x.......", "x.....x.....x...x...", "..x...x.......x....."],
    arp: ["x.x.x.x.x.x.x.x.x.x.", "x..x..x..x..x...x..."],
    bass: ["r@6 5@6 r@4 a@4", "r@12 5@4 a@4", "r@6 r@6 o@4 a@4"],
    restless: ["r r o r ~ r 7 r r o ~ r 5 r o 7 r ~ r o", "r ~ r o r r ~ 7 r ~ o r 3 r r o r 5 ~ a"],
    jumpy: ["r@3 r@3 5@2 7@2 o@2 r@2 ~@2 5@2 a@2", "r@2 ~ r@3 o@2 ~@4 r@4 7@2 a@2"],
    tune: ["x...x.x.x...x.......", "x.....x.....x...x...", "x.x.x...x...x.x.....", "..x.x.x.x...x.......", "x.......x.x.x...x..."],
  },
  {
    name: "7/8",
    steps: 14,
    beat: "x...x...x.....",
    off: "..x...x...x.x.",
    ride: "x...x.x.x...x.",
    back: "....x.......x.",
    half: "........x.....",
    skip: ["x.....x.......", "x.....x....x.."],
    plain: ["x.......x.....", "x.....x.x....."],
    loose: ["x......xx.....", "x..x....x....."],
    busy: ["x.x....xx.....", "x..x..x.x..x.."],
    dembow: "...x..x....x..",
    club: "x...x...x..x..",
    three: "x..x..x.x..x..",
    clave: "x..x..x...x.x.",
    scrape: "x.xxx.xxx.xxx.",
    ghost: [".......x..x...", "..x....x......"],
    held: ["x.............", "x.......x....."],
    stabs: ["x...x...x.....", "x.......x.....", "..x...x....x.."],
    arp: ["x.x.x.x.x.x.x."],
    bass: ["r@4 5@4 r@4 a@2", "r@8 5@6", "r@4 r@4 o@2 5@2 a@2"],
    restless: ["r r o r ~ r 7 r o ~ r 5 r o", "r ~ r o r r ~ 7 r o r ~ 5 a"],
    jumpy: ["r@2 ~ r ~ o ~ r@3 7@2 a@2", "r@3 r ~@2 o@2 r@2 ~ 5 a@2"],
    tune: ["x...x.x.x.....", "x.x.x...x.x...", "x.......x...x.", "..x.x...x.x.x.", "x...x...x....."],
  },
];

// --- genres --------------------------------------------------------------------

type Hit = [drum: Struck, grid: keyof Meter | "all" | "eighths", loud: number, more?: string];
interface Genre {
  /** Who plays the chords, in which of the grids, and for how much of each step. */
  chords: [who: Player[], grid: "held" | "stabs" | "off" | "arp" | "beat" | "back" | "three" | "clave" | "scrape", loud: number, clip: number, more?: string];
  /** Who takes the tune; another of them has the solo. */
  leads: Player[];
  /** How much reverb the band has, and how much of an echo the tune. */
  room: number;
  echo: number;
  bass: [who: Player[], how: "walk" | "bass" | "jumpy" | "octaves" | "held" | "off" | "restless" | "rolling", loud: number, more?: string];
  kit: Hit[];
  /** How late the short half of a beat is, and whether that beat is an eighth. */
  swing?: [late: number, of: "beat" | "eighth"];
  /** What lies behind the band. */
  back?: [who: Player, how: "pad" | "arp" | "bells", loud: number];
  /** Notes slid into from a semitone away. */
  slides?: number;
  dust?: boolean;
  /** How far the kick pushes the chords and what is behind them out of its way. */
  pump?: number;
  /** Noise that climbs through the break, up to the drop. */
  rise?: boolean;
  /** Evens the genres out, in decibels. */
  trim?: number;
}

/** What each genre sounds like without a single sample. Tempo and chords are those of the radio's own styles. */
const GENRES: Record<StyleName, Genre> = {
  jazz: {
    trim: 2,
    chords: [["tines", "nylon"], "stabs", -27, 0.8],
    leads: ["horn", "vibes", "reed", "flute"],
    room: 0.22,
    echo: 0,
    bass: [["upright"], "walk", -19],
    kit: [["ride", "ride", -30, ".velocity(rand.range(.6, 1)).pan(.6)"], ["hat", "back", -31], ["brush", "ghost", -30], ["thud", "plain", -25]],
    swing: [1 / 3, "beat"],
    slides: 0.35,
  },
  rnb: {
    chords: [["tines"], "held", -24, 0.98, ".lpf(3600)"],
    leads: ["reed", "flute", "tines", "horn"],
    room: 0.35,
    echo: 0.2,
    bass: [["sub", "finger"], "jumpy", -17],
    kit: [["boom", "loose", -17], ["clap", "back", -21, ".late(.006)"], ["hat", "all", -31, ".velocity(rand.range(.35, 1)).pan(.56)"], ["rim", "ghost", -31, ".pan(.36)"]],
    swing: [0.18, "eighth"],
    back: ["strings", "pad", -36],
    slides: 0.3,
  },
  funk: {
    trim: -1.5,
    chords: [["clav"], "stabs", -24, 0.45, ".hpf(300)"],
    leads: ["horn", "reed", "clav"],
    room: 0.15,
    echo: 0,
    bass: [["slap"], "jumpy", -17],
    kit: [["kick", "busy", -17], ["snare", "back", -19], ["snare", "ghost", -32], ["hat", "all", -29, ".velocity(rand.range(.4, 1)).pan(.56)"]],
    swing: [0.08, "eighth"],
    back: ["organ", "pad", -36],
    slides: 0.2,
  },
  bossa: {
    trim: 3,
    chords: [["nylon"], "stabs", -24, 0.9],
    leads: ["flute", "vibes", "reed"],
    room: 0.28,
    echo: 0.1,
    bass: [["upright"], "bass", -19],
    kit: [["rim", "loose", -27, ".pan(.4)"], ["shaker", "eighths", -30, ".velocity(rand.range(.5, 1)).pan(.66)"], ["thud", "plain", -25]],
    slides: 0.12,
  },
  lofi: {
    trim: 2.5,
    chords: [["tines", "nylon"], "held", -24, 0.95, ".vib(.5).vibmod(.08).lpf(2400)"],
    leads: ["vibes", "nylon", "flute", "bell"],
    room: 0.32,
    echo: 0.22,
    bass: [["upright", "sub"], "bass", -18.5],
    kit: [["kick", "loose", -18, ".lpf(2500)"], ["snare", "back", -22.5, ".lpf(3200)"], ["hat", "eighths", -32, ".velocity(rand.range(.4, 1)).pan(.56)"]],
    swing: [0.22, "eighth"],
    slides: 0.12,
    dust: true,
  },
  house: {
    trim: -2,
    chords: [["organ", "tines"], "stabs", -25, 0.5],
    leads: ["vibes", "pluck", "flute"],
    room: 0.35,
    echo: 0.32,
    bass: [["finger", "acid"], "jumpy", -16],
    pump: 0.55,
    kit: [["kick", "beat", -15.5], ["clap", "back", -21.5], ["open", "off", -27], ["hat", "all", -32, ".velocity(rand.range(.4, 1))"]],
    swing: [0.1, "eighth"],
    back: ["strings", "pad", -35],
  },
  disco: {
    trim: -2,
    chords: [["clav", "tines"], "stabs", -25, 0.5],
    leads: ["strings", "horn", "flute"],
    room: 0.28,
    echo: 0.12,
    bass: [["finger", "slap"], "octaves", -17.5],
    pump: 0.3,
    kit: [["kick", "beat", -16.5], ["snare", "back", -20.5], ["open", "off", -27], ["conga", "loose", -28, ".pan(.32)"]],
    back: ["strings", "pad", -34],
  },
  dub: {
    trim: 1,
    chords: [["organ", "clav"], "off", -25, 0.4, ".hpf(300).lpf(3000)"],
    leads: ["reed", "horn", "tines"],
    room: 0.4,
    echo: 0.45,
    bass: [["sub"], "bass", -15.5],
    kit: [["boom", "back", -17.5], ["rim", "back", -23], ["hat", "eighths", -30, ".velocity(rand.range(.4, 1))"]],
    swing: [0.12, "eighth"],
  },
  synthwave: {
    trim: -1,
    chords: [["strings"], "held", -31, 1, ".jux(x => x.add(note(.08)))"],
    leads: ["lead", "chip"],
    room: 0.38,
    echo: 0.38,
    bass: [["acid"], "octaves", -17],
    pump: 0.45,
    kit: [["kick", "plain", -16.5], ["snare", "back", -18.5], ["hat", "eighths", -29]],
    back: ["pluck", "arp", -28],
  },
  soul: {
    chords: [["tines", "organ"], "beat", -26, 0.7],
    leads: ["horn", "reed", "flute"],
    room: 0.28,
    echo: 0,
    bass: [["finger"], "jumpy", -17.5],
    kit: [["kick", "loose", -18], ["snare", "back", -20.5], ["hat", "eighths", -30, ".velocity(rand.range(.5, 1))"], ["shaker", "back", -29, ".pan(.68)"]],
    swing: [0.08, "eighth"],
    back: ["strings", "pad", -36],
    slides: 0.25,
  },
  blues: {
    trim: 3,
    chords: [["organ", "tines"], "stabs", -26, 0.7],
    leads: ["twang", "reed", "horn"],
    room: 0.25,
    echo: 0,
    bass: [["upright", "finger"], "walk", -18],
    kit: [["kick", "plain", -20], ["snare", "back", -23], ["ride", "ride", -30, ".velocity(rand.range(.6, 1)).pan(.6)"]],
    swing: [1 / 3, "beat"],
    slides: 0.35,
  },
  hiphop: {
    chords: [["tines", "nylon"], "held", -24, 0.85, ".lpf(2800)"],
    leads: ["vibes", "flute", "horn"],
    room: 0.24,
    echo: 0.15,
    bass: [["sub", "upright"], "jumpy", -17],
    pump: 0.3,
    kit: [["kick", "busy", -16.5], ["crack", "back", -18.5], ["hat", "eighths", -28, ".velocity(rand.range(.5, 1)).pan(.56)"]],
    swing: [0.24, "eighth"],
    slides: 0.15,
  },
  afrobeat: {
    chords: [["organ", "clav"], "stabs", -26, 0.4],
    leads: ["horn", "reed"],
    room: 0.2,
    echo: 0,
    bass: [["finger"], "jumpy", -17],
    kit: [["kick", "loose", -18], ["snare", "ghost", -25], ["cowbell", "ride", -28, ".pan(.34)"], ["shaker", "all", -31, ".velocity(rand.range(.4, 1)).pan(.68)"], ["conga", "busy", -26, ".pan(.6)"]],
    back: ["pluck", "arp", -30],
    slides: 0.12,
  },
  reggae: {
    trim: 0.7,
    chords: [["organ", "nylon"], "back", -24, 0.35, ".hpf(300)"],
    leads: ["horn", "reed", "flute"],
    room: 0.28,
    echo: 0.2,
    bass: [["sub", "finger"], "bass", -16],
    kit: [["kick", "plain", -17.5], ["rim", "plain", -22], ["hat", "eighths", -28, ".velocity(rand.range(.4, 1))"]],
    swing: [0.14, "eighth"],
  },
  techno: {
    trim: -3,
    chords: [["stab"], "stabs", -25, 0.4, ".jux(x => x.add(note(.08)))"],
    leads: ["pluck", "chip", "stab"],
    room: 0.3,
    echo: 0.35,
    bass: [["acid", "reese"], "octaves", -18],
    pump: 0.6,
    kit: [["kick", "beat", -14.5], ["clap", "back", -23], ["open", "off", -26], ["hat", "all", -31, ".velocity(rand.range(.4, 1))"]],
    back: ["air", "pad", -36],
  },
  trance: {
    trim: -3.5,
    chords: [["saws"], "stabs", -27, 0.55, ".jux(x => x.add(note(.12)))"],
    leads: ["saws", "lead"],
    room: 0.42,
    echo: 0.38,
    bass: [["acid"], "octaves", -18],
    pump: 0.65,
    kit: [["kick", "beat", -14.5], ["clap", "back", -21.5], ["open", "off", -25], ["hat", "all", -32, ".velocity(rand.range(.4, 1))"]],
    back: ["pluck", "arp", -27],
  },
  edm: {
    trim: -3.5,
    chords: [["saws"], "stabs", -24.5, 0.75, ".jux(x => x.add(note(.12)))"],
    leads: ["saws", "chip"],
    room: 0.35,
    echo: 0.25,
    bass: [["acid"], "octaves", -17],
    pump: 0.7,
    rise: true,
    kit: [["kick", "beat", -14], ["clap", "back", -20.5], ["open", "off", -26], ["hat", "all", -32, ".velocity(rand.range(.4, 1))"]],
    back: ["strings", "pad", -34],
  },
  dance: {
    trim: -1.5,
    chords: [["hammers"], "stabs", -23, 0.55],
    leads: ["lead", "chip", "horn"],
    room: 0.3,
    echo: 0.2,
    bass: [["acid", "finger"], "off", -16],
    pump: 0.5,
    rise: true,
    kit: [["kick", "beat", -14.5], ["clap", "back", -20.5], ["open", "off", -25], ["hat", "all", -32, ".velocity(rand.range(.4, 1))"]],
    back: ["strings", "pad", -34],
  },
  techhouse: {
    trim: -2.5,
    chords: [["organ", "stab"], "stabs", -26, 0.35],
    leads: ["marimba", "stab", "pluck"],
    room: 0.25,
    echo: 0.3,
    bass: [["finger", "slap"], "jumpy", -15],
    pump: 0.45,
    rise: true,
    kit: [["kick", "beat", -14.5], ["clap", "back", -21], ["open", "off", -26], ["rim", "loose", -26, ".pan(.66)"], ["shaker", "all", -31, ".velocity(rand.range(.4, 1))"]],
    swing: [0.14, "eighth"],
  },
  frenchhouse: {
    trim: -3,
    chords: [["strings", "clav"], "stabs", -23.5, 0.7, ".lpf(sine.range(450, 5000).slow(16)).lpq(4)"],
    leads: ["chip", "lead"],
    room: 0.25,
    echo: 0.2,
    bass: [["finger", "slap"], "octaves", -17],
    pump: 0.7,
    kit: [["kick", "beat", -14.5], ["clap", "back", -21], ["open", "off", -25.5], ["hat", "all", -31, ".velocity(rand.range(.4, 1))"]],
    swing: [0.08, "eighth"],
    back: ["clav", "arp", -30],
  },
  tropical: {
    trim: -0.5,
    chords: [["marimba", "nylon"], "stabs", -23.5, 0.7],
    leads: ["flute", "marimba", "bell"],
    room: 0.38,
    echo: 0.3,
    bass: [["sub"], "bass", -16],
    pump: 0.4,
    kit: [["kick", "beat", -16.5], ["clap", "back", -23], ["rim", "loose", -27, ".pan(.36)"], ["shaker", "eighths", -30, ".velocity(rand.range(.4, 1)).pan(.66)"]],
    back: ["air", "pad", -34],
  },
  garage: {
    trim: -1.5,
    chords: [["organ", "tines"], "stabs", -24.5, 0.4],
    leads: ["vibes", "reed", "chip"],
    room: 0.32,
    echo: 0.25,
    bass: [["sub", "finger"], "jumpy", -15.5],
    pump: 0.35,
    kit: [["kick", "skip", -15.5], ["crack", "back", -20.5], ["hat", "eighths", -27, ".velocity(rand.range(.4, 1))"], ["hat", "ghost", -28], ["rim", "ghost", -28, ".pan(.66)"]],
    swing: [0.3, "eighth"],
    back: ["air", "pad", -35],
    slides: 0.2,
  },
  futurebass: {
    trim: -2.5,
    chords: [["saws"], "held", -23, 0.98, `.jux(x => x.add(note(.12))).tremolosync("<4 8 6 8>").tremolodepth(.7)`],
    leads: ["bell", "chip", "marimba"],
    room: 0.45,
    echo: 0.3,
    bass: [["sub"], "bass", -15],
    pump: 0.6,
    rise: true,
    kit: [["boom", "skip", -15.5], ["clap", "half", -18.5], ["hat", "eighths", -28, ".velocity(rand.range(.4, 1))"], ["hat", "ghost", -30]],
    back: ["air", "pad", -33],
  },
  dubstep: {
    trim: -2.5,
    chords: [["tines", "air"], "held", -28, 0.95],
    leads: ["chip", "bell", "stab"],
    room: 0.4,
    echo: 0.38,
    bass: [["wobble"], "bass", -14.5, `.lpsync("<4 6 8 3 4 12 8 6>")`],
    pump: 0.35,
    rise: true,
    kit: [["kick", "skip", -14.5], ["crack", "half", -16.5], ["hat", "eighths", -27, ".velocity(rand.range(.4, 1))"]],
  },
  dnb: {
    trim: -3.5,
    chords: [["tines"], "held", -25, 0.95],
    leads: ["flute", "vibes", "reed"],
    room: 0.42,
    echo: 0.28,
    bass: [["sub", "reese"], "held", -16],
    pump: 0.3,
    kit: [["kick", "plain", -16], ["crack", "back", -17.5], ["crack", "ghost", -30], ["hat", "eighths", -28, ".velocity(rand.range(.5, 1)).pan(.56)"]],
    back: ["air", "pad", -33],
  },
  ambient: {
    trim: 2,
    chords: [["air"], "held", -27, 1, ".jux(x => x.add(note(.08))).lpf(sine.range(900, 2600).slow(12))"],
    leads: ["bell", "vibes", "tines"],
    room: 0.6,
    echo: 0.45,
    bass: [["sub"], "held", -21],
    kit: [],
    back: ["bell", "bells", -29],
  },
  space: {
    trim: 3.5,
    chords: [["air", "strings"], "held", -26, 1, ".attack(.8).release(1.6).lpf(sine.range(600, 3000).slow(16))"],
    leads: ["theremin", "bell", "vibes"],
    room: 0.65,
    echo: 0.5,
    bass: [["sub"], "held", -20],
    kit: [["thud", "held", -25], ["rim", "ghost", -37, ".pan(rand.range(.2, .8))"]],
    back: ["bell", "bells", -31],
    slides: 0,
  },
  spacedisco: {
    trim: -1.7,
    chords: [["strings", "tines"], "stabs", -26, 0.9, ".phaser(.3).phaserdepth(.6)"],
    leads: ["theremin", "lead", "chip"],
    room: 0.35,
    echo: 0.38,
    bass: [["acid", "finger"], "octaves", -17],
    pump: 0.4,
    kit: [["kick", "beat", -15.5], ["clap", "back", -22.5], ["open", "off", -27], ["hat", "all", -32, ".velocity(rand.range(.4, 1))"]],
    back: ["pluck", "arp", -30],
    slides: 0.2,
  },
  classichouse: {
    trim: -2,
    chords: [["hammers"], "stabs", -23.5, 0.45],
    leads: ["voice", "horn", "organ"],
    room: 0.3,
    echo: 0.18,
    bass: [["organ", "finger"], "jumpy", -16.5, ".lpf(700)"],
    pump: 0.4,
    kit: [["kick", "beat", -14.5], ["clap", "back", -20.5], ["open", "off", -24.5], ["hat", "all", -31, ".velocity(rand.range(.4, 1))"], ["rim", "loose", -29, ".pan(.64)"]],
    swing: [0.12, "eighth"],
    back: ["strings", "pad", -34],
    slides: 0.12,
  },
  emotional: {
    trim: -1.5,
    chords: [["hammers", "tines"], "stabs", -23, 0.95, ".lpf(sine.range(1000, 4000).slow(16))"],
    leads: ["voice", "bell", "theremin"],
    room: 0.42,
    echo: 0.3,
    bass: [["sub"], "bass", -15.5],
    pump: 0.6,
    rise: true,
    kit: [["kick", "beat", -15.5], ["clap", "back", -21.5], ["hat", "eighths", -28, ".velocity(rand.range(.4, 1))"], ["hat", "ghost", -29], ["rim", "ghost", -29, ".pan(.66)"]],
    swing: [0.22, "eighth"],
    back: ["voice", "arp", -32],
    slides: 0.25,
  },
  progressive: {
    trim: -3,
    chords: [["saws"], "stabs", -26, 0.6, ".jux(x => x.add(note(.12))).lpf(saw.range(500, 4800).slow(32))"],
    leads: ["lead", "voice", "saws"],
    room: 0.42,
    echo: 0.35,
    bass: [["acid"], "off", -16.5],
    pump: 0.6,
    rise: true,
    kit: [["kick", "beat", -14.5], ["clap", "back", -22], ["open", "off", -26], ["hat", "all", -32, ".velocity(rand.range(.4, 1))"]],
    back: ["pluck", "arp", -28],
  },
  melodictechno: {
    trim: -2.5,
    chords: [["pluck", "stab"], "arp", -26, 0.5, ".lpf(sine.range(450, 3200).slow(32)).lpq(4)"],
    leads: ["lead", "theremin", "saws"],
    room: 0.5,
    echo: 0.42,
    bass: [["acid", "reese"], "octaves", -17.5],
    pump: 0.55,
    rise: true,
    kit: [["kick", "beat", -14.5], ["clap", "half", -24], ["open", "off", -27], ["hat", "all", -32, ".velocity(rand.range(.4, 1))"]],
    back: ["air", "pad", -32],
  },
  afrohouse: {
    trim: -2.5,
    chords: [["marimba", "tines"], "stabs", -24.5, 0.6],
    leads: ["flute", "voice", "marimba"],
    room: 0.4,
    echo: 0.3,
    bass: [["sub", "finger"], "jumpy", -15.5],
    pump: 0.4,
    kit: [["kick", "beat", -15], ["conga", "busy", -24, ".pan(.6)"], ["rim", "loose", -26, ".pan(.36)"], ["shaker", "all", -30, ".velocity(rand.range(.4, 1))"]],
    swing: [0.08, "eighth"],
    back: ["air", "pad", -33],
    slides: 0.12,
  },
  amapiano: {
    trim: -3,
    chords: [["tines", "hammers"], "stabs", -24.5, 0.75],
    leads: ["flute", "voice", "horn"],
    room: 0.35,
    echo: 0.22,
    bass: [["log"], "jumpy", -14.5],
    pump: 0.25,
    kit: [["kick", "beat", -17.5], ["rim", "loose", -25, ".pan(.36)"], ["shaker", "all", -28, ".velocity(rand.range(.4, 1)).pan(.62)"], ["snare", "ghost", -29]],
    swing: [0.12, "eighth"],
    back: ["air", "pad", -34],
    slides: 0.15,
  },
  acidhouse: {
    trim: -2.3,
    chords: [["organ", "stab"], "held", -29, 0.3],
    leads: ["stab", "voice", "pluck"],
    room: 0.3,
    echo: 0.35,
    bass: [["squelch"], "restless", -17.5],
    pump: 0.35,
    rise: true,
    kit: [["kick", "beat", -14.5], ["clap", "back", -21], ["open", "off", -25.5], ["hat", "all", -31, ".velocity(rand.range(.4, 1))"], ["rim", "loose", -29, ".pan(.64)"]],
    swing: [0.1, "eighth"],
    slides: 0,
  },
  electro: {
    trim: -2,
    chords: [["strings", "stab"], "stabs", -27, 0.4],
    leads: ["chip", "lead", "theremin"],
    room: 0.28,
    echo: 0.28,
    bass: [["acid", "reese"], "jumpy", -16.5],
    pump: 0.3,
    kit: [["boom", "skip", -15], ["crack", "back", -18.5], ["hat", "all", -28, ".velocity(rand.range(.4, 1))"], ["cowbell", "loose", -29, ".pan(.66)"], ["open", "ghost", -30]],
    back: ["air", "pad", -34],
    slides: 0,
  },
  breakbeat: {
    trim: -3,
    chords: [["organ", "hammers"], "stabs", -24.5, 0.55],
    leads: ["horn", "voice", "lead"],
    room: 0.28,
    echo: 0.2,
    bass: [["reese", "slap"], "jumpy", -16],
    pump: 0.3,
    rise: true,
    kit: [["kick", "busy", -15], ["crack", "back", -17], ["crack", "ghost", -28], ["hat", "eighths", -26, ".velocity(rand.range(.4, 1))"]],
    swing: [0.1, "eighth"],
    back: ["strings", "pad", -35],
    slides: 0.15,
  },
  jungle: {
    trim: -4,
    chords: [["tines", "air"], "held", -25, 0.85],
    leads: ["voice", "flute", "vibes"],
    room: 0.42,
    echo: 0.38,
    bass: [["sub"], "bass", -14.5],
    pump: 0.2,
    kit: [["kick", "busy", -16.5], ["crack", "back", -17.5], ["crack", "ghost", -24], ["crack", "dembow", -29], ["hat", "eighths", -27, ".velocity(rand.range(.4, 1))"]],
    back: ["air", "pad", -33],
    slides: 0.1,
  },
  hardstyle: {
    trim: -3.2,
    chords: [["saws"], "stabs", -26, 0.8, ".jux(x => x.add(note(.12)))"],
    leads: ["saws", "lead"],
    room: 0.4,
    echo: 0.3,
    bass: [["reese", "acid"], "off", -17],
    pump: 0.7,
    rise: true,
    kit: [["slam", "beat", -14.5], ["clap", "back", -21], ["open", "off", -25.5], ["hat", "all", -32, ".velocity(rand.range(.4, 1))"]],
    back: ["strings", "pad", -33],
    slides: 0,
  },
  jerseyclub: {
    trim: -3,
    chords: [["tines", "pluck"], "stabs", -24.5, 0.7],
    leads: ["voice", "bell", "chip"],
    room: 0.32,
    echo: 0.22,
    bass: [["sub"], "bass", -15.5],
    pump: 0.5,
    rise: true,
    kit: [["kick", "club", -15], ["clap", "back", -20.5], ["rim", "dembow", -25, ".pan(.64)"], ["hat", "eighths", -28, ".velocity(rand.range(.4, 1))"]],
    back: ["voice", "arp", -32],
    slides: 0.15,
  },
  trap: {
    trim: -3.5,
    chords: [["hammers", "bell", "nylon"], "held", -25.5, 0.85, ".lpf(3400)"],
    leads: ["bell", "flute", "horn"],
    room: 0.38,
    echo: 0.25,
    bass: [["eight"], "bass", -14],
    pump: 0.25,
    kit: [["boom", "skip", -16], ["clap", "half", -18], ["crack", "half", -22], ["hat", "eighths", -26, `.velocity(rand.range(.5, 1))${ROLLS}`]],
    back: ["strings", "pad", -35],
    slides: 0.12,
  },
  phonk: {
    trim: -4,
    chords: [["strings", "air"], "held", -29, 0.9, ".lpf(2200)"],
    leads: ["cow"],
    room: 0.25,
    echo: 0.15,
    bass: [["eight"], "jumpy", -14.5, ".fm(1.4)"],
    pump: 0.4,
    kit: [["slam", "beat", -15], ["clap", "back", -19.5], ["crack", "back", -23], ["hat", "all", -29, ".velocity(rand.range(.4, 1))"]],
    slides: 0.1,
  },
  triphop: {
    trim: 0.3,
    chords: [["tines", "vibes"], "held", -25, 0.95, ".vib(.6).vibmod(.08).lpf(2400)"],
    leads: ["theremin", "horn", "voice", "twang"],
    room: 0.42,
    echo: 0.28,
    bass: [["upright", "sub"], "bass", -16.5],
    pump: 0.2,
    kit: [["kick", "loose", -16.5, ".lpf(3000)"], ["crack", "back", -19, ".lpf(4500)"], ["hat", "eighths", -29, ".velocity(rand.range(.4, 1)).pan(.56)"], ["snare", "ghost", -32]],
    swing: [0.18, "eighth"],
    back: ["strings", "pad", -32],
    slides: 0.25,
    dust: true,
  },
  reggaeton: {
    trim: -1.6,
    chords: [["nylon", "marimba"], "stabs", -24, 0.55],
    leads: ["voice", "flute", "chip"],
    room: 0.3,
    echo: 0.22,
    bass: [["sub"], "bass", -15],
    pump: 0.35,
    kit: [["kick", "beat", -15], ["crack", "dembow", -19], ["rim", "dembow", -26, ".pan(.4)"], ["hat", "eighths", -29, ".velocity(rand.range(.4, 1))"]],
    back: ["air", "pad", -34],
    slides: 0.12,
  },
  citypop: {
    trim: -1,
    chords: [["tines"], "stabs", -24, 0.85],
    leads: ["horn", "lead", "reed", "twang"],
    room: 0.3,
    echo: 0.15,
    bass: [["slap", "finger"], "jumpy", -17],
    kit: [["kick", "loose", -16.5], ["snare", "back", -18.5], ["hat", "all", -30, ".velocity(rand.range(.4, 1)).pan(.56)"], ["shaker", "eighths", -32, ".pan(.68)"]],
    swing: [0.06, "eighth"],
    back: ["strings", "pad", -34],
    slides: 0.18,
  },
  chiptune: {
    trim: -2.5,
    chords: [["chip"], "held", -25, 0.9, `.arp("[0 1 2 1]*8")`],
    leads: ["chip", "blip"],
    room: 0,
    echo: 0.2,
    bass: [["pulse"], "octaves", -14.5],
    kit: [["thud", "loose", -17], ["crack", "back", -20], ["hat", "eighths", -28, ".velocity(rand.range(.5, 1))"]],
    slides: 0.05,
  },
  rock: {
    trim: -1.5,
    chords: [["fuzz"], "three", -29, 0.7],
    leads: ["fuzz", "twang"],
    room: 0.25,
    echo: 0.12,
    bass: [["finger", "acid"], "bass", -17],
    kit: [["kick", "loose", -16], ["snare", "back", -16.5], ["hat", "eighths", -28, ".velocity(rand.range(.4, 1))"], ["open", "ghost", -31]],
    back: ["organ", "pad", -35],
    slides: 0.2,
  },
  country: {
    trim: 0.5,
    chords: [["nylon"], "scrape", -26, 0.6],
    leads: ["fiddle", "twang", "nylon"],
    room: 0.22,
    echo: 0,
    bass: [["upright"], "bass", -17.5],
    kit: [["kick", "plain", -18.5], ["brush", "scrape", -27, ".velocity(rand.range(.4, 1))"], ["snare", "back", -23]],
    back: ["clav", "arp", -33],
    slides: 0.28,
  },
  gospel: {
    chords: [["hammers"], "stabs", -24, 0.8],
    leads: ["voice", "reed", "organ"],
    room: 0.36,
    echo: 0,
    bass: [["finger"], "jumpy", -17.5],
    kit: [["kick", "loose", -17.5], ["snare", "back", -20.5], ["clap", "back", -25], ["shaker", "eighths", -30, ".velocity(rand.range(.4, 1)).pan(.68)"]],
    swing: [0.2, "eighth"],
    back: ["organ", "pad", -31],
    slides: 0.3,
  },
  ska: {
    trim: -1,
    chords: [["clav", "nylon"], "off", -23.5, 0.4, ".hpf(300)"],
    leads: ["horn", "reed"],
    room: 0.2,
    echo: 0,
    bass: [["finger", "upright"], "walk", -17],
    kit: [["kick", "back", -17.5], ["rim", "back", -21], ["snare", "ghost", -29], ["hat", "scrape", -28, ".velocity(rand.range(.4, 1))"]],
    back: ["organ", "pad", -35],
    slides: 0.12,
  },
  salsa: {
    chords: [["hammers"], "scrape", -25, 0.6],
    leads: ["horn", "flute", "reed"],
    room: 0.24,
    echo: 0,
    bass: [["upright"], "jumpy", -16.5],
    kit: [["rim", "clave", -23, ".pan(.36)"], ["cowbell", "beat", -26, ".pan(.42)"], ["conga", "ghost", -21, ".pan(.6)"], ["conga", "back", -23, ".pan(.56)"], ["shaker", "scrape", -30, ".velocity(rand.range(.4, 1)).pan(.68)"]],
    slides: 0.12,
  },
  samba: {
    trim: 0.7,
    chords: [["nylon"], "three", -25, 0.45],
    leads: ["flute", "reed", "horn"],
    room: 0.24,
    echo: 0,
    bass: [["upright", "finger"], "bass", -18],
    kit: [["surdo", "half", -16], ["surdo", "ghost", -24], ["rim", "scrape", -26, ".pan(.36)"], ["shaker", "all", -28, ".velocity(rand.range(.4, 1)).pan(.66)"], ["snare", "three", -31]],
    slides: 0.15,
  },
  cumbia: {
    trim: 0.4,
    chords: [["squeeze", "organ"], "off", -26, 0.45],
    leads: ["squeeze", "reed", "flute"],
    room: 0.24,
    echo: 0.12,
    bass: [["finger"], "bass", -16],
    kit: [["kick", "beat", -18.5], ["shaker", "scrape", -25, ".velocity(rand.range(.4, 1)).pan(.64)"], ["conga", "off", -23, ".pan(.56)"], ["rim", "clave", -27, ".pan(.36)"]],
    slides: 0.12,
  },
  tango: {
    trim: 2,
    chords: [["squeeze", "hammers"], "beat", -24, 0.35],
    leads: ["squeeze", "fiddle"],
    room: 0.3,
    echo: 0,
    bass: [["upright"], "walk", -17],
    kit: [],
    back: ["strings", "pad", -34],
    slides: 0.35,
  },
  dancehall: {
    trim: -2.4,
    chords: [["organ", "marimba"], "stabs", -25, 0.45],
    leads: ["marimba", "voice", "chip"],
    room: 0.3,
    echo: 0.28,
    bass: [["sub"], "jumpy", -14.5],
    pump: 0.3,
    kit: [["kick", "three", -15.5], ["crack", "back", -19], ["rim", "dembow", -26, ".pan(.38)"], ["hat", "eighths", -29, ".velocity(rand.range(.4, 1))"]],
    back: ["air", "pad", -34],
    slides: 0.12,
  },
  drill: {
    trim: -3.3,
    chords: [["hammers", "strings"], "stabs", -26, 0.85, ".lpf(3200)"],
    leads: ["fiddle", "flute", "voice"],
    room: 0.38,
    echo: 0.22,
    bass: [["eight"], "jumpy", -14],
    pump: 0.2,
    kit: [["boom", "skip", -16], ["crack", "half", -18], ["clap", "half", -21], ["crack", "ghost", -28], ["hat", "three", -26, `.velocity(rand.range(.5, 1))${ROLLS}`]],
    back: ["strings", "pad", -36],
    slides: 0.2,
  },
  footwork: {
    trim: -4,
    chords: [["tines"], "three", -25, 0.7],
    leads: ["voice", "reed", "vibes"],
    room: 0.3,
    echo: 0.28,
    bass: [["sub"], "bass", -15],
    pump: 0.25,
    kit: [["boom", "three", -16.5], ["clap", "half", -18.5], ["snare", "dembow", -26], ["rim", "clave", -27, ".pan(.64)"], ["hat", "off", -27]],
    back: ["voice", "arp", -31],
    slides: 0.15,
  },
  psytrance: {
    trim: -2.8,
    chords: [["stab"], "stabs", -26, 0.4, ".lpf(sine.range(400, 4500).slow(16)).lpq(8)"],
    leads: ["lead", "pluck", "chip"],
    room: 0.35,
    echo: 0.42,
    bass: [["acid"], "rolling", -15.5],
    pump: 0.45,
    rise: true,
    kit: [["kick", "beat", -14.5], ["clap", "back", -23.5], ["open", "off", -26], ["hat", "all", -31, ".velocity(rand.range(.4, 1))"]],
    back: ["pluck", "arp", -30],
    slides: 0.1,
  },
  italodisco: {
    trim: -2,
    chords: [["strings"], "held", -27, 0.9],
    leads: ["chip", "lead", "bell"],
    room: 0.32,
    echo: 0.32,
    bass: [["acid"], "octaves", -16.5],
    pump: 0.35,
    kit: [["kick", "beat", -15.5], ["snare", "back", -19], ["open", "off", -26.5], ["hat", "all", -32, ".velocity(rand.range(.4, 1))"]],
    back: ["pluck", "arp", -29],
    slides: 0.08,
  },
  vaporwave: {
    chords: [["tines"], "held", -24, 1, ".vib(.35).vibmod(.18).lpf(2400)"],
    leads: ["reed", "bell", "horn"],
    room: 0.55,
    echo: 0.35,
    bass: [["finger", "sub"], "bass", -17],
    pump: 0.25,
    kit: [["kick", "plain", -17, ".lpf(2500)"], ["snare", "back", -19.5, ".lpf(3500)"], ["hat", "eighths", -32, ".velocity(rand.range(.4, 1))"]],
    back: ["air", "pad", -29],
    slides: 0.2,
  },
};

/** What is on when: a row is a quarter of an hour, one song in each time signature. After eight hours it starts over, so every day has the same one at the same time. */
export const TIMETABLE: StyleName[][] = [
  ["house", "jazz", "rnb", "synthwave", "funk"],
  ["hiphop", "lofi", "blues", "jazz", "techno"],
  ["dnb", "soul", "bossa", "funk", "ambient"],
  ["edm", "garage", "tropical", "frenchhouse", "dubstep"],
  ["classichouse", "space", "emotional", "afrohouse", "progressive"],
  ["disco", "blues", "afrobeat", "lofi", "trance"],
  ["reggae", "jazz", "rnb", "techno", "funk"],
  ["amapiano", "spacedisco", "melodictechno", "space", "classichouse"],
  ["techno", "ambient", "soul", "hiphop", "jazz"],
  ["dance", "futurebass", "rnb", "garage", "techhouse"],
  ["afrobeat", "rnb", "dub", "synthwave", "dnb"],
  ["soul", "lofi", "jazz", "ambient", "synthwave"],
  ["trance", "bossa", "blues", "funk", "hiphop"],
  ["frenchhouse", "tropical", "futurebass", "house", "edm"],
  ["emotional", "amapiano", "house", "spacedisco", "melodictechno"],
  ["funk", "soul", "afrobeat", "dnb", "jazz"],
  ["blues", "ambient", "reggae", "trance", "lofi"],
  ["bossa", "hiphop", "rnb", "jazz", "techno"],
  ["techhouse", "dubstep", "dance", "futurebass", "garage"],
  ["progressive", "afrohouse", "emotional", "jazz", "space"],
  ["reggaeton", "triphop", "acidhouse", "citypop", "trap"],
  ["jungle", "chiptune", "phonk", "hardstyle", "electro"],
  ["breakbeat", "jerseyclub", "trap", "acidhouse", "citypop"],
  ["phonk", "electro", "jungle", "reggaeton", "triphop"],
  ["salsa", "country", "gospel", "rock", "samba"],
  ["italodisco", "tango", "ska", "psytrance", "cumbia"],
  ["drill", "vaporwave", "footwork", "dancehall", "rock"],
  ["samba", "gospel", "country", "italodisco", "salsa"],
  ["dancehall", "rock", "cumbia", "drill", "tango"],
  ["psytrance", "soul", "vaporwave", "footwork", "ska"],
  ["country", "disco", "samba", "acidhouse", "gospel"],
  ["cumbia", "lofi", "tango", "vaporwave", "bossa"],
];

/** What comes between the intro and the outro, from its beginning for as long as there is room. */
const BODIES = ["groove theme theme bridge theme break solo theme bridge theme", "theme groove bridge theme solo break theme bridge solo theme", "groove theme bridge solo theme break groove theme bridge theme"].map((body) => body.split(" "));

/** Chords that fall in halves of a bar would fall between the beats where a bar has no halves. */
const whole = (changes: Changes | undefined): Changes | undefined => {
  const plain = (all: string[]) => all.filter((each) => each.split("|").every((bar) => !/\S\s+\S/.test(bar.trim())));
  return changes && { theme: plain(changes.theme), bridge: plain(changes.bridge) };
};

/** The lowest note of a tune, so that it stays above the chords. */
const TUNE = 57;

function write(song: Writer, meter: Meter, genre: Genre, chance: Chance): void {
  const { key } = song;
  const { steps } = meter;
  const round = (value: number): string => String(Number(value.toFixed(3)));
  const play = (who: Player, loud: number): string => {
    const { sound, shape, own } = PLAYERS[who];
    return `.s("${sound}").gain(${song.gain(sound, loud, own)})${shape}`;
  };
  // Seven eighths do not come in pairs, so there only sixteenths can swing. Nor do the three in half of 6/8.
  const swings = genre.swing && (genre.swing[1] === "eighth" || (steps % 4 === 0 && meter.name !== "6/8"));
  const swing = swings ? `.swingBy(${round(genre.swing![0])}, ${genre.swing![1] === "beat" ? steps / 4 : steps / 2})` : "";
  const space = (orbit: number) => `.orbit(${orbit}).room(${genre.room}).roomsize(${genre.room > 0.5 ? 7 : 3}).roomlp(5500)`;
  // In seconds, as the tempo is nudged a little to stay with the clock and an echo would bend.
  const echo = genre.echo ? `.delay(${genre.echo}).delaytime(.36).delayfeedback(.4)` : "";

  const [who, grid, loud, clip, more = ""] = genre.chords;
  song.part("chords", undefined, [
    `chord(changes).struct("${writeGrid(chance.pick([meter[grid]].flat()), "x")}").anchor("${chance.pick(["c5", "d5"])}").voicing().clip(${clip})`,
    `${play(chance.pick(who), loud)}.velocity(rand.range(.8, 1))`,
    `${more}${swing}${space(2)}.pan(.44)`,
  ]);
  const [lead, soloist = lead] = chance.some(genre.leads, 2);
  const tune = { rhythms: meter.tune, most: 8, slides: genre.slides ?? 0.08 };
  const sing = (name: Player, loudness: number) => `${play(name, loudness)}.velocity(rand.range(.8, 1))${swing}${space(3)}${echo}`;
  song.part("tune", ["theme", "bridge"], [
    `note(${song.both((bars) => writeTune(bars, key, chance, { ...tune, low: Math.max(TUNE, PLAYERS[lead].low), high: PLAYERS[lead].high, plans: ["ABA.ABC.", "AABCAABD", "AB.CAB.D"] }))}).clip(.92)`,
    sing(lead, -20.5),
    ".pan(.56)",
  ]);
  song.part("solo", ["solo"], [
    `note(${writeBars(writeTune(song.theme, key, chance, { ...tune, low: Math.max(TUNE, PLAYERS[soloist].low), high: PLAYERS[soloist].high, plans: ["AB.CAD.E", "ABC.ADE.", "A.BCA.DB"], most: 4, slides: tune.slides + 0.15 }))}).clip(.88)`,
    sing(soloist, -20.5),
    ".pan(.44)",
  ]);
  if (genre.back) {
    const [name, how, loudness] = genre.back;
    const notes = {
      pad: `chord(changes).anchor("g5").voicing()`,
      arp: `n("${writeBar(Array.from({ length: steps / 2 }, (_, index) => ({ at: index * 2, length: 2, word: String([0, 1, 2, 3, 4, 3, 2, 1][index % 8]) })), steps)}").chord(changes).anchor("c4").mode("above").voicing().clip(.6)`,
      bells: `n(irand(8).segment(${steps / 2})).chord(changes).anchor("c5").mode("above").voicing().degradeBy(.6)`,
    }[how];
    const sections: Section[] = how === "pad" ? ["theme", "bridge", "break", "outro"] : ["intro", "groove", "bridge", "break", "solo", "outro"];
    song.part("behind", sections, [notes, `${play(name, loudness)}.hpf(280)`, `${how === "pad" ? ".jux(x => x.add(note(.08)))" : ".pan(rand.range(.25, .75))"}${space(5)}${echo}`]);
  }
  const [players, how, depth, deep = ""] = genre.bass;
  const line = (bars: Bar[]): string[] => {
    // Seven eighths have no four even beats to walk on.
    if (how === "walk" && steps % 4 === 0 && meter.name !== "6/8") return walkingBass(bars, key, chance, 28, 48, steps / 4);
    const figure = how === "octaves" ? Array.from({ length: steps / 2 }, (_, index) => (index % 2 ? "o@2" : "r@2")).join(" ") : how === "held" ? `r@${steps}` : how === "off" ? Array(Math.floor(steps / 4)).fill("~@2 r@2").join(" ") + (steps % 4 ? " a@2" : "") : how === "rolling" ? Array(Math.floor(steps / 4)).fill("~ r r r").join(" ") + (steps % 4 ? " ~ r" : "") : figures;
    return bassFigure(bars, [figure], key, chance);
  };
  const figures = chance.pick(how === "jumpy" ? meter.jumpy : how === "restless" ? meter.restless : meter.bass);
  song.part("bass", ["groove", "theme", "bridge", "solo", "outro"], [`note(${song.both(line)}).clip(.88)`, `${play(chance.pick(players), depth)}${deep}${swing}.orbit(4)`]);
  if (genre.rise) song.part("rise", ["break"], [`s("pink*8").gain(${song.gain("pink", -31)}).velocity(saw.range(.2, 1).slow(8))`, `${RISE}.orbit(5)`]);
  if (genre.kit.length) {
    const depth = genre.pump ?? 0;
    const duck = depth ? song.duck([{ orbit: 2, attack: 0.15, depth }, { orbit: 5, attack: 0.18, depth }]) : "";
    const hits = genre.kit.map(([name, grid, loudness, more = ""], index) => {
      const { sound, shape, own } = DRUMS[name];
      const bar = grid === "all" ? "x".repeat(steps) : grid === "eighths" ? "x.".repeat(steps / 2) : chance.pick([meter[grid]].flat() as string[]);
      return `s("${writeDrum(bar, sound)}").gain(${song.gain(sound, loudness, own)})${shape}${more}${genre.pump && !index ? duck : ""}`;
    });
    song.drums("drums", ["groove", "theme", "bridge", "solo"], hits, [`${swing}.orbit(1).room(.14).roomsize(1.6).roomlp(6000)`]);
  }
  if (genre.dust) song.part("dust", undefined, [`s("crackle*4").density(.05)`, `.gain(${song.gain("crackle", -36)}).hpf(500).orbit(5)`]);
}

/** A row of hits by the beat, or plainly where the bar does not divide into beats. */
function writeDrum(grid: string, word: string): string {
  if (/^x+$/.test(grid)) return `${word}*${grid.length}`;
  return writeGrid(grid, word, 1);
}

// --- the program -----------------------------------------------------------------

/** As people say it: the time of day in Greenwich. */
export const gmt = (time: number, seconds = false): string => new Date(time).toISOString().slice(11, seconds ? 19 : 16);

/** The song of a slot, counted from the beginning of 1970. */
export function broadcast(slot: number): Song {
  // Slots that follow each other have seeds far apart.
  const chance = createChance(Math.imul(slot, 0x9e3779b1));
  const meter = METERS[slot % METERS.length];
  const airs = slot * SLOT * 1000;
  const name = title(chance);
  const kind = TIMETABLE[Math.floor(slot / METERS.length) % TIMETABLE.length][slot % METERS.length];
  const genre = GENRES[kind];
  const style: Style = STYLES[kind];
  const minor = chance.maybe(style.minor);
  const key = { tonic: chance.whole(0, 11), minor };
  // The song fills its slot to the second, so its length is chosen and the tempo follows from it.
  const beats = meter.steps / 4;
  const sections = Math.max(4, Math.round((chance.whole(...style.bpm) * MUSIC) / 60 / beats / 8));
  const body = chance.pick(BODIES);
  const form = ["intro", ...Array.from({ length: sections - 2 }, (_, index) => body[index % body.length]), "outro"] as Section[];
  const known = (minor ? style.changes : style.major) ?? style.changes ?? style.major;
  const song = new Writer(chance, key, (meter.name === "4/4" ? known : whole(known))!, form.join(" "), genre.trim);
  write(song, meter, genre, chance);
  const bpm = Math.round((song.cycles * beats * 60) / MUSIC);
  const code = [
    `// @title ${name}\n// @by turdel radio\n// ${style.title} in ${meter.name}, ${keyName(key)}, on the air at ${gmt(airs)} GMT\n${MASTERED}\n// ${song.cycles} bars in ${MUSIC} seconds\nsetcps(${song.cycles} / ${MUSIC})`,
    `// ${song.sections.map((section) => `${section.name} ${section.bars}`).join(", ")}\n${song.changes}`,
    ...song.parts,
  ].join("\n\n");
  return { name, code: `${code}\n`, style: "gmt", key, bpm, cycles: song.cycles, fade: 0, needs: [], meter: meter.name, genre: style.title, airs };
}

/** The slot to listen to now. While one song rings out it is already the next. */
export const slotAt = (now: number): number => Math.floor((now / 1000 + TAIL) / SLOT);

/** What is on the air, or what comes after it if that is what plays already. */
export function onAir(now: number, playing?: { airs?: number }): Song {
  const slot = slotAt(now);
  return broadcast(playing?.airs === slot * SLOT * 1000 ? slot + 1 : slot);
}

/** Whether a song can be put on now: it is not over, and begins in a moment at most. */
export const isDue = (airs: number, now: number): boolean => now < airs + MUSIC * 1000 && airs - now <= (TAIL + 1) * 1000;
