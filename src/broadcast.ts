// The station that everyone hears at the same time. Nothing is sent: the clock
// is all that listeners share. GMT is cut into slots of three minutes, the
// number of a slot is the seed of its song, and how much of the slot has passed
// is the place in the song. Two terminals with the right time therefore play
// the same bar at the same moment, without ever having heard of each other.
//
// That only holds while everyone's songs come out the same, so whatever is
// changed here changes the program for those who have the new version. And
// nobody may need a network, so the band has only synths: no samples at all.
import { type Section, type Song, Writer, title } from "./composer.ts";
import { MASTERED } from "./master.ts";
import { type Chance, bassFigure, createChance, keyName, writeBars, writeGrid, writeTune } from "./theory.ts";

/** Seconds from one song to the next. An hour has twenty, so one begins at every full hour. */
export const SLOT = 180;
/** Seconds of these in which the last notes ring out and the next song is put on. */
export const TAIL = 4;
const MUSIC = SLOT - TAIL;

// --- time signatures -----------------------------------------------------------

/** What a band plays in a time signature. A step is a sixteenth, and every grid is one bar. */
interface Meter {
  name: string;
  steps: number;
  kick: string[];
  snare: string[];
  hat: string[];
  chords: string[];
  arp: string[];
  bass: string[];
  tune: string[];
}

/** They take turns, so the clock tells which one it is: 4/4 on the hour, 3/4 at three past, and so on round. */
export const METERS: Meter[] = [
  {
    name: "4/4",
    steps: 16,
    kick: ["x...x...x...x...", "x.....x.x.......", "x..x......x....."],
    snare: ["....x.......x...", "........x......."],
    hat: ["..x...x...x...x.", "x.x.x.x.x.x.x.x."],
    chords: ["x...............", "x.....x.........", "x..x......x....."],
    arp: ["x.x.x.x.x.x.x.x.", "x..x..x...x..x.."],
    bass: ["r@6 r@2 5@4 a@4", "r@3 o@3 r@4 5@3 a@3", "r@8 5@4 a@4"],
    tune: ["x...x.x.x.......", "x.x...x...x.....", "..x.x.x...x.x...", "x.....x.x...x...", "x.......x.x.x..."],
  },
  {
    name: "3/4",
    steps: 12,
    kick: ["x...........", "x.........x."],
    snare: ["....x...x...", "........x..."],
    hat: ["x...x...x...", "x...x.x.x.x."],
    chords: ["x...........", "....x...x...", "x.....x....."],
    arp: ["x.x.x.x.x.x.", "x...x.x.x..."],
    bass: ["r@8 5@4", "r@4 5@4 a@4", "r@6 5@2 a@4"],
    tune: ["x...x.x.x...", "x.....x.x...", "x.x.x...x...", "x...x.......", "..x.x.x.x..."],
  },
  {
    name: "6/8",
    steps: 12,
    kick: ["x...........", "x.........x."],
    snare: ["......x....."],
    hat: ["x.x.x.x.x.x.", "x...x.x...x."],
    chords: ["x...........", "x.....x.....", "x...x.x....."],
    arp: ["x.x.x.x.x.x."],
    bass: ["r@6 5@6", "r@4 r@2 5@4 a@2", "r@10 a@2"],
    tune: ["x...x.x.....", "x.x.x.x...x.", "x.....x.x.x.", "x...x.x...x.", "x.....x....."],
  },
  {
    name: "5/4",
    steps: 20,
    kick: ["x...........x.......", "x.....x.....x......."],
    snare: ["........x.......x...", "................x..."],
    hat: ["x...x...x...x...x...", "..x...x...x...x...x."],
    chords: ["x...........x.......", "x.....x.....x...x...", "x..................."],
    arp: ["x.x.x.x.x.x.x.x.x.x.", "x..x..x..x..x...x..."],
    bass: ["r@6 5@6 r@4 a@4", "r@12 5@4 a@4", "r@6 r@6 o@4 a@4"],
    tune: ["x...x.x.x...x.......", "x.....x.....x...x...", "x.x.x...x...x.x.....", "..x.x.x.x...x.......", "x.......x.x.x...x..."],
  },
  {
    name: "7/8",
    steps: 14,
    kick: ["x.......x.....", "x.....x.x....."],
    snare: ["....x.......x.", "....x........."],
    hat: ["x.x.x.x.x.x.x.", "x...x...x..x.."],
    chords: ["x.............", "x...x...x.....", "x.......x....."],
    arp: ["x.x.x.x.x.x.x."],
    bass: ["r@4 5@4 r@4 a@2", "r@8 5@6", "r@4 r@4 o@2 5@2 a@2"],
    tune: ["x...x.x.x.....", "x.x.x...x.x...", "x.......x...x.", "..x.x...x.x.x.", "x...x...x....."],
  },
];

// --- the band ------------------------------------------------------------------

const MAJOR = {
  theme: ["I^9 | VIm9 | IIm9 | V9sus", "IV^9 | I^9 | VIm9 | V9sus", "Iadd9 | IV^9 | VIm9 | IV^9", "I^9 | IIIm7 | IV^9 | V9sus"],
  bridge: ["VIm9 | IIIm7 | IV^9 | V9sus", "IIm9 | IIIm7 | IV^9 | IV^9", "IV^9 | IVm6 | IIIm7 | VIm9"],
};
const MINOR = {
  theme: ["Im9 | bVI^9 | bIII^9 | bVII13", "Im9 | IVm9 | bVI^9 | Vm7", "Im9 | bVII13 | bVI^9 | bVII13", "bVI^9 | bVII13 | Im9 | Im9"],
  bridge: ["IVm9 | bVII13 | bIII^9 | bVI^9", "bVI^9 | bIII^9 | IVm9 | Vm7", "IVm9 | IVm9 | bVI^9 | bVII13"],
};
/** What comes between the intro and the outro, from its beginning for as long as there is room. */
const BODIES = ["groove theme theme bridge theme break solo theme bridge theme", "theme groove bridge theme solo break theme bridge solo theme", "groove theme bridge solo theme break groove theme bridge theme"].map((body) => body.split(" "));

const drum = (grids: string[], sound: string): string => `s(${writeBars(grids.map((grid) => writeGrid(grid, sound, 1)))})`;

function write(song: Writer, meter: Meter, chance: Chance): void {
  const { key } = song;
  const pad = chance.pick(["sawtooth", "triangle", "square"]);
  song.part("chords", undefined, [
    `chord(changes).struct("${writeGrid(chance.pick(meter.chords), "x")}").anchor("${chance.pick(["c5", "d5", "e5"])}").voicing()`,
    `${song.player(pad, -27, 45, 78)}.velocity(rand.range(.85, 1)).attack(.03).decay(.6).sustain(.6).release(.4)`,
    `.lpf(sine.range(${chance.pick(["700, 1800", "900, 2600", "600, 1400"])}).slow(16)).hpf(140).jux(x => x.add(note(.08)))`,
    ".orbit(2).room(.35).roomsize(3).roomlp(5000)",
  ]);
  const lead = chance.pick([
    { sound: "triangle", loud: -20, tone: ".fm(1).lpf(3200)" },
    { sound: "square", loud: -22, tone: ".lpf(1900).vib(5).vibmod(.08)" },
    { sound: "sine", loud: -19, tone: ".fm(2).fmh(2).fmdecay(.2).fmsustain(.2)" },
    { sound: "sawtooth", loud: -21, tone: ".lpf(2200).lpenv(1).lpdecay(.2)" },
  ]);
  const tune = { low: 62, high: 81, rhythms: meter.tune, most: 8, slides: 0.08 };
  // In seconds, as the tempo is nudged a little to stay with the clock and an echo would bend.
  const echo = ".delay(.22).delaytime(.36).delayfeedback(.35)";
  song.part("tune", ["theme", "bridge"], [
    `note(${song.both((bars) => writeTune(bars, key, chance, { ...tune, plans: ["ABA.ABC.", "AABCAABD", "AB.CAB.D"] }))}).clip(.9)`,
    `${song.player(lead.sound, lead.loud, tune.low, tune.high)}.velocity(rand.range(.8, 1)).attack(.01).decay(.2).sustain(.6).release(.15)`,
    `${lead.tone}.orbit(3).room(.3).roomsize(3).roomlp(6000)${echo}.pan(.56)`,
  ]);
  song.part("solo", ["solo"], [
    `note(${writeBars(writeTune(song.theme, key, chance, { ...tune, plans: ["AB.CAD.E", "ABC.ADE.", "A.BCA.DB"], most: 4, slides: 0.3 }))}).clip(.8)`,
    `${song.player("triangle", -20, tune.low, tune.high)}.fm(3).fmdecay(.12).fmsustain(.1).velocity(rand.range(.75, 1)).decay(.25).sustain(.3).release(.2)`,
    `.orbit(3).room(.3).roomsize(3).roomlp(6000)${echo}.pan(.44)`,
  ]);
  song.part("arp", ["intro", "groove", "bridge", "break"], [
    `chord(changes).struct("${writeGrid(chance.pick(meter.arp), "x")}").n(irand(6)).anchor("c6").voicing().clip(.5)`,
    `${song.player("triangle", -31, 60, 90)}.decay(.12).sustain(.1).release(.1).hpf(300).pan(rand.range(.25, .75))`,
    ".orbit(5).room(.4).roomsize(4).roomlp(5000).delay(.3).delaytime(.36).delayfeedback(.35)",
  ]);
  const figures = [chance.pick(meter.bass)];
  song.part("bass", ["groove", "theme", "bridge", "solo", "outro"], [
    `note(${song.both((bars) => bassFigure(bars, figures, key, chance))}).clip(.85)`,
    `${song.player(chance.pick(["triangle", "sawtooth"]), -18, 28, 52)}.lpf(700).decay(.3).sustain(.7).release(.06).orbit(4)`,
  ]);
  song.drums(
    "drums",
    ["groove", "theme", "bridge", "solo"],
    [
      `${drum([chance.pick(meter.kick)], "sbd")}.decay(.3).gain(.42)`,
      `${drum([chance.pick(meter.snare)], "white")}.decay(.13).sustain(0).hpf(900).lpf(7000).gain(.24)`,
      `${drum([chance.pick(meter.hat)], "white")}.decay(.035).sustain(0).hpf(8000).gain(.16).velocity(rand.range(.55, 1)).pan(.6)`,
    ],
    [".orbit(1).room(.12).roomsize(1.5).roomlp(6500)"],
  );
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
  const minor = chance.maybe(0.55);
  const key = { tonic: chance.whole(0, 11), minor };
  // The song fills its slot to the second, so its length is chosen and the tempo follows from it.
  const beats = meter.steps / 4;
  const sections = Math.round((chance.whole(84, 124) * MUSIC) / 60 / beats / 8);
  const body = chance.pick(BODIES);
  const form = ["intro", ...Array.from({ length: sections - 2 }, (_, index) => body[index % body.length]), "outro"] as Section[];
  const song = new Writer(chance, key, minor ? MINOR : MAJOR, form.join(" "));
  write(song, meter, chance);
  const bpm = Math.round((song.cycles * beats * 60) / MUSIC);
  const code = [
    `// @title ${name}\n// @by turdel radio\n// ${meter.name} in ${keyName(key)}, on the air at ${gmt(airs)} GMT\n${MASTERED}\n// ${song.cycles} bars in ${MUSIC} seconds\nsetcps(${song.cycles} / ${MUSIC})`,
    `// ${song.sections.map((section) => `${section.name} ${section.bars}`).join(", ")}\n${song.changes}`,
    ...song.parts,
  ].join("\n\n");
  return { name, code: `${code}\n`, style: "gmt", key, bpm, cycles: song.cycles, fade: 0, needs: [], meter: meter.name, airs };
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
