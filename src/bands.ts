// More styles for the radio. The ones in styles.ts are written out part by
// part; these share one way of playing together, so each is only a list of who
// plays what. The channels are the same: 1 drums, 2 chords, 3 tune, 4 bass, 5
// what lies behind it all.
import type { Changes, Drum, Kit, Style, Writer } from "./composer.ts";
import { DRUMS } from "./synths.ts";
import { bassFigure, walkingBass, writeBars, writeGrid, writeTune } from "./theory.ts";

type Singer = [sound: string, low: number, high: number, loud: number];
interface Chords {
  sounds: string[];
  /** Rhythms to choose from, each of one or more bars. */
  grids: string[][];
  loud: number;
  /** How much of its time each chord is held. */
  clip: number;
  anchor?: string;
  more?: string;
}
interface Band extends Omit<Style, "write"> {
  major?: Changes;
  /** How late the second of each pair of steps is, and how many pairs a bar has. */
  swing?: [late: number, pairs: number];
  keys: Chords;
  /** A second player of chords, who waits until the band is in. */
  riff?: Chords;
  pad?: { sounds: string[]; loud: number };
  leads: Singer[];
  tune: { rhythms: string[]; plans: string[]; most: number; slides: number };
  /** Reverb and delay of the tune. */
  echo: string;
  /** Without figures it walks. */
  bass: { sounds: string[]; figures?: string[]; loud: number; more: string };
  kits: Kit[];
  /** The bars of a drum, to choose from. What a kit does not have is left out. */
  hits: [drum: Drum, bars: string[][], loud: number, more?: string][];
  /** Bongos and congas, by their number in a TR-727. */
  hands?: [which: number, bars: string[][], loud: number, more?: string][];
  /** How loud the note is that a kick has when it is played too hard. */
  thump?: number;
  /** How far the first drum pushes chords and pad out of its way. */
  pump?: number;
  /** Noise that climbs through the break, up to the drop. */
  rise?: boolean;
}

/** Noise that opens up over eight bars, as long as every break is. */
export const RISE = `.lpf(saw.range(400, 9000).slow(8)).hpf(350)`;

const PUNCH = DRUMS.slam;

const BACK = "....x.......x...";
const HELD = "x...............";
const FOUR = "x...x...x...x...";
const ALL = "xxxxxxxxxxxxxxxx";
const EIGHTHS = "x.x.x.x.x.x.x.x.";
const HUMAN = ".velocity(rand.range(.5, 1))";

function band({ swing, keys, riff, pad, leads, tune, echo, bass, kits, hits, hands, thump, pump, rise, ...style }: Band): Style {
  return {
    ...style,
    write(song: Writer) {
      const { chance, key } = song;
      const late = swing ? `.swingBy(${swing.join(", ")})` : "";
      const chords = ({ sounds, grids, loud, clip, anchor = "c5", more = "" }: Chords, pan: number) => [
        `chord(changes).struct(${writeBars(chance.pick(grids).map((grid) => writeGrid(grid, "x")))}).anchor("${anchor}").voicing().clip(${clip})`,
        `${song.player(chance.pick(sounds), loud, 45, 82)}.velocity(rand.range(.75, 1)).release(.08)`,
        `.hpf(180)${more}${late}.orbit(2).room(.22).roomsize(2.5).roomlp(5500).pan(${pan})`,
      ];
      song.part("keys", undefined, chords(keys, 0.4));
      if (riff) song.part("riff", ["groove", "theme", "bridge", "solo"], chords(riff, 0.64));
      if (pad) song.part("pad", ["theme", "bridge", "break", "outro"], [`chord(changes).anchor("g5").voicing()`, `${song.player(chance.pick(pad.sounds), pad.loud, 50, 82)}.attack(.25).release(.5)`, ".jux(x => x.add(note(.08))).hpf(300).lpf(4000).orbit(5).room(.45).roomsize(4.5).roomlp(5000)"]);
      const [lead, soloist = lead] = chance.some(leads, 2);
      const sing = ([sound, low, high, loud]: Singer) => `${song.player(sound, loud, low, high)}.velocity(rand.range(.8, 1)).release(.12)${late}`;
      song.part("tune", ["theme", "bridge"], [`note(${song.both((bars) => writeTune(bars, key, chance, { ...tune, low: lead[1], high: lead[2] }))}).clip(.94)`, sing(lead), `.hpf(220).orbit(3)${echo}.pan(.55)`]);
      song.part("solo", ["solo"], [`note(${writeBars(writeTune(song.theme, key, chance, { ...tune, low: soloist[1], high: soloist[2], slides: tune.slides + 0.15 }))}).clip(.94)`, sing(soloist), `.hpf(220).orbit(3)${echo}.pan(.45)`]);
      const figures = bass.figures && chance.some(bass.figures, 2);
      song.part("bass", ["groove", "theme", "bridge", "solo", "outro"], [`note(${song.both((bars) => (figures ? bassFigure(bars, figures, key, chance) : walkingBass(bars, key, chance)))}).clip(.88)`, `${song.player(chance.pick(bass.sounds), bass.loud, 28, 52)}.release(.05)${bass.more}${late}.orbit(4)`]);
      if (rise) song.part("rise", ["break"], [`s("pink*8").gain(${song.gain("pink", -30)}).velocity(saw.range(.2, 1).slow(8))`, `${RISE}.orbit(5)`]);
      const kit = chance.pick(kits);
      const duck = pump ? song.duck([{ orbit: 2, attack: 0.14, depth: pump }, { orbit: 5, attack: 0.18, depth: pump }]) : "";
      if (hits.length) song.drums(
        "drums",
        ["groove", "theme", "bridge", "solo", "outro"],
        hits.filter(([drum]) => kit[drum] !== undefined).map(([drum, bars, loud, more = ""], index) => song.drum(kit, drum, chance.pick(bars), loud, more + (index ? "" : duck))),
        [`.bank("${kit.bank}")${late}`, ".orbit(1).room(.14).roomsize(1.6).roomlp(6000)"],
      );
      if (thump) song.part("thump", ["groove", "theme", "bridge", "solo"], [`s("${PUNCH.sound}*4").gain(${song.gain(PUNCH.sound, thump, PUNCH.own)})${PUNCH.shape}`, ".orbit(1)"]);
      if (hands) song.drums("hands", ["groove", "theme", "bridge", "solo", "outro"], hands.map(([which, bars, loud, more = ""]) => song.drum({ bank: "RolandTR727", perc: which }, "perc", chance.pick(bars), loud, more)), [`.bank("RolandTR727")${late}`, ".orbit(1).room(.14).roomsize(1.6).roomlp(6000)"]);
      if (rise && kit.cr !== undefined) song.part("crash", undefined, [song.drum(kit, "cr", [HELD], -23), `.bank("${kit.bank}")${song.accent(["groove", "theme"])}`, ".hpf(400).orbit(1)"]);
    },
  };
}

export const soul = band({
  title: "Soul",
  bpm: [84, 106],
  minor: 0.35,
  fade: 4,
  major: {
    theme: ["I^7 | IIIm7 | IV^9 | V9sus", "I | VIm7 | IIm7 | V7", "IV^9 | IIIm7 | IIm9 | I^7", "I^7 | I9 | IV^9 | IVm6"],
    bridge: ["VIm9 | IIIm7 | IV^9 | V9sus", "IVm9 | bVII13 | IIIm7 | VI7b13", "bVI^9 | bVII13 | I^7 | I^7"],
  },
  changes: { theme: ["Im7 | IVm7 | Im7 | V7b13", "Im9 | bVII13 | bVI^9 | V7b13", "Im7 | bIII^9 | IVm9 | V7b13"], bridge: ["bVI^9 | bVII13 | bIII^9 | V7b13", "IVm9 | bVII13 | Im9 | Im9"] },
  forms: ["intro groove theme bridge theme solo theme bridge theme outro", "intro theme theme bridge solo break theme theme outro"],
  swing: [0.08, 8],
  keys: { sounds: ["piano", "gm_epiano1", "gm_drawbar_organ"], grids: [["x...x...x...x..."], ["x.....x...x....."], ["x..x....x...x..."]], loud: -26, clip: 0.8 },
  riff: { sounds: ["gm_electric_guitar_clean", "gm_electric_guitar_jazz"], grids: [["....x.......x..."], ["....x..x....x..x"]], loud: -28, clip: 0.3, anchor: "g5" },
  pad: { sounds: ["gm_string_ensemble_1"], loud: -37 },
  leads: [["saxello_vib", 53, 74, -20], ["gm_brass_section", 58, 76, -20.5], ["gm_soprano_sax", 60, 78, -22], ["gm_voice_oohs", 60, 77, -21], ["gm_trombone", 50, 68, -20.5]],
  tune: { rhythms: ["x.x...x...x.....", "x..x..x.........", "..x.x.x...x.x...", "x.....x.x.x.....", "....x.x.x..x...."], plans: ["ABA.ABC.", "A.B.A.C.", "AB.CAB.D"], most: 8, slides: 0.25 },
  echo: ".room(.28).roomsize(2.8).roomlp(6000)",
  bass: { sounds: ["gm_electric_bass_finger"], figures: ["r@3 r r@4 5@2 7@2 o@2 a@2", "r@6 5@2 r@4 5@2 a@2", "r@4 ~@2 r@2 3@2 5@2 r@2 a@2"], loud: -18, more: ".lpf(1300)" },
  kits: [{ bank: "AlesisSR16", bd: 0, sd: 1, hh: 0, tb: 0 }, { bank: "LinnDrum", bd: 0, sd: 0, hh: 0, tb: 0 }],
  hits: [["bd", [["x.....x.x......."], ["x..x....x.x....."]], -17.5], ["sd", [[BACK]], -20], ["hh", [[EIGHTHS]], -29, HUMAN], ["tb", [[BACK], [EIGHTHS]], -31, ".pan(.68)"]],
});

/** The form of eight bars; the one of twelve would not fit the radio's phrases. */
export const blues = band({
  title: "Blues",
  trim: 1,
  bpm: [72, 104],
  minor: 0.3,
  fade: 4,
  major: { theme: ["I7 | V7 | IV7 | IV7 | I7 | V7 | I7 | V7", "I7 | I7 | IV7 | IV7 | I7 | V7 | I7 | V7", "I9 | IV9 | I9 | I9 | IV9 | V9 | I9 | V9"], bridge: ["IV9 | IV9 | I7 | I7 | IV9 | IV9 | II9 | V9", "IV7 | IV7 | I7 | I7 | II7 | II7 | V7 | V7"] },
  changes: { theme: ["Im7 | IVm7 | Im7 | Im7 | IVm7 | V7b13 | Im7 | V7b13", "Im7 | Im7 | IVm7 | IVm7 | bVI^7 | V7b13 | Im7 | V7b13"], bridge: ["IVm7 | IVm7 | Im7 | Im7 | bVI^7 | bVI^7 | V7b13 | V7b13"] },
  forms: ["intro theme theme solo bridge theme solo outro", "intro groove theme bridge solo solo theme outro"],
  swing: [1 / 3, 4],
  keys: { sounds: ["piano", "gm_drawbar_organ"], grids: [["x.....x........."], ["x...x.....x....."], ["....x.x.....x.x."]], loud: -26, clip: 0.7 },
  riff: { sounds: ["gm_electric_guitar_clean"], grids: [["x.x.x.x.x.x.x.x."], [BACK]], loud: -30, clip: 0.45, anchor: "e4" },
  leads: [["gm_electric_guitar_jazz", 55, 76, -18.5], ["gm_electric_guitar_clean", 55, 76, -19], ["harmonica", 58, 74, -21], ["saxello_vib", 53, 72, -20]],
  tune: { rhythms: ["x.x.x...........", "..x.x.x.x.......", "x...x.x.x.......", "......x.x.x.x...", "x.x...x........."], plans: ["AB..AC..", "A.A.B.C.", "AB.CAB.D"], most: 8, slides: 0.35 },
  echo: ".room(.26).roomsize(2.4).roomlp(5500)",
  bass: { sounds: ["gm_acoustic_bass", "gm_electric_bass_finger"], loud: -18.5, more: ".lpf(1500)" },
  kits: [{ bank: "AlesisSR16", bd: 0, sd: 1, rd: 0 }, { bank: "RolandR8", bd: 0, sd: 0, rd: 1 }],
  hits: [["bd", [["x.......x......."], ["x.......x.x....."]], -19], ["sd", [[BACK]], -21], ["rd", [["x...x.x.x...x.x."], [EIGHTHS]], -27.5, HUMAN]],
});

export const hiphop = band({
  title: "Hip-hop",
  trim: -0.5,
  bpm: [84, 96],
  minor: 0.85,
  fade: 4,
  changes: { theme: ["Im9 | bVI^9", "Im9 | IVm9", "Im9 | bVII13 | bVI^9 | V7b13", "IVm9 | Im9 | bVI^9 | V7b13"], bridge: ["bVI^9 | bVII13 | Im9 | Im9", "IVm9 | V7b13 | Im9 | bIII^9"] },
  major: { theme: ["IIm9 | V13", "I^9 | VIm9", "IV^9 | III7b13 | VIm9 | I9"], bridge: ["IVm9 | bVII13 | I^9 | I^9", "IIIm7 | VIm9 | IIm9 | V13"] },
  forms: ["intro groove theme groove bridge theme break solo theme outro", "groove theme theme bridge groove solo break theme outro"],
  swing: [0.24, 8],
  keys: { sounds: ["piano", "gm_epiano1", "fmpiano", "gm_electric_guitar_jazz"], grids: [["x.........x.....", "x..............."], ["x..x............", "..x...x........."], ["x.....x...x....."]], loud: -25, clip: 0.85, more: ".lpf(3200)" },
  leads: [["gm_vibraphone", 53, 72, -22], ["gm_flute", 65, 81, -23], ["gm_muted_trumpet", 60, 77, -23], ["gm_soprano_sax", 60, 77, -24]],
  tune: { rhythms: ["x..x..x.........", "..x.xx..x.......", "x.....x..x......", "......x.x..x....", "x.x..x.........."], plans: ["A.A.B.A.", "A.B.A.C.", "AB..AC.."], most: 6, slides: 0.15 },
  echo: ".room(.25).roomsize(2.6).roomlp(4500).delay(.18).delayfeedback(.3)",
  bass: { sounds: ["gm_acoustic_bass", "gm_electric_bass_finger", "sine"], figures: ["r@3 r@3 ~@2 r@2 5@2 7@2 a@2", "r@6 ~ r r@4 5@2 a@2", "r@7 o r@4 ~@2 a@2"], loud: -17.5, more: ".lpf(700)" },
  kits: [{ bank: "EmuSP12", bd: 4, sd: 1, hh: 0, oh: 0 }, { bank: "AkaiMPC60", bd: 0, sd: 2, hh: 0, oh: 0 }, { bank: "MPC1000", bd: 3, sd: 3, hh: 0, oh: 0 }],
  hits: [["bd", [["x.x....x..x.....", "x.x....x..xx...."], ["x..x...x..x....."], ["x......xx.x....."]], -16.5], ["sd", [[BACK]], -18.5], ["hh", [[EIGHTHS], ["x.x.x.xxx.x.x.x."]], -28, HUMAN], ["oh", [["................", "......x........."]], -29, ".clip(.5)"]],
  pump: 0.3,
});

export const afrobeat = band({
  title: "Afrobeat",
  bpm: [102, 116],
  minor: 0.85,
  fade: 4,
  changes: { theme: ["Im9 | Im9 | IV9 | IV9", "Im7 | bVII13", "Im9 | IVm9 | bVII13 | Im9"], bridge: ["IVm9 | IVm9 | Im9 | Im9", "bVI^9 | bVII13 | Im9 | Im9"] },
  major: { theme: ["I9 | IV9", "I | IV | V | IV"], bridge: ["IIm7 | IIm7 | IV | V", "IV9 | IV9 | I9 | I9"] },
  forms: ["intro groove theme groove solo bridge theme break groove theme outro", "groove theme solo bridge groove theme break solo theme groove outro"],
  keys: { sounds: ["gm_drawbar_organ", "gm_percussive_organ", "gm_epiano1"], grids: [["..x..x....x..x.."], ["...x..x...x..x.."], ["x..x....x..x...."]], loud: -27, clip: 0.45 },
  riff: { sounds: ["gm_electric_guitar_muted", "gm_electric_guitar_clean"], grids: [["x..xx.x.x..xx.x."], ["x.xx.xx.x.xx.xx."]], loud: -27, clip: 0.3, anchor: "g5" },
  leads: [["gm_brass_section", 58, 76, -19.5], ["saxello_vib", 53, 74, -20], ["gm_trombone", 50, 68, -20], ["gm_muted_trumpet", 60, 79, -21]],
  tune: { rhythms: ["x..x..x.x.......", "..x..x.x..x.....", "x.x..x....x.x...", "......x..x.x.x..", "x..x.x..x......."], plans: ["AAB.AAC.", "A.A.B.C.", "ABAC...."], most: 4, slides: 0.12 },
  echo: ".room(.22).roomsize(2.2).roomlp(6000)",
  bass: { sounds: ["gm_electric_bass_finger"], figures: ["r@2 ~ r@2 ~ o@2 ~@2 r@2 7@2 5@2", "r@3 r@3 5@2 ~@2 7@2 r@2 5@2", "~@2 r@2 ~ r@2 ~ r@2 5@2 7@2 o@2"], loud: -17.5, more: ".lpf(1200)" },
  kits: [{ bank: "RolandR8", bd: 0, sd: 0, hh: 1, rim: 0, sh: 0 }, { bank: "AlesisSR16", bd: 0, sd: 1, hh: 0, rim: 0, sh: 0 }],
  hits: [["bd", [["x..x..x...x....."], ["x.....x.x..x...."]], -18], ["sd", [["......x......x.."], ["....x..x....x..."]], -23], ["rim", [["x..x..x...x.x..."]], -26, ".pan(.36)"], ["hh", [["x.xxx.xxx.xxx.xx"], [EIGHTHS]], -28.5, HUMAN], ["sh", [[ALL]], -31, `${HUMAN}.pan(.68)`]],
});

export const reggae = band({
  title: "Reggae",
  bpm: [70, 86],
  minor: 0.45,
  fade: 4,
  major: { theme: ["I | IV | I | V", "I | V | VIm | IV", "I | IIm7 | IIIm7 | IIm7", "I | IV"], bridge: ["VIm | IIIm7 | IV | V", "IV | V | I | VIm"] },
  changes: { theme: ["Im7 | IVm7", "Im7 | bVII | bVI^7 | bVII", "Im7 | bVI^7 | bIII | bVII"], bridge: ["IVm7 | IVm7 | Im7 | Im7", "bVI^7 | bVII | Im7 | V7b13"] },
  forms: ["intro groove theme bridge theme solo theme outro", "groove theme theme bridge solo break theme outro"],
  swing: [0.14, 8],
  keys: { sounds: ["piano", "gm_electric_guitar_clean"], grids: [["....x.......x..."], ["....x.x.....x.x."]], loud: -24.5, clip: 0.35, anchor: "a4" },
  riff: { sounds: ["gm_drawbar_organ", "gm_percussive_organ"], grids: [["..x..x..x..x..x."], ["..xx..x...xx..x."]], loud: -28, clip: 0.45, anchor: "e4" },
  leads: [["gm_brass_section", 58, 76, -21], ["gm_harmonica", 60, 79, -22], ["gm_voice_oohs", 60, 77, -21], ["gm_trombone", 50, 68, -21]],
  tune: { rhythms: ["x...x.x.x.......", "..x.x...x.x.....", "x.x.x...x.......", "....x.x.x...x...", "x.....x.x......."], plans: ["ABA.ABC.", "AB..AC..", "A.B.A.C."], most: 8, slides: 0.05 },
  echo: ".room(.28).roomsize(3).roomlp(4500).delay(.2).delayfeedback(.4)",
  bass: { sounds: ["gm_electric_bass_finger", "gm_fretless_bass"], figures: ["r@4 ~@2 r@2 3@2 5@2 r@4", "~@4 r@3 r 5@4 3@2 r@2", "r@3 3@3 5@4 ~@2 5@2 a@2"], loud: -16, more: ".lpf(600)" },
  kits: [{ bank: "LinnDrum", bd: 0, sd: 1, rim: 0, hh: 0 }, { bank: "RolandR8", bd: 0, sd: 2, rim: 0, hh: 0 }],
  hits: [["bd", [["........x......."], ["x.......x......."], [FOUR]], -16.5], ["rim", [["........x......."], ["........x.....x."]], -20], ["hh", [["x.x.x.x.x.x.x.x."], ["..x...x...x...x."]], -27, HUMAN], ["sd", [["................", "................", "................", "............x.xx"]], -22]],
});

export const techno = band({
  title: "Techno",
  bpm: [126, 136],
  minor: 1,
  fade: 8,
  changes: { theme: ["Im7 | Im7 | Im7 | Im7", "Im9 | Im9 | bVI^9 | bVI^9", "Im7 | Im7 | bVII | bVII", "Im9 | Im9 | IVm9 | IVm9"], bridge: ["bVI^9 | bVI^9 | IVm9 | IVm9", "IVm9 | IVm9 | Vm7 | Vm7"] },
  forms: ["intro groove groove theme theme break groove theme bridge theme groove outro", "intro groove theme groove break theme solo groove bridge theme groove outro"],
  keys: { sounds: ["sawtooth", "square"], grids: [["..x..x....x....."], ["x..x..x........."], ["...x......x..x.."]], loud: -28, clip: 0.4, more: ".lpf(sine.range(500, 2600).slow(16)).lpq(3)" },
  pad: { sounds: ["gm_synth_strings_1", "gm_pad_halo"], loud: -38 },
  leads: [["square", 57, 76, -25], ["sawtooth", 57, 76, -25], ["triangle", 60, 81, -23]],
  tune: { rhythms: ["x..x..x..x..x...", "..x..x....x..x..", "x.x..x.x..x.....", "x..x....x..x...."], plans: ["AAAB", "ABAB", "A.A.A.B."], most: 2, slides: 0 },
  echo: ".lpf(3000).room(.3).roomsize(4).roomlp(5000).delay(.35).delayfeedback(.5)",
  bass: { sounds: ["sawtooth", "triangle"], figures: ["~ r r r ~ r r r ~ r r r ~ r r r", "~@2 r@2 ~@2 r@2 ~@2 r@2 ~@2 o@2", "~ r r ~ r ~ r r ~ r r ~ r ~ o r"], loud: -17, more: ".lpf(300).lpenv(1.4).lpdecay(.09).lpq(3)" },
  kits: [{ bank: "RolandTR909", bd: 1, cp: 0, hh: 0, oh: 1, rd: 0 }, { bank: "RolandTR909", bd: 3, cp: 0, hh: 1, oh: 0, rim: 0 }],
  hits: [["bd", [[FOUR]], -14.5], ["cp", [[BACK], ["............x..."]], -22.5], ["oh", [["..x...x...x...x."]], -25, ".clip(.6)"], ["hh", [[ALL]], -30, HUMAN], ["rd", [[FOUR]], -30], ["rim", [["x..x..x..x..x..."]], -29, ".pan(.66)"]],
  pump: 0.6,
});

export const trance = band({
  title: "Trance",
  bpm: [132, 140],
  minor: 1,
  fade: 8,
  changes: { theme: ["Im | bVI | bIII | bVII", "Im | bVII | bVI | bVII", "bVI | bVII | Im | Im", "Im | IVm7 | bVI | bVII"], bridge: ["IVm7 | bVI | bVII | bVII", "bVI | bIII | bVII | Im"] },
  forms: ["intro groove theme theme break bridge theme theme groove break theme outro", "intro groove groove theme break bridge theme solo break theme theme outro"],
  keys: { sounds: ["sawtooth"], grids: [["x..x..x...x..x.."], ["x.xx.xx.x.xx.xx."], ["..xx..xx..xx..xx"]], loud: -26, clip: 0.55, anchor: "e5", more: ".jux(x => x.add(note(.12))).lpf(sine.range(900, 5000).slow(16))" },
  pad: { sounds: ["gm_synth_strings_1", "gm_choir_aahs", "gm_synth_strings_2"], loud: -35 },
  leads: [["sawtooth", 64, 84, -23], ["square", 64, 83, -24], ["gm_synth_strings_2", 64, 83, -23]],
  tune: { rhythms: ["x..x..x.x..x..x.", "x.....x.....x...", "x...x..x..x.x...", "x..x..x.....x..."], plans: ["ABAC", "AABC", "ABACABAD"], most: 6, slides: 0 },
  echo: ".room(.42).roomsize(5).roomlp(6500).delay(.4).delayfeedback(.45)",
  bass: { sounds: ["sawtooth"], figures: ["~@2 r@2 ~@2 r@2 ~@2 r@2 ~@2 r@2", "~ r r r ~ r r r ~ r r r ~ r r o"], loud: -16.5, more: ".lpf(420).lpenv(1.2).lpdecay(.1)" },
  kits: [{ bank: "RolandTR909", bd: 0, cp: 0, hh: 0, oh: 1 }, { bank: "RolandTR909", bd: 2, cp: 0, hh: 1, oh: 0 }],
  hits: [["bd", [[FOUR]], -14.5], ["cp", [[BACK]], -21], ["oh", [["..x...x...x...x."]], -24, ".clip(.7)"], ["hh", [[ALL]], -31, HUMAN]],
  pump: 0.7,
});

export const dnb = band({
  title: "Drum & bass",
  trim: -0.5,
  bpm: [168, 176],
  minor: 0.9,
  fade: 8,
  changes: { theme: ["Im9 | Im9 | bVI^9 | bVI^9", "Im9 | Im9 | IVm9 | bVII13", "bVI^9 | bVI^9 | Im9 | bIII^9"], bridge: ["IVm9 | IVm9 | bVI^9 | V7b13", "bIII^9 | bIII^9 | bVI^9 | bVII13"] },
  major: { theme: ["I^9 | I^9 | VIm9 | VIm9", "IV^9 | IV^9 | IIIm7 | VIm9"], bridge: ["IIm9 | IIm9 | IV^9 | V9sus"] },
  forms: ["intro intro groove theme theme groove break bridge theme solo theme groove break theme theme outro", "intro groove groove theme theme bridge break groove theme theme solo break theme groove theme outro"],
  keys: { sounds: ["gm_epiano1", "fmpiano", "piano"], grids: [["x...............", "......x........."], ["x.....x.........", "..........x....."], ["x..x............", "................"]], loud: -24, clip: 0.95 },
  pad: { sounds: ["gm_synth_strings_1", "gm_pad_halo", "gm_voice_oohs"], loud: -34 },
  leads: [["gm_flute", 65, 82, -22], ["saxello_vib", 55, 74, -21], ["gm_vibraphone", 55, 72, -21], ["gm_soprano_sax", 60, 78, -23]],
  tune: { rhythms: ["x.......x.......", "x.....x.....x...", "....x.......x...", "x...........x...", "x...x...x......."], plans: ["AB..AC..", "A.B.A.C.", "ABAC...."], most: 14, slides: 0 },
  echo: ".room(.42).roomsize(5).roomlp(6000).delay(.3).delayfeedback(.45)",
  bass: { sounds: ["sine", "triangle"], figures: ["r@6 ~@4 r@4 5@2", "r@10 ~@2 r@2 a@2", "r@3 r@7 ~@2 o@2 a@2", "r@16"], loud: -15.5, more: ".attack(.008).lpf(500)" },
  kits: [{ bank: "AkaiMPC60", bd: 0, sd: 2, hh: 0, oh: 0 }, { bank: "EmuSP12", bd: 5, sd: 2, hh: 0, oh: 0 }],
  hits: [["bd", [["x.........x.....", "x.........x....."], ["x.........x.....", "..x.......x....."]], -16], ["sd", [[BACK]], -17.5], ["sd", [[".......x.x.....x", ".......x.x......"]], -29], ["hh", [[EIGHTHS], ["x.xxx.x.x.xxx.x."]], -27, HUMAN], ["oh", [["................", "..............x."]], -29, ".clip(.5)"]],
  pump: 0.3,
});

// --- clubs -------------------------------------------------------------------

const NOTHING = "................";
const OFF = "..x...x...x...x.";
const DETUNED = ".jux(x => x.add(note(.12)))";

export const edm = band({
  title: "EDM",
  trim: -1.5,
  bpm: [126, 130],
  minor: 0.8,
  fade: 8,
  changes: { theme: ["bVI | bVII | Im | bIII", "Im | bVI | bIII | bVII", "bVI | bIII | bVII | Im", "Im | Im | bVI | bVII"], bridge: ["IVm7 | bVI | bVII | bVII", "bVI^7 | bVII | Vm7 | Im"] },
  major: { theme: ["IV | V | VIm | I", "VIm | IV | I | V", "I | V | VIm | IV"], bridge: ["IV | IV | V | V", "IIm7 | IV | VIm | V"] },
  forms: ["intro groove break theme theme bridge break theme theme groove outro", "intro groove theme break theme bridge groove break theme theme outro"],
  keys: { sounds: ["sawtooth"], grids: [["x..x..x...x..x.."], ["x..x..x..x..x.x."], ["x.....x..x..x..."]], loud: -24.5, clip: 0.75, anchor: "e5", more: `${DETUNED}.lpf(sine.range(1400, 6000).slow(16))` },
  pad: { sounds: ["gm_synth_strings_1", "gm_synth_strings_2"], loud: -35 },
  leads: [["sawtooth", 64, 84, -21.5], ["square", 64, 83, -22.5]],
  tune: { rhythms: ["x..x..x...x.x...", "x..x..x..x..x...", "x.x.x..x..x.....", "x...x..x..x.x..."], plans: ["AABC", "ABAC", "ABABACAD"], most: 4, slides: 0 },
  echo: ".room(.35).roomsize(4).roomlp(7000).delay(.25).delayfeedback(.35)",
  bass: { sounds: ["sawtooth"], figures: ["r@3 r@3 r@4 r@3 r@3", "r@2 r@2 r@2 r@2 r@2 r@2 r@2 r@2"], loud: -16, more: ".lpf(480).lpenv(1.3).lpdecay(.12)" },
  kits: [{ bank: "RolandTR909", bd: 1, cp: 0, hh: 0, oh: 1, cr: 0 }, { bank: "RolandTR909", bd: 3, cp: 0, hh: 1, oh: 0, cr: 0 }],
  hits: [["bd", [[FOUR]], -14], ["cp", [[BACK]], -20.5], ["oh", [[OFF]], -25, ".clip(.6)"], ["hh", [[ALL]], -31, HUMAN]],
  pump: 0.75,
  rise: true,
});

/** What fills the floor at a wedding: a piano, a bass between the beats, and a tune to shout. */
export const dance = band({
  title: "Dance",
  trim: -0.5,
  bpm: [122, 134],
  minor: 0.7,
  fade: 8,
  changes: { theme: ["Im | bVI | bIII | bVII", "Im | bVII | bVI | V", "Im | IVm | bVII | bIII"], bridge: ["bVI | bVII | Im | Im", "IVm | Im | bVI | V"] },
  major: { theme: ["I | V | VIm | IV", "VIm | IV | I | V"], bridge: ["IV | V | IIIm7 | VIm", "IIm7 | IIm7 | V | V"] },
  forms: ["intro groove theme theme bridge break theme solo theme groove outro", "intro theme groove theme bridge break theme theme solo theme outro"],
  keys: { sounds: ["piano"], grids: [["x..x..x...x..x.."], ["x..x...x..x..x.."], ["..x..x....x..x.."]], loud: -22.5, clip: 0.55, anchor: "e5" },
  pad: { sounds: ["gm_synth_strings_1", "gm_string_ensemble_1"], loud: -35 },
  leads: [["sawtooth", 62, 81, -22], ["gm_voice_oohs", 62, 78, -21], ["square", 62, 81, -23], ["gm_brass_section", 58, 76, -20.5]],
  tune: { rhythms: ["x.x.x..x..x.....", "x..x..x.x.......", "..x.x.x.x...x...", "x...x.x.x.x....."], plans: ["ABAC", "AABC", "ABA.ABC."], most: 6, slides: 0 },
  echo: ".room(.3).roomsize(3.5).roomlp(6500).delay(.2).delayfeedback(.35)",
  bass: { sounds: ["sawtooth", "gm_synth_bass_1"], figures: ["~@2 r@2 ~@2 r@2 ~@2 r@2 ~@2 r@2", "~@2 r@2 ~@2 o@2 ~@2 r@2 ~@2 o@2"], loud: -16, more: ".lpf(600)" },
  kits: [{ bank: "RolandTR909", bd: 0, cp: 0, sd: 0, hh: 0, oh: 0, cr: 0 }, { bank: "RolandTR707", bd: 1, cp: 0, hh: 0, oh: 0, cr: 0 }],
  hits: [["bd", [[FOUR]], -14.5], ["cp", [[BACK]], -20.5], ["oh", [[OFF]], -24, ".clip(.7)"], ["hh", [[ALL]], -31, HUMAN], ["sd", [[NOTHING, NOTHING, NOTHING, "........x.x.xxxx"]], -26]],
  pump: 0.55,
  rise: true,
});

export const techhouse = band({
  title: "Tech house",
  trim: -0.5,
  bpm: [124, 129],
  minor: 1,
  fade: 8,
  changes: { theme: ["Im7 | Im7 | Im7 | Im7", "Im9 | Im9 | IVm9 | IVm9", "Im7 | Im7 | bVII | bVII"], bridge: ["IVm9 | IVm9 | Vm7 | Vm7", "bVI^9 | bVI^9 | Im9 | Im9"] },
  forms: ["intro groove groove theme break theme groove solo bridge groove theme outro", "intro groove theme groove break groove theme bridge solo theme groove outro"],
  swing: [0.14, 8],
  keys: { sounds: ["gm_percussive_organ", "gm_epiano1", "square"], grids: [["...x......x....."], ["......x.........", "...x..x........."], ["..x..x.........."]], loud: -26, clip: 0.4 },
  leads: [["gm_marimba", 60, 77, -22], ["gm_muted_trumpet", 60, 77, -24], ["square", 57, 74, -25]],
  tune: { rhythms: ["x..x..x.........", "......x..x..x...", "x.x...x.........", "...x..x...x....."], plans: ["A...B...", "A.A.B...", "A.B.A.C."], most: 2, slides: 0.05 },
  echo: ".room(.25).roomsize(3).roomlp(5000).delay(.3).delayfeedback(.45)",
  bass: { sounds: ["triangle", "gm_synth_bass_1", "sawtooth"], figures: ["r@2 ~ r ~@2 r ~ r@2 ~ 7 ~ o ~ r", "~@2 r ~ r@2 ~ r ~@2 r ~ 7@2 o@2", "r ~ r ~@2 r ~@2 r ~ o ~ 7 ~ r@2"], loud: -14.5, more: ".lpf(520)" },
  kits: [{ bank: "RolandTR909", bd: 1, cp: 0, hh: 0, oh: 1, rim: 0, cr: 0 }, { bank: "RolandTR909", bd: 2, cp: 0, hh: 1, oh: 0, rim: 0, cr: 0 }],
  hits: [["bd", [[FOUR]], -14.5], ["cp", [[BACK]], -20.5], ["oh", [[OFF]], -24.5, ".clip(.5)"], ["hh", [[ALL]], -29, HUMAN], ["rim", [["x..x..x...x..x.."], ["..x..x..x..x..x."]], -26, `${HUMAN}.pan(.66)`]],
  pump: 0.45,
  rise: true,
});

/** An old disco record going round under a filter. */
export const frenchhouse = band({
  title: "French house",
  trim: -1,
  bpm: [118, 126],
  minor: 0.6,
  fade: 8,
  changes: { theme: ["Im9 | IVm9 | bVII13 | bIII^9", "bVI^9 | Vm7 | Im9 | Im9", "IVm9 | bVII13 | bIII^9 | bVI^9"], bridge: ["bVI^9 | bVII13 | Im9 | Im9", "IVm9 | IVm9 | Vm7 | Vm7"] },
  major: { theme: ["IV^9 | IIIm7 | IIm9 | I^9", "IIm9 | V13 | I^9 | VIm9", "IV^9 | IV^9 | IIIm7 | VIm9"], bridge: ["IIm9 | IIIm7 | IV^9 | V9sus", "VIm9 | IIIm7 | IV^9 | IV^9"] },
  forms: ["intro groove theme theme break theme bridge theme solo groove outro", "intro groove groove theme bridge break theme theme solo theme outro"],
  swing: [0.08, 8],
  keys: { sounds: ["gm_string_ensemble_1", "gm_epiano1", "gm_brass_section"], grids: [["x.x..x..x..x..x."], ["x..x..x.x..x..x."], ["xx.x..x.xx.x..x."]], loud: -23.5, clip: 0.7, anchor: "e5", more: ".lpf(sine.range(450, 5500).slow(16)).lpq(4)" },
  riff: { sounds: ["gm_electric_guitar_clean", "gm_electric_guitar_muted"], grids: [["x.xx..xx..xx.xx."], ["..xx..x...xx..x."]], loud: -28, clip: 0.3, anchor: "g5" },
  leads: [["square", 60, 79, -23.5], ["gm_voice_oohs", 62, 78, -21.5], ["sawtooth", 60, 79, -23.5]],
  tune: { rhythms: ["x..x..x.x.......", "x.x..x..x.x.....", "..x..x..x..x....", "x..x.x..x......."], plans: ["AAAB", "A.A.A.B.", "ABAC"], most: 4, slides: 0.1 },
  echo: ".lpf(3600).room(.25).roomsize(3).roomlp(5500).delay(.2).delayfeedback(.35)",
  bass: { sounds: ["gm_electric_bass_finger", "gm_slap_bass_1"], figures: ["r@2 ~ r o@2 r ~ r@2 7 o ~ 5 7@2", "r@3 r ~@2 o@2 r@2 ~ 7 o@2 a@2", "r@2 o@2 r@2 o@2 r@2 o@2 7@2 o@2"], loud: -17, more: ".lpf(1300)" },
  kits: [{ bank: "RolandTR909", bd: 0, cp: 0, hh: 0, oh: 0, cr: 0 }, { bank: "RolandTR707", bd: 0, cp: 0, hh: 0, oh: 0, cr: 0 }],
  hits: [["bd", [[FOUR]], -14.5], ["cp", [[BACK]], -21], ["oh", [[OFF]], -24.5, ".clip(.7)"], ["hh", [[ALL]], -30, HUMAN]],
  pump: 0.7,
});

export const tropical = band({
  title: "Tropical house",
  trim: -0.7,
  bpm: [100, 114],
  minor: 0.35,
  fade: 8,
  major: { theme: ["VIm | IV | I | V", "IV^7 | V | VIm7 | IIIm7", "I | IIIm7 | VIm7 | IV^7"], bridge: ["IIm7 | IV^7 | VIm7 | V", "IV^7 | IV^7 | I | V"] },
  changes: { theme: ["Im7 | bVI^7 | bIII | bVII", "bVI^7 | bVII | Im7 | Vm7"], bridge: ["IVm7 | bVI^7 | bVII | bVII", "bVI^7 | bIII | bVII | Im7"] },
  forms: ["intro groove theme bridge break theme groove theme outro", "intro theme groove bridge break theme solo theme outro"],
  keys: { sounds: ["gm_marimba", "gm_kalimba", "piano"], grids: [["x..x..x..x..x..."], ["..x...x...x...x."], ["x..x..x...x..x.."]], loud: -23.5, clip: 0.7, anchor: "e5" },
  riff: { sounds: ["gm_acoustic_guitar_nylon"], grids: [["x..x..x...x.x..."], ["..x..x..x..x...."]], loud: -26, clip: 0.6 },
  pad: { sounds: ["gm_pad_halo", "gm_voice_oohs"], loud: -36 },
  leads: [["gm_flute", 65, 84, -21], ["gm_marimba", 60, 79, -20], ["gm_soprano_sax", 60, 79, -22.5], ["gm_kalimba", 65, 84, -21]],
  tune: { rhythms: ["x..x..x.x.......", "x..x.x..x..x....", "..x.x..x..x.....", "x.x..x..x......."], plans: ["ABAC", "ABA.ABC.", "AABC"], most: 4, slides: 0.05 },
  echo: ".room(.38).roomsize(4).roomlp(6500).delay(.3).delayfeedback(.4)",
  bass: { sounds: ["sine", "triangle"], figures: ["r@3 r@3 r@2 ~@2 r@2 5@2 o@2", "r@6 r@4 5@2 r@2 a@2"], loud: -15.5, more: ".lpf(600)" },
  kits: [{ bank: "RolandTR909", bd: 0, cp: 0, hh: 0, oh: 0, rim: 0 }, { bank: "RolandR8", bd: 1, sd: 0, hh: 0, rim: 0, sh: 0 }],
  hits: [["bd", [[FOUR]], -16], ["cp", [[BACK]], -22], ["sd", [[BACK]], -24], ["rim", [["x..x..x...x.x..."]], -26, ".pan(.36)"], ["hh", [[OFF]], -26, HUMAN], ["sh", [[ALL]], -31, `${HUMAN}.pan(.66)`]],
  pump: 0.45,
});

export const garage = band({
  title: "UK garage",
  bpm: [128, 134],
  minor: 0.9,
  fade: 8,
  changes: { theme: ["Im9 | bVI^9 | IVm9 | Vm7", "Im9 | Im9 | bVI^9 | V7b13", "IVm9 | Vm7 | Im9 | bIII^9"], bridge: ["bVI^9 | bVII13 | Im9 | Im9", "IVm9 | bVII13 | bIII^9 | V7b13"] },
  major: { theme: ["IV^9 | IIIm7 | VIm9 | VIm9", "IIm9 | V13 | IIIm7 | VIm9"], bridge: ["IIm9 | IIIm7 | IV^9 | V9sus"] },
  forms: ["intro groove theme theme bridge break theme groove solo theme outro", "intro groove theme bridge theme break groove theme solo theme outro"],
  swing: [0.3, 8],
  keys: { sounds: ["gm_epiano1", "gm_drawbar_organ", "piano", "gm_percussive_organ"], grids: [["...x..x...x....."], ["x..x......x..x.."], ["..x..x.....x...."]], loud: -24, clip: 0.45 },
  pad: { sounds: ["gm_synth_strings_1", "gm_voice_oohs"], loud: -36 },
  leads: [["gm_voice_oohs", 62, 79, -20.5], ["gm_vibraphone", 55, 72, -21], ["saxello_vib", 55, 74, -21.5], ["square", 60, 77, -24]],
  tune: { rhythms: ["x..x.x..........", "...x..x.x.......", "x.x..x....x.....", "......x..x.x...."], plans: ["A.B.A.C.", "AB..AC..", "A.A.B.C."], most: 4, slides: 0.2 },
  echo: ".room(.32).roomsize(3.5).roomlp(6000).delay(.25).delayfeedback(.4)",
  bass: { sounds: ["sine", "triangle"], figures: ["r@3 ~@3 r@2 ~@2 5 ~ r ~ o@2", "~@3 r ~@2 r@3 ~ o@2 ~ 7@3", "r@2 ~@4 o ~ r@3 ~@2 7@3"], loud: -14.5, more: ".lpf(700)" },
  kits: [{ bank: "RolandTR909", bd: 0, sd: 0, cp: 0, hh: 0, oh: 0, rim: 0 }, { bank: "MPC1000", bd: 1, sd: 1, hh: 0, oh: 0 }],
  hits: [["bd", [["x.........x.....", "x..x......x....."], ["x.........x.....", "x......x..x....."]], -15], ["cp", [[BACK]], -20.5], ["sd", [[BACK]], -21], ["hh", [["x.xx..x.x.xx..x."], ["..xx..xx..xx..xx"]], -26, HUMAN], ["oh", [["..x.......x....."]], -27, ".clip(.5)"], ["rim", [[".......x..x....x"]], -27, ".pan(.66)"]],
  pump: 0.35,
});

export const futurebass = band({
  title: "Future bass",
  trim: -1.2,
  // Counted in halves, as its drums are.
  bpm: [140, 156],
  minor: 0.35,
  fade: 8,
  major: { theme: ["IV^9 | V | IIIm7 | VIm9", "IV^9 | IIIm7 | IIm9 | I^9", "IV^9 | V | VIm9 | I^9"], bridge: ["IIm9 | IIIm7 | IV^9 | V9sus", "IVm9 | IVm9 | I^9 | I^9"] },
  changes: { theme: ["bVI^9 | bVII | Im9 | bIII^9", "bVI^9 | Vm7 | Im9 | Im9"], bridge: ["IVm9 | Vm7 | bVI^9 | bVII"] },
  forms: ["intro groove break theme theme bridge groove break theme theme solo outro", "intro groove bridge break theme theme groove break theme theme outro"],
  keys: { sounds: ["sawtooth"], grids: [["x.....x...x....."], ["x..x..x........."], ["x.........x..x.."]], loud: -22.5, clip: 0.98, anchor: "e5", more: `${DETUNED}.lpf(4200).tremolosync("<4 8 6 8>").tremolodepth(.7)` },
  pad: { sounds: ["gm_choir_aahs", "gm_voice_oohs"], loud: -34 },
  leads: [["gm_music_box", 65, 86, -22], ["square", 65, 84, -23.5], ["gm_celesta", 62, 81, -22], ["gm_kalimba", 65, 84, -21]],
  tune: { rhythms: ["x..x..x...x.....", "x.x...x.x.......", "x...x.x...x.x...", "..x.x...x......."], plans: ["ABAC", "A.B.A.C.", "ABA.ABC."], most: 6, slides: 0.05 },
  echo: ".room(.45).roomsize(5).roomlp(7500).delay(.3).delayfeedback(.4)",
  bass: { sounds: ["sine"], figures: ["r@6 r@4 r@6", "r@3 r@7 5@4 a@2", "r@12 5@4"], loud: -14.5, more: ".fm(.4)" },
  kits: [{ bank: "RolandTR808", bd: 1, cp: 0, sd: 1, hh: 0, oh: 0 }, { bank: "RolandTR808", bd: 4, cp: 0, sd: 1, hh: 0, oh: 0 }],
  hits: [["bd", [["x.....x.........", "x..x......x....."], ["x.........x....."]], -15], ["cp", [["........x......."]], -18.5], ["sd", [["........x......."]], -20], ["hh", [["x.x.x.x.x.x.xxxx", EIGHTHS], ["x.xxx.x.x.x.x.xx"]], -28, HUMAN], ["oh", [["............x..."]], -28, ".clip(.5)"]],
  pump: 0.65,
  rise: true,
});

export const dubstep = band({
  title: "Dubstep",
  trim: -1.5,
  bpm: [136, 144],
  minor: 1,
  fade: 8,
  changes: { theme: ["Im | Im | bVI | bVII", "Im7 | Im7 | Im7 | Im7", "Im | bII^7 | Im | bVII"], bridge: ["bVI^9 | bVII | Im9 | Im9", "IVm9 | bVI^9 | Vm7 | V7b13"] },
  forms: ["intro groove break theme theme bridge break theme solo theme outro", "intro bridge break theme theme groove break theme theme outro"],
  keys: { sounds: ["gm_epiano1", "piano", "gm_choir_aahs"], grids: [[HELD], ["x.........x.....", HELD]], loud: -28, clip: 0.95 },
  leads: [["square", 57, 74, -23.5], ["sawtooth", 57, 74, -24], ["gm_celesta", 60, 79, -22]],
  tune: { rhythms: ["x..x............", "x.....x.x.......", "....x..x........", "x.x.x..........."], plans: ["A...B...", "A.B.A.C.", "A..BA..C"], most: 4, slides: 0.2 },
  echo: ".room(.4).roomsize(5).roomlp(5000).delay(.4).delayfeedback(.5)",
  bass: { sounds: ["sawtooth", "square"], figures: ["r@8 r@8", "r@6 r@6 o@4", "r@10 r@4 a@2"], loud: -14, more: `.lpf(520).lpq(5).lpsync("<4 6 8 3 4 12 8 6>").lpdepth(1.7)` },
  kits: [{ bank: "RolandTR909", bd: 3, sd: 0, cp: 0, hh: 0, oh: 0, cr: 0 }, { bank: "EmuSP12", bd: 5, sd: 2, hh: 0, oh: 0 }],
  hits: [["bd", [["x.........x.....", "x.....x........."], ["x..............x", "x..x............"]], -14.5], ["sd", [["........x......."]], -16.5], ["cp", [["........x......."]], -22], ["hh", [["x.x.x.x.x.x.x.x."], ["x..x..x.x..x..x."]], -27, HUMAN], ["oh", [["............x..."]], -28, ".clip(.5)"]],
  pump: 0.4,
  rise: true,
});

// --- late at night, and further out ------------------------------------------

/** Far from anything: chords that take their time, and hardly a pulse. */
export const space = band({
  title: "Space",
  trim: 1.5,
  bpm: [66, 82],
  minor: 0.5,
  fade: 8,
  major: { theme: ["I^9 | I^9 | II9 | II9", "IV^9 | IV^9 | I^9 | I^9", "I^9 | IIIm7 | IV^9 | IV^9"], bridge: ["VIm9 | VIm9 | IV^9 | IV^9", "IIm9 | IIm9 | IV^9 | V9sus"] },
  changes: { theme: ["Im9 | Im9 | bVI^9 | bVI^9", "Im9 | bII^7 | Im9 | bII^7", "bVI^9 | bIII^9 | Im9 | Im9"], bridge: ["IVm9 | IVm9 | bVI^9 | bVI^9", "bIII^9 | bIII^9 | bII^7 | bII^7"] },
  forms: ["intro theme groove bridge break theme outro", "intro groove theme break bridge theme outro"],
  keys: { sounds: ["gm_pad_halo", "gm_synth_strings_1", "gm_choir_aahs"], grids: [[HELD]], loud: -25, clip: 1, anchor: "a4", more: ".attack(.8).release(1.6).lpf(sine.range(700, 4000).slow(16))" },
  riff: { sounds: ["gm_celesta", "gm_music_box", "gm_vibraphone"], grids: [["x.....x.....x...", "....x.....x....."], ["x..x..x..x..x..x", HELD]], loud: -33, clip: 0.6, anchor: "e6", more: ".release(1)" },
  pad: { sounds: ["gm_synth_strings_2", "gm_voice_oohs"], loud: -34 },
  leads: [["gm_celesta", 62, 86, -23], ["gm_flute", 65, 84, -24], ["triangle", 62, 84, -23], ["gm_vibraphone", 57, 74, -22]],
  tune: { rhythms: ["x.......x.......", "x...........x...", "....x.......x...", "x.....x........."], plans: ["A...B...", "A.B...C.", "A..B..A."], most: 16, slides: 0 },
  echo: ".room(.6).roomsize(8).roomlp(5000).delay(.45).delayfeedback(.55)",
  bass: { sounds: ["sine", "triangle"], figures: ["r@16", "r@12 5@4", "r@10 o@6"], loud: -20, more: ".attack(.08).lpf(400)" },
  kits: [{ bank: "RolandTR808", bd: 1, rim: 0 }, { bank: "RolandTR808", bd: 4, hh: 0 }],
  hits: [["bd", [[HELD], ["x..x............", NOTHING]], -23], ["rim", [["..........x.....", "......x........."]], -34, ".pan(rand.range(.2, .8))"], ["hh", [["..x...x...x...x."]], -36, `${HUMAN}.pan(rand.range(.2, .8))`]],
});

export const spacedisco = band({
  title: "Space disco",
  trim: -1,
  bpm: [106, 118],
  minor: 0.9,
  fade: 8,
  changes: { theme: ["Im9 | Im9 | IVm9 | IVm9", "Im9 | bVII13 | bVI^9 | bVII13", "Im9 | Im9 | bIII^9 | bVI^9"], bridge: ["bVI^9 | bVI^9 | bIII^9 | bVII13", "IVm9 | Vm7 | bVI^9 | bVII13"] },
  major: { theme: ["I^9 | I^9 | IV^9 | IV^9", "IV^9 | IIIm7 | IIm9 | I^9"], bridge: ["VIm9 | VIm9 | IV^9 | V9sus"] },
  forms: ["intro groove theme theme bridge break theme solo theme outro", "intro groove theme bridge theme break groove solo theme outro"],
  keys: { sounds: ["gm_synth_strings_1", "gm_epiano1"], grids: [["x.....x.....x..."], ["x..x......x....."]], loud: -26, clip: 0.9, more: ".phaser(.3).phaserdepth(.6)" },
  riff: { sounds: ["gm_electric_guitar_muted", "gm_electric_guitar_clean"], grids: [["x.xx..x.x.xx..x."], ["..x..x....x..x.."]], loud: -29, clip: 0.3, anchor: "g5" },
  pad: { sounds: ["gm_string_ensemble_1", "gm_pad_halo"], loud: -34 },
  leads: [["sawtooth", 62, 82, -24], ["square", 62, 82, -24], ["triangle", 64, 84, -22]],
  tune: { rhythms: ["x.....x.x.......", "x...x.....x.....", "..x.x...x.......", "x.......x..x...."], plans: ["AB..AC..", "ABAC....", "A.B.A.C."], most: 10, slides: 0.2 },
  echo: ".room(.35).roomsize(4).roomlp(6000).delay(.4).delayfeedback(.5)",
  bass: { sounds: ["sawtooth", "gm_synth_bass_1"], figures: ["r@2 r o r@2 r o r@2 r o r@2 7 o", "r@2 o@2 r@2 o@2 r@2 o@2 7@2 o@2"], loud: -17, more: ".lpf(700)" },
  kits: [{ bank: "RolandTR707", bd: 0, cp: 0, hh: 0, oh: 0, rim: 0 }, { bank: "LinnDrum", bd: 0, cp: 0, hh: 0, oh: 0 }],
  hits: [["bd", [[FOUR]], -15.5], ["cp", [[BACK]], -22], ["oh", [[OFF]], -26, ".clip(.6)"], ["hh", [[ALL]], -31, HUMAN], ["rim", [["x..x..x...x.x..."]], -30, ".pan(.66)"]],
  pump: 0.4,
});

/** Chicago and New York around 1990: one piano, one organ bass, and a 909. */
export const classichouse = band({
  title: "Classic house",
  trim: -2.2,
  bpm: [119, 126],
  minor: 0.75,
  fade: 8,
  changes: { theme: ["Im7 | Im7 | IVm7 | IVm7", "Im7 | bVII | bVI^7 | bVII", "Im9 | IVm9 | Im9 | Vm7"], bridge: ["bVI^7 | bVII | Im7 | Im7", "IVm7 | IVm7 | bVI^7 | V7b13"] },
  major: { theme: ["VIm7 | IIm7 | IV^7 | V", "IV | V | VIm7 | VIm7"], bridge: ["IIm7 | IIIm7 | IV^7 | V9sus"] },
  forms: ["intro groove theme theme bridge break theme solo theme groove outro", "intro groove groove theme break theme bridge theme solo theme outro"],
  swing: [0.12, 8],
  keys: { sounds: ["piano"], grids: [["x..x..x...x.x..."], ["x..x...x..x..x.."], ["..x..x..x..x..x."]], loud: -23, clip: 0.45, anchor: "e5" },
  riff: { sounds: ["gm_drawbar_organ", "gm_percussive_organ"], grids: [["..x...x...x...x."], ["...x......x....."]], loud: -28, clip: 0.4 },
  pad: { sounds: ["gm_string_ensemble_1", "gm_synth_strings_1"], loud: -34 },
  leads: [["gm_voice_oohs", 60, 78, -20.5], ["gm_brass_section", 58, 76, -21], ["saxello_vib", 55, 74, -21], ["gm_drawbar_organ", 60, 79, -23]],
  tune: { rhythms: ["x..x..x.........", "x.x..x..x.......", "....x..x..x.....", "x..x....x..x...."], plans: ["AAAB", "A.A.A.B.", "ABA.ABC."], most: 4, slides: 0.12 },
  echo: ".room(.3).roomsize(3).roomlp(6000).delay(.18).delayfeedback(.35)",
  bass: { sounds: ["gm_percussive_organ", "gm_synth_bass_1", "triangle"], figures: ["r@2 ~ r ~@2 r ~ o@2 ~ 7 ~ r r@2", "r@3 r ~@2 5@2 ~@2 7@2 o@2 a@2", "~@2 r@2 ~ r ~@2 r@2 ~ 5 ~ 7 o@2"], loud: -15.5, more: ".lpf(800)" },
  kits: [{ bank: "RolandTR909", bd: 0, cp: 0, hh: 0, oh: 0, rim: 0 }, { bank: "RolandTR909", bd: 2, cp: 0, hh: 1, oh: 0, rim: 0 }],
  hits: [["bd", [[FOUR]], -14.5], ["cp", [[BACK]], -20], ["oh", [[OFF]], -23.5, ".clip(.7)"], ["hh", [[ALL]], -30, HUMAN], ["rim", [["...x..x....x..x."]], -28, ".pan(.64)"]],
  pump: 0.4,
});

/**
 * A diary with a beat under it: a felt piano, one line of a voice that comes
 * back over and over, and drums that shuffle like those of a garage record.
 */
export const emotional = band({
  title: "Emotional house",
  bpm: [124, 134],
  minor: 0.45,
  fade: 8,
  major: { theme: ["IV^9 | V | VIm7 | IIIm7", "VIm7 | IV^7 | I | V", "IV^9 | IV^9 | I | V9sus"], bridge: ["IIm7 | IV^7 | VIm7 | V", "IV^9 | VIm7 | V9sus | V9sus"] },
  changes: { theme: ["bVI^9 | bVII | Im7 | bIII", "Im7 | bVI^7 | bIII | bVII", "bVI^9 | bVI^9 | Im7 | Vm7"], bridge: ["IVm9 | bVI^9 | bVII | bVII", "bVI^9 | bIII^9 | IVm9 | Vm7"] },
  forms: ["intro theme groove theme break bridge theme theme groove outro", "intro groove theme bridge break theme theme solo theme outro"],
  swing: [0.22, 8],
  keys: { sounds: ["piano"], grids: [["x.....x...x....."], ["x..x......x....."], ["x.......x..x...."]], loud: -22.5, clip: 0.95, more: ".lpf(sine.range(1100, 4500).slow(16)).release(.25)" },
  riff: { sounds: ["gm_voice_oohs", "gm_choir_aahs"], grids: [["..x..x....x.x...", "..x..x..x......."], ["x.xx......x..x.."]], loud: -28, clip: 0.35, anchor: "g5", more: ".hpf(500)" },
  pad: { sounds: ["gm_synth_strings_1", "gm_string_ensemble_1"], loud: -33 },
  leads: [["gm_voice_oohs", 62, 80, -20], ["gm_music_box", 65, 84, -23], ["gm_voice_oohs", 57, 74, -20]],
  tune: { rhythms: ["x..x..x.x.......", "x.xx..x.........", "..x..x.x..x.....", "x..xx...x..x...."], plans: ["AAAB", "AAAA", "A.A.A.B."], most: 4, slides: 0.25 },
  echo: ".room(.42).roomsize(5).roomlp(6000).delay(.3).delayfeedback(.45)",
  bass: { sounds: ["sine", "triangle"], figures: ["r@6 r@4 ~@2 r@2 a@2", "r@3 ~@3 r@4 ~@2 o@2 5@2", "~@2 r@4 ~@2 r@4 ~@2 r@2"], loud: -15, more: ".lpf(600)" },
  kits: [{ bank: "RolandTR909", bd: 0, cp: 0, sd: 0, hh: 0, oh: 0, rim: 0 }, { bank: "MPC1000", bd: 3, sd: 3, hh: 0, oh: 0 }],
  hits: [["bd", [[FOUR], ["x.........x.....", "x..x......x....."], ["x...x...x..x...."]], -15.5], ["cp", [[BACK]], -21], ["sd", [["....x.......x..x"]], -23], ["hh", [["x.xx..x.x.xx.xx."], ["..xx..xx..xx..xx"]], -27.5, HUMAN], ["oh", [[OFF]], -28, ".clip(.5)"], ["rim", [[".......x..x....."]], -28, ".pan(.66)"]],
  pump: 0.65,
  rise: true,
});

export const progressive = band({
  title: "Progressive house",
  bpm: [120, 128],
  minor: 0.7,
  fade: 8,
  changes: { theme: ["Im | bVI | bIII | bVII", "Im9 | Im9 | bVI^9 | bVI^9", "bVI^9 | bVII | Im9 | Im9"], bridge: ["IVm9 | IVm9 | bVI^9 | bVII", "bVI | bVII | bIII | bIII"] },
  major: { theme: ["I | I | VIm | IV", "IV^9 | I | V | VIm"], bridge: ["IIm7 | IV | V | V", "VIm | V | IV | IV"] },
  forms: ["intro groove groove theme break bridge theme theme groove outro", "intro groove theme groove break theme theme bridge theme outro"],
  keys: { sounds: ["sawtooth"], grids: [["x..x..x..x..x.x."], ["x.xx.xx.xx.xx.x."]], loud: -26, clip: 0.6, anchor: "c5", more: `${DETUNED}.lpf(saw.range(500, 4800).slow(32))` },
  riff: { sounds: ["gm_epiano1", "piano"], grids: [["x..x..x..x..x..x"], ["..x..x..x..x..x."]], loud: -30, clip: 0.5, anchor: "g5" },
  pad: { sounds: ["gm_synth_strings_1", "gm_choir_aahs"], loud: -33 },
  leads: [["sawtooth", 62, 81, -23.5], ["triangle", 64, 84, -21.5], ["gm_voice_oohs", 62, 78, -21.5]],
  tune: { rhythms: ["x.....x.....x...", "x...x.....x.....", "x..x..x.........", "x.......x...x..."], plans: ["ABAC", "AABC", "AB..AC.."], most: 10, slides: 0 },
  echo: ".room(.42).roomsize(5).roomlp(6500).delay(.35).delayfeedback(.5)",
  bass: { sounds: ["sawtooth"], figures: ["~@2 r@2 ~@2 r@2 ~@2 r@2 ~@2 r@2", "r@3 r@3 r@2 r@3 r@3 o@2"], loud: -16.5, more: ".lpf(450).lpenv(1.1).lpdecay(.12)" },
  kits: [{ bank: "RolandTR909", bd: 1, cp: 0, hh: 0, oh: 1, cr: 0 }, { bank: "RolandTR909", bd: 0, cp: 0, hh: 1, oh: 0, cr: 0 }],
  hits: [["bd", [[FOUR]], -14.5], ["cp", [[BACK]], -22], ["oh", [[OFF]], -25.5, ".clip(.6)"], ["hh", [[ALL]], -31, HUMAN]],
  pump: 0.65,
  rise: true,
});

export const melodictechno = band({
  title: "Melodic techno",
  bpm: [120, 126],
  minor: 1,
  fade: 8,
  changes: { theme: ["Im | Im | bVI | bVI", "Im9 | Im9 | bIII^9 | bVII", "Im | bVI | IVm7 | IVm7"], bridge: ["IVm7 | IVm7 | bVI | Vm7", "bVI^9 | bVII | Im9 | Im9"] },
  forms: ["intro groove theme theme break bridge theme theme groove outro", "intro groove groove theme break theme bridge theme solo outro"],
  keys: { sounds: ["sawtooth", "square"], grids: [["x..x..x..x..x..."], ["x.x..x.x..x.x..x"], ["..x.x..x..x.x..x"]], loud: -27, clip: 0.45, anchor: "a4", more: ".lpf(sine.range(450, 3400).slow(32)).lpq(5)" },
  pad: { sounds: ["gm_choir_aahs", "gm_synth_strings_1", "gm_pad_halo"], loud: -32.5 },
  leads: [["sawtooth", 57, 77, -24], ["triangle", 60, 81, -22], ["gm_synth_strings_2", 60, 79, -23]],
  tune: { rhythms: ["x.....x.....x...", "x..x..x..x......", "x.......x.....x.", "..x...x...x....."], plans: ["AAAB", "ABAC", "A.B.A.C."], most: 10, slides: 0 },
  echo: ".lpf(3600).room(.5).roomsize(6).roomlp(5000).delay(.42).delayfeedback(.55)",
  bass: { sounds: ["sawtooth"], figures: ["~ r r r ~ r r r ~ r r r ~ r r r", "~@2 r r ~@2 r r ~@2 r r ~@2 o r"], loud: -16.5, more: ".lpf(320).lpenv(1.5).lpdecay(.1).lpq(2)" },
  kits: [{ bank: "RolandTR909", bd: 3, cp: 0, hh: 1, oh: 1, rim: 0, cr: 0 }, { bank: "RolandTR909", bd: 1, cp: 0, hh: 0, oh: 0, rim: 0, cr: 0 }],
  hits: [["bd", [[FOUR]], -14.5], ["cp", [["............x..."], [BACK]], -24], ["oh", [[OFF]], -26, ".clip(.5)"], ["hh", [[ALL]], -31, HUMAN], ["rim", [["...x..x..x....x."]], -30, ".pan(.66)"]],
  pump: 0.6,
  rise: true,
});

export const afrohouse = band({
  title: "Afro house",
  trim: -0.5,
  bpm: [118, 124],
  minor: 1,
  fade: 8,
  changes: { theme: ["Im9 | Im9 | IVm9 | IVm9", "Im9 | Im9 | bVI^9 | Vm7", "Im7 | bVII | Im7 | bVII"], bridge: ["bVI^9 | bVI^9 | Im9 | Im9", "IVm9 | Vm7 | Im9 | Im9"] },
  forms: ["intro groove theme groove break theme bridge theme solo groove outro", "intro groove groove theme bridge break theme groove solo theme outro"],
  swing: [0.08, 8],
  keys: { sounds: ["gm_marimba", "gm_kalimba", "gm_epiano1"], grids: [["x..x..x...x..x.."], ["..x..x..x..x...."], ["x.x..x....x.x..."]], loud: -25, clip: 0.6, anchor: "e5" },
  pad: { sounds: ["gm_choir_aahs", "gm_voice_oohs", "gm_synth_strings_1"], loud: -33.5 },
  leads: [["gm_flute", 62, 81, -22], ["gm_voice_oohs", 57, 74, -21], ["gm_kalimba", 62, 81, -21.5], ["gm_marimba", 57, 76, -21.5]],
  tune: { rhythms: ["x..x..x.........", "..x..x.x........", "x.x..x..x.......", "......x..x..x..."], plans: ["A.A.B...", "A.B.A.C.", "AB..AB.."], most: 6, slides: 0.12 },
  echo: ".room(.4).roomsize(5).roomlp(5500).delay(.3).delayfeedback(.45)",
  bass: { sounds: ["sine", "triangle"], figures: ["r@3 ~@3 r@2 ~@2 r@2 ~ 5 7@2", "~@2 r@4 ~@2 r@2 ~ r ~@2 o@2", "r@6 ~@2 5@2 ~ r@3 a@2"], loud: -15, more: ".fm(.5).lpf(700)" },
  kits: [{ bank: "RolandR8", bd: 0, sd: 0, hh: 0, oh: 0, rim: 0, sh: 0 }, { bank: "RolandR8", bd: 1, sd: 2, hh: 1, rim: 0, sh: 0 }],
  hits: [["bd", [[FOUR]], -15], ["rim", [["x..x..x...x.x..."], ["..x..x..x..x..x."]], -24, ".pan(.36)"], ["sd", [["......x..x....x."]], -28, ".pan(.62)"], ["sh", [[ALL]], -29, `${HUMAN}.pan(.66)`], ["hh", [[OFF]], -26, HUMAN], ["oh", [[NOTHING, "..............x."]], -29, ".clip(.5)"]],
  pump: 0.4,
});

/** The log drum is the bass and the tune at once; the kick mostly stays out of its way. */
export const amapiano = band({
  title: "Amapiano",
  bpm: [110, 115],
  minor: 0.8,
  fade: 8,
  changes: { theme: ["Im9 | IVm9 | bVII13 | bIII^9", "Im9 | Im9 | bVI^9 | V7b13", "IVm9 | Vm7 | Im9 | Im9"], bridge: ["bVI^9 | bVII13 | Im9 | Im9", "IVm9 | bVII13 | bIII^9 | V7b13"] },
  major: { theme: ["IIm9 | V13 | I^9 | VIm9", "IV^9 | IIIm7 | IIm9 | I^9"], bridge: ["IV^9 | V9sus | IIIm7 | VIm9"] },
  forms: ["intro groove theme theme bridge break groove theme solo outro", "intro groove theme bridge theme break theme solo groove outro"],
  swing: [0.12, 8],
  keys: { sounds: ["piano", "gm_epiano1", "fmpiano"], grids: [["x..x......x....."], ["..x...x..x......"], ["x.....x..x......"]], loud: -24, clip: 0.75 },
  pad: { sounds: ["gm_synth_strings_1", "gm_voice_oohs"], loud: -34 },
  leads: [["gm_flute", 65, 82, -23], ["gm_voice_oohs", 60, 77, -21], ["saxello_vib", 55, 74, -22], ["gm_muted_trumpet", 60, 77, -23]],
  tune: { rhythms: ["x..x..x.........", "....x..x.x......", "x.x...x.........", "..x..x....x....."], plans: ["A...B...", "A.B.A.C.", "AB..AC.."], most: 6, slides: 0.15 },
  echo: ".room(.35).roomsize(4).roomlp(5500).delay(.22).delayfeedback(.4)",
  bass: { sounds: ["sine"], figures: ["~@3 r ~@2 r@2 ~ r r o ~ 7 r@2", "r@3 ~@3 r ~ r@2 o r ~@2 7 5", "~@2 r@2 ~ r ~@2 o r ~ r ~@2 5 r"], loud: -13.5, more: ".fm(1.8).fmdecay(.07).fmsustain(.05).penv(7).pdecay(.035).decay(.4).sustain(.25)" },
  kits: [{ bank: "RolandR8", bd: 0, sd: 0, hh: 0, rim: 0, sh: 0 }, { bank: "RolandTR909", bd: 0, cp: 0, hh: 0, oh: 0, rim: 0 }],
  hits: [["bd", [[FOUR], ["x.......x......."], ["x...x...x......."]], -17], ["sd", [["......x.....x..."]], -26], ["cp", [["....x......x...."]], -25], ["rim", [["...x..x...x..x.."], ["x..x..x....x.x.."]], -25, ".pan(.36)"], ["sh", [[ALL]], -27, `${HUMAN}.pan(.62)`], ["hh", [["..x...x...x...x."], [ALL]], -28, HUMAN]],
  pump: 0.25,
});

// --- broken beats, hard floors and loud cars -----------------------------------

/** One machine makes the whole song: its bass never stops, and somebody keeps turning the filter. */
export const acidhouse = band({
  title: "Acid house",
  bpm: [120, 128],
  minor: 1,
  fade: 8,
  changes: { theme: ["Im7 | Im7 | Im7 | Im7", "Im7 | Im7 | bVII | bVII", "Im7 | Im7 | IVm7 | IVm7"], bridge: ["bVI^7 | bVI^7 | Im7 | Im7", "IVm7 | IVm7 | Vm7 | Vm7"] },
  forms: ["intro groove theme groove break theme bridge groove solo groove outro", "intro groove groove theme break groove theme solo bridge groove outro"],
  swing: [0.1, 8],
  keys: { sounds: ["gm_drawbar_organ", "gm_synth_strings_1"], grids: [["......x.........", "..........x....."], ["x..x............", "......x........."], ["..........x..x..", "..x............."]], loud: -27, clip: 0.4 },
  leads: [["square", 57, 74, -25.5], ["gm_voice_oohs", 60, 76, -23], ["gm_percussive_organ", 60, 77, -23]],
  tune: { rhythms: ["x..x..x.........", "......x..x......", "x.x...x..x......", "..x..x....x....."], plans: ["A...B...", "A.A.B...", "AAAB...."], most: 2, slides: 0 },
  echo: ".room(.3).roomsize(3).roomlp(5000).delay(.35).delayfeedback(.5)",
  bass: { sounds: ["sawtooth", "square"], figures: ["r r o r ~ r 7 r r o ~ r 5 r o 7", "r ~ r o r r ~ 7 r ~ o r 3 r r o", "r r ~ r o ~ r r 7 r ~ o r r 5 ~"], loud: -17, more: ".lpf(sine.range(220, 1300).slow(16)).lpenv(2.4).lpdecay(.11).lpsustain(.1).lpq(9)" },
  kits: [{ bank: "RolandTR909", bd: 0, cp: 0, hh: 0, oh: 0, rim: 0, cr: 0 }, { bank: "RolandTR707", bd: 0, cp: 0, hh: 0, oh: 0, rim: 0, cr: 0 }],
  hits: [["bd", [[FOUR]], -14.5], ["cp", [[BACK]], -21], ["oh", [[OFF]], -25, ".clip(.6)"], ["hh", [[ALL]], -30, HUMAN], ["rim", [["..x..x....x..x.."]], -29, ".pan(.64)"]],
  pump: 0.35,
  rise: true,
});

/** Robots in the street: an 808 that never plays four in a row. */
export const electro = band({
  title: "Electro",
  bpm: [112, 128],
  minor: 1,
  fade: 8,
  changes: { theme: ["Im | Im | bVI | bVII", "Im7 | Im7 | Im7 | bVII", "Im | bII^7 | Im | bVII"], bridge: ["IVm7 | IVm7 | bVI | bVII", "bVI^7 | bVI^7 | Vm7 | Vm7"] },
  forms: ["intro groove theme theme bridge groove break theme solo theme outro", "intro groove theme bridge theme break groove theme solo groove outro"],
  keys: { sounds: ["gm_synth_strings_1", "gm_choir_aahs"], grids: [[HELD], ["x.....x.........", HELD]], loud: -28, clip: 0.9 },
  riff: { sounds: ["square", "sawtooth"], grids: [["x..x..x...x.x..."], ["..x.x..x..x....."]], loud: -30, clip: 0.3, anchor: "g5", more: ".lpf(2400)" },
  leads: [["square", 57, 76, -24], ["sawtooth", 57, 76, -24], ["triangle", 62, 81, -22]],
  tune: { rhythms: ["x.x.x..x..x.....", "x..x..x.x.x.....", "x.x..x.x........", "..x.x.x...x.x..."], plans: ["AAAB", "ABAC", "A.A.A.B."], most: 3, slides: 0 },
  echo: ".room(.28).roomsize(3).roomlp(6000).delay(.3).delayfeedback(.4)",
  bass: { sounds: ["sawtooth", "square"], figures: ["r@2 r ~ o ~ r@2 ~ r 7@2 o ~ r@2", "r ~ r r ~@2 o@2 r ~ r ~ 7@2 5@2", "r@3 r@3 o@2 ~@2 r@2 7@2 o@2"], loud: -16.5, more: ".lpf(520).lpenv(1.8).lpdecay(.1).lpq(3)" },
  kits: [{ bank: "RolandTR808", bd: 1, sd: 1, cp: 0, hh: 0, oh: 0, rim: 0 }, { bank: "RolandTR808", bd: 4, sd: 1, cp: 0, hh: 0, oh: 0, rim: 0 }],
  hits: [["bd", [["x.....x...x....."], ["x.....x...x.....", "x..x..x...x....."], ["x.........x..x.."]], -14.5], ["sd", [[BACK]], -18], ["cp", [[NOTHING, "....x.......x.x."]], -22], ["hh", [[ALL], ["x.xxx.xxx.xxx.xx"]], -27, HUMAN], ["oh", [["......x.......x."]], -28, ".clip(.5)"], ["rim", [["...x..x..x..x..."]], -29, ".pan(.66)"]],
  pump: 0.3,
});

/** Big beats for big rooms: a drummer in a sampler, with a bass that has been stepped on. */
export const breakbeat = band({
  title: "Breakbeat",
  trim: -2.4,
  bpm: [124, 136],
  minor: 0.85,
  fade: 8,
  changes: { theme: ["Im7 | Im7 | bVII | IV", "Im9 | Im9 | bIII^9 | bVII", "Im7 | Im7 | IVm7 | bVII"], bridge: ["bVI^9 | bVII | Im9 | Im9", "IVm9 | IVm9 | bVI^9 | V7b13"] },
  major: { theme: ["I9 | I9 | IV9 | IV9", "I | bVII | IV | I"], bridge: ["VIm7 | IV | I | V", "IV9 | IV9 | I9 | I9"] },
  forms: ["intro groove theme theme bridge break groove theme solo theme outro", "intro groove groove theme break theme bridge solo groove theme outro"],
  swing: [0.1, 8],
  keys: { sounds: ["gm_drawbar_organ", "piano", "gm_epiano1"], grids: [["x..x..x........."], ["x.....x..x......"], ["..x..x....x....."]], loud: -24, clip: 0.55 },
  riff: { sounds: ["gm_electric_guitar_clean", "gm_electric_guitar_muted"], grids: [["x.xx..x...xx.x.."], ["....x..x....x..."]], loud: -28, clip: 0.3, anchor: "g5" },
  pad: { sounds: ["gm_synth_strings_1", "gm_string_ensemble_1"], loud: -35 },
  leads: [["gm_brass_section", 58, 76, -20.5], ["sawtooth", 57, 76, -24], ["gm_voice_oohs", 60, 77, -21], ["gm_electric_guitar_jazz", 55, 76, -20]],
  tune: { rhythms: ["x..x..x.x.......", "x.x..x..x.......", "..x.x..x..x.....", "x...x.xx........"], plans: ["AAAB", "A.A.B.C.", "ABAC"], most: 4, slides: 0.15 },
  echo: ".room(.28).roomsize(3).roomlp(6000).delay(.2).delayfeedback(.35)",
  bass: { sounds: ["sawtooth", "gm_synth_bass_1"], figures: ["r@3 r ~@2 r@2 ~@2 7@2 o@2 7@2", "r@2 ~ r r@2 ~ o ~@2 r@2 3@2 5@2", "r@4 ~@2 r r ~ o@3 7@2 5@2"], loud: -16, more: ".lpf(650).lpenv(1).lpdecay(.15).lpq(3)" },
  kits: [{ bank: "EmuSP12", bd: 5, sd: 2, hh: 0, oh: 0 }, { bank: "AkaiMPC60", bd: 0, sd: 2, hh: 0, oh: 0 }],
  hits: [["bd", [["x.x.......xx....", "x.x.......x..x.."], ["x..x......x.....", "x..x..x...x....."]], -15], ["sd", [[BACK]], -16.5], ["sd", [[".......x.x.....x", ".......x.x..x..."]], -28], ["hh", [[EIGHTHS], ["x.x.x.xxx.x.x.x."]], -26, HUMAN], ["oh", [["......x.........", "..............x."]], -28, ".clip(.5)"]],
  pump: 0.3,
  rise: true,
});

/** A break cut into pieces and played too fast, over a bass at half the speed. */
export const jungle = band({
  title: "Jungle",
  trim: -2.3,
  bpm: [160, 170],
  minor: 0.95,
  fade: 8,
  changes: { theme: ["Im9 | Im9 | IVm9 | IVm9", "Im9 | Im9 | bVI^9 | V7b13", "Im7 | Im7 | bVII | bVII"], bridge: ["bVI^9 | bVI^9 | Im9 | Im9", "IVm9 | IVm9 | bIII^9 | bVII13"] },
  major: { theme: ["I^9 | I^9 | IIm9 | IIm9", "IV^9 | IV^9 | I^9 | I^9"], bridge: ["VIm9 | VIm9 | IV^9 | V9sus"] },
  forms: ["intro groove groove theme theme break bridge theme solo groove theme break theme outro", "intro intro groove theme theme bridge break groove theme theme solo break theme outro"],
  keys: { sounds: ["gm_epiano1", "gm_synth_strings_1", "piano"], grids: [[HELD, "..........x....."], ["x..x............", "..........x....."], ["x.....x.........", "....x..........."]], loud: -25, clip: 0.85 },
  pad: { sounds: ["gm_pad_halo", "gm_synth_strings_1", "gm_choir_aahs"], loud: -33 },
  leads: [["gm_voice_oohs", 60, 78, -21], ["gm_flute", 65, 82, -22], ["gm_vibraphone", 55, 72, -21], ["gm_soprano_sax", 60, 78, -23]],
  tune: { rhythms: ["x.....x...x.....", "x...x.......x...", "....x.....x.....", "x.........x..x.."], plans: ["A...B...", "AB..AC..", "A.B...C."], most: 10, slides: 0.1 },
  echo: ".room(.42).roomsize(5).roomlp(5000).delay(.38).delayfeedback(.5)",
  bass: { sounds: ["sine"], figures: ["r@6 ~@2 r@4 ~@2 5@2", "r@3 r@5 ~@4 7@2 o@2", "r@10 ~@2 3@2 a@2"], loud: -14, more: ".fm(.35).lpf(450)" },
  kits: [{ bank: "EmuSP12", bd: 4, sd: 1, hh: 0, oh: 0, rim: 0 }, { bank: "AkaiMPC60", bd: 0, sd: 2, hh: 0, oh: 0, rim: 0 }],
  hits: [["bd", [["x.x.......xx....", "x.x.......x....."], ["x.x.......xx....", "..x.......x..x.."]], -16.5], ["sd", [["....x.......x...", "....x.......x...", "....x.......x...", "....x.....x....."], ["....x.......x...", "....x.....x...xx"]], -17], ["sd", [[".......x.x.....x", ".......x.x..x.x."]], -24], ["hh", [[EIGHTHS]], -26, HUMAN], ["oh", [["................", "..........x....."]], -27, ".clip(.5)"], ["rim", [[NOTHING, "...x..x........."]], -29, ".pan(.66)"]],
  pump: 0.2,
});

/** The kick is stepped on until it has a note of its own; the bass fills what is left. */
export const hardstyle = band({
  title: "Hardstyle",
  trim: -2.5,
  bpm: [148, 156],
  minor: 1,
  fade: 8,
  changes: { theme: ["Im | bVI | bIII | bVII", "bVI | bVII | Im | Im", "Im | bVII | bVI | V"], bridge: ["IVm | bVI | bVII | bVII", "bVI | bIII | bVII | V"] },
  forms: ["intro groove bridge break theme theme groove break theme theme groove outro", "intro groove theme break bridge theme theme groove break theme theme outro"],
  keys: { sounds: ["sawtooth"], grids: [["x.....x.....x..."], ["x..x..x...x.x..."]], loud: -26, clip: 0.8, anchor: "e5", more: `${DETUNED}.lpf(5000)` },
  pad: { sounds: ["gm_synth_strings_1", "gm_choir_aahs"], loud: -33 },
  leads: [["sawtooth", 64, 84, -20.5], ["square", 64, 83, -22]],
  tune: { rhythms: ["x..x..x.x...x...", "x...x..x..x.x...", "x.x.x...x.x.x...", "x..x..x..x..x.x."], plans: ["ABAC", "AABC", "ABACABAD"], most: 6, slides: 0 },
  echo: ".room(.4).roomsize(5).roomlp(7000).delay(.3).delayfeedback(.4)",
  bass: { sounds: ["sawtooth"], figures: ["~@2 r@2 ~@2 r@2 ~@2 r@2 ~@2 r@2", "~ r r r ~ r r r ~ r r r ~ r r r"], loud: -17, more: ".fm(.8).fmh(1).lpf(700)" },
  kits: [{ bank: "RolandTR909", bd: 1, cp: 0, hh: 0, oh: 1, cr: 0 }, { bank: "RolandTR909", bd: 3, cp: 0, hh: 1, oh: 0, cr: 0 }],
  hits: [["bd", [[FOUR]], -14.5], ["cp", [[BACK]], -21], ["oh", [[OFF]], -24.5, ".clip(.6)"], ["hh", [[ALL]], -32, HUMAN]],
  thump: -17,
  pump: 0.75,
  rise: true,
});

/** Five kicks to the bar, the last three in a hurry. */
export const jerseyclub = band({
  title: "Jersey club",
  trim: -0.6,
  bpm: [132, 142],
  minor: 0.6,
  fade: 8,
  changes: { theme: ["bVI^9 | Vm7 | Im9 | Im9", "Im9 | bVI^9 | bIII^9 | bVII", "IVm9 | Vm7 | bVI^9 | Im9"], bridge: ["IVm9 | bVII13 | bIII^9 | bVI^9", "bVI^9 | bVII | Im9 | Im9"] },
  major: { theme: ["IV^9 | IIIm7 | VIm9 | VIm9", "IV^9 | V | IIIm7 | VIm9"], bridge: ["IIm9 | IIIm7 | IV^9 | V9sus", "IIm9 | V13 | I^9 | VIm9"] },
  forms: ["intro groove theme theme bridge break theme groove solo theme outro", "intro theme groove theme break bridge theme theme groove outro"],
  keys: { sounds: ["gm_epiano1", "sawtooth", "piano"], grids: [["x..x..x...x....."], ["x.....x..x......"], ["..x..x..x......."]], loud: -24.5, clip: 0.7, more: ".lpf(3800)" },
  riff: { sounds: ["gm_voice_oohs", "gm_choir_aahs"], grids: [["..x.x.....x.x..."], ["x.x.x.......x.x."]], loud: -28, clip: 0.3, anchor: "g5", more: ".hpf(500)" },
  leads: [["gm_voice_oohs", 62, 80, -20.5], ["gm_music_box", 65, 84, -23], ["square", 62, 81, -24], ["gm_kalimba", 65, 84, -21.5]],
  tune: { rhythms: ["x.x.x..x........", "x..x..x.x.x.....", "..x.x.x...x.....", "x.x..x..x......."], plans: ["AAAB", "A.A.A.B.", "ABAC"], most: 4, slides: 0.15 },
  echo: ".room(.32).roomsize(3.5).roomlp(6500).delay(.22).delayfeedback(.35)",
  bass: { sounds: ["sine"], figures: ["r@4 r@4 r@3 r@3 r@2", "r@8 r@3 r@3 o@2"], loud: -15, more: ".fm(.4).lpf(600)" },
  kits: [{ bank: "RolandTR909", bd: 0, cp: 0, sd: 0, hh: 0, oh: 0, rim: 0 }, { bank: "RolandTR808", bd: 1, cp: 0, sd: 1, hh: 0, oh: 0, rim: 0 }],
  hits: [["bd", [["x...x...x..x..x."]], -15], ["cp", [[BACK]], -20], ["sd", [[NOTHING, NOTHING, NOTHING, "........x.x.xxxx"]], -25], ["hh", [[OFF], [EIGHTHS]], -27, HUMAN], ["rim", [["..x..x.x..x..x.."], ["x..x.x..x..x.x.."]], -25, ".pan(.64)"]],
  pump: 0.5,
  rise: true,
});

/** Hi-hats that now and then burst into a roll. */
export const ROLLS = `.ply("<1 [1 2] 1 [1 1 1 3] 1 [1 1 2 1] [1 1 1 2] [1 1 1 4]>")`;

export const trap = band({
  title: "Trap",
  trim: -1.9,
  // Counted in halves, as its drums are.
  bpm: [132, 150],
  minor: 1,
  fade: 8,
  changes: { theme: ["Im | Im | bVI | V", "Im9 | Im9 | bVI^9 | bVI^9", "Im | bII^7 | Im | bII^7"], bridge: ["IVm9 | IVm9 | bVI^9 | V7b13", "bVI^9 | bVII | Im9 | Im9"] },
  forms: ["intro groove theme theme bridge theme break theme solo groove outro", "intro theme groove theme bridge break theme theme solo theme outro"],
  keys: { sounds: ["piano", "gm_epiano1", "gm_music_box", "gm_electric_guitar_clean"], grids: [["x.....x.....x...", "x.....x........."], ["x..x..x...x....."], [HELD]], loud: -25.5, clip: 0.85, more: ".lpf(3600)" },
  pad: { sounds: ["gm_choir_aahs", "gm_string_ensemble_1"], loud: -34 },
  leads: [["gm_celesta", 62, 81, -22.5], ["gm_flute", 65, 82, -22.5], ["gm_music_box", 65, 84, -23], ["gm_brass_section", 58, 74, -21]],
  tune: { rhythms: ["x..x..x...x.....", "x..x..x.........", "x...x..x..x.x...", "..x..x..x......."], plans: ["AAAB", "ABAC", "A.A.B.A."], most: 6, slides: 0.12 },
  echo: ".room(.38).roomsize(4.5).roomlp(5500).delay(.25).delayfeedback(.4)",
  bass: { sounds: ["sine"], figures: ["r@6 r@4 ~@2 r@4", "r@3 r@7 ~@2 o@2 r@2", "r@11 r@3 a@2"], loud: -13.5, more: ".penv(10).pdecay(.04).fm(.6).fmh(1)" },
  kits: [{ bank: "RolandTR808", bd: 1, cp: 0, sd: 1, hh: 0, oh: 0, rim: 0 }],
  hits: [["bd", [["x.....x.........", "x..x......x....."], ["x.........x.....", "x.x.......x..x.."]], -15.5], ["cp", [["........x......."]], -17.5], ["sd", [["........x......."]], -21], ["hh", [[EIGHTHS]], -26, `${HUMAN}${ROLLS}`], ["oh", [[NOTHING, "............x..."]], -28, ".clip(.5)"], ["rim", [[NOTHING, "...x..x........."]], -29, ".pan(.66)"]],
  pump: 0.25,
});

/** A cowbell has the tune, and everything else is too loud on purpose. */
export const phonk = band({
  title: "Phonk",
  trim: -3.5,
  bpm: [128, 146],
  minor: 1,
  fade: 8,
  changes: { theme: ["Im | Im | bVI | bVII", "Im | Im | bII^7 | bII^7", "Im | bIII | bVII | bVI"], bridge: ["bVI | bVI | V | V", "IVm | IVm | Im | V"] },
  forms: ["intro groove theme theme bridge break theme theme groove outro", "intro theme theme groove break theme bridge theme solo theme outro"],
  keys: { sounds: ["gm_choir_aahs", "gm_string_ensemble_1"], grids: [[HELD], ["x.........x....."]], loud: -29, clip: 0.9, more: ".lpf(2200)" },
  leads: [["square", 62, 81, -16.5]],
  tune: { rhythms: ["x..x..x.x.x.x...", "x.x..x..x.x.....", "x..x..x..x..x.x.", "x.x.x..x..x.x..."], plans: ["AAAB", "ABAB", "AABC"], most: 2, slides: 0.1 },
  // Struck, and with overtones that fit nothing: that is what makes a square a cowbell.
  echo: ".fm(1.2).fmh(1.48).decay(.22).sustain(0).lpf(5000).room(.25).roomsize(3).roomlp(5500).delay(.15).delayfeedback(.3)",
  bass: { sounds: ["sine"], figures: ["r@4 r@2 r@4 r@2 o@2 r@2", "r@3 r@3 r@4 r@3 a@3", "r@8 r@6 o@2"], loud: -14, more: ".penv(8).pdecay(.04).fm(1.4).fmh(1)" },
  kits: [{ bank: "RolandTR808", bd: 1, cp: 0, sd: 1, hh: 0, oh: 0 }, { bank: "RolandTR808", bd: 4, cp: 0, sd: 1, hh: 0, oh: 0 }],
  hits: [["bd", [[FOUR], ["x..x..x...x....."], ["x...x..xx...x..."]], -14.5], ["cp", [[BACK]], -19], ["sd", [[BACK]], -21], ["hh", [[ALL], [EIGHTHS]], -28, HUMAN], ["oh", [[OFF]], -29, ".clip(.4)"]],
  thump: -18,
  pump: 0.45,
});

/** Slow, dusty, and it rains. */
export const triphop = band({
  title: "Trip-hop",
  trim: -1,
  bpm: [74, 92],
  minor: 1,
  fade: 4,
  changes: { theme: ["Im9 | Im9 | bVI^9 | V7b13", "Im7 | IVm7 | Im7 | V7b13", "Im9 | bVII13 | bVI^9 | bVI^9", "Im6 | Im6 | bII^7 | V7b13"], bridge: ["IVm9 | IVm9 | Im9 | Im9", "bVI^9 | bVI^9 | bII^7 | V7b13"] },
  forms: ["intro groove theme theme bridge break theme solo theme outro", "groove theme bridge theme solo break theme theme outro"],
  swing: [0.18, 8],
  keys: { sounds: ["gm_epiano1", "fmpiano", "gm_vibraphone"], grids: [["x.........x.....", HELD], ["x..x............", "..........x....."], [HELD]], loud: -25, clip: 0.95, more: ".vib(.6).vibmod(.08).lpf(2600)" },
  pad: { sounds: ["gm_string_ensemble_1", "gm_cello"], loud: -31 },
  leads: [["gm_muted_trumpet", 57, 74, -22], ["gm_voice_oohs", 57, 74, -21], ["gm_electric_guitar_jazz", 52, 71, -20], ["gm_cello", 48, 67, -21]],
  tune: { rhythms: ["x.....x.x.......", "x...x.........x.", "..x...x...x.....", "x.........x.x..."], plans: ["AB..AC..", "A.B...C.", "A...B..."], most: 10, slides: 0.25 },
  echo: ".room(.42).roomsize(5).roomlp(4500).delay(.28).delayfeedback(.45)",
  bass: { sounds: ["gm_acoustic_bass", "sine"], figures: ["r@6 ~@2 r@2 3@2 5@4", "r@3 r@5 ~@2 7@2 5@2 a@2", "r@10 ~@2 5@2 a@2"], loud: -16, more: ".lpf(600)" },
  kits: [{ bank: "MPC1000", bd: 1, sd: 1, hh: 2, oh: 0 }, { bank: "EmuSP12", bd: 0, sd: 0, hh: 0, oh: 0 }],
  hits: [["bd", [["x......x..x.....", "x.x....x..x....."], ["x.........x.....", "x..x......x....."]], -16], ["sd", [[BACK]], -18], ["sd", [["................", ".......x.x......"]], -30], ["hh", [[EIGHTHS], ["x.x.x.x.x.xxx.x."]], -28, HUMAN], ["oh", [[NOTHING, "......x........."]], -30, ".clip(.5)"]],
  pump: 0.2,
});

/** The snare falls three, three and two; all else may do as it likes. */
export const reggaeton = band({
  title: "Reggaeton",
  trim: -0.7,
  bpm: [88, 100],
  minor: 0.85,
  fade: 4,
  changes: { theme: ["Im | bVI | bIII | bVII", "Im | bVII | bVI | V", "Im7 | IVm7 | bVII | bIII"], bridge: ["bVI | bVII | Im | Im", "IVm7 | IVm7 | bVI | V"] },
  major: { theme: ["VIm | IV | I | V", "I | V | VIm | IV"], bridge: ["IIm7 | IIm7 | IV | V", "IV | V | IIIm7 | VIm"] },
  forms: ["intro groove theme theme bridge theme break theme solo theme outro", "intro theme groove theme bridge break theme solo theme outro"],
  keys: { sounds: ["gm_acoustic_guitar_nylon", "piano", "gm_marimba"], grids: [["x..x..x...x..x.."], ["..x..x....x..x.."], ["x.....x.x.....x."]], loud: -24, clip: 0.55, anchor: "e5" },
  pad: { sounds: ["gm_synth_strings_1", "gm_pad_halo"], loud: -34 },
  leads: [["gm_voice_oohs", 60, 77, -20.5], ["square", 60, 79, -24], ["gm_flute", 65, 82, -22], ["gm_muted_trumpet", 60, 77, -22]],
  tune: { rhythms: ["x..x..x.x.......", "x..x..x...x.x...", "..x.x.x..x......", "x.x.x..x........"], plans: ["AAAB", "ABAC", "A.A.B.A."], most: 4, slides: 0.12 },
  echo: ".room(.3).roomsize(3.5).roomlp(6000).delay(.22).delayfeedback(.35)",
  bass: { sounds: ["sine", "triangle"], figures: ["r@6 r@2 r@6 r@2", "r@3 r@3 r@2 r@3 5@3 o@2", "r@4 ~@2 r@2 r@4 ~@2 a@2"], loud: -14.5, more: ".fm(.4).lpf(600)" },
  kits: [{ bank: "RolandTR909", bd: 0, sd: 0, rim: 0, hh: 0, oh: 0 }, { bank: "RolandTR707", bd: 1, sd: 1, rim: 0, hh: 0, oh: 0 }],
  hits: [["bd", [[FOUR]], -15], ["sd", [["...x..x....x..x."]], -19], ["rim", [["...x..x....x..x."]], -25, ".pan(.4)"], ["hh", [[EIGHTHS], [OFF]], -28, HUMAN], ["oh", [[NOTHING, "..............x."]], -29, ".clip(.5)"]],
  pump: 0.35,
});

/** Tokyo from a car around 1983: rich chords, a slapped bass, and every light green. */
export const citypop = band({
  title: "City pop",
  trim: -1.4,
  bpm: [98, 116],
  minor: 0.2,
  fade: 4,
  major: { theme: ["IV^9 | III7b13 | VIm9 | I9", "IV^9 | V13 | IIIm7 | VIm9", "IIm9 | V13 | I^9 | VI7b9"], bridge: ["IIm9 | IIIm7 | IV^9 | V9sus", "IVm9 | bVII13 | I^9 | VI7b9", "bVI^9 | bVII13 | I^9 | I^9"] },
  changes: { theme: ["bVI^9 | V7b13 | Im9 | bIII9", "IVm9 | bVII13 | bIII^9 | bVI^9"], bridge: ["bVI^9 | bVII13 | Im9 | Im9", "IVm9 | Vm7 | bVI^9 | V7b13"] },
  forms: ["intro theme theme bridge theme solo bridge theme theme outro", "intro groove theme bridge theme solo break theme bridge outro"],
  swing: [0.06, 8],
  keys: { sounds: ["gm_epiano1", "gm_epiano2", "fmpiano"], grids: [["x.....x...x....."], ["x..x......x..x.."], ["x...x..x...x...."]], loud: -24, clip: 0.85 },
  riff: { sounds: ["gm_electric_guitar_clean", "gm_electric_guitar_muted"], grids: [["x.xx.xx.x.xx.xx."], ["..x..xx...x..xx."]], loud: -28.5, clip: 0.3, anchor: "g5" },
  pad: { sounds: ["gm_string_ensemble_1", "gm_synth_strings_2"], loud: -34 },
  leads: [["gm_brass_section", 58, 76, -20.5], ["saxello_vib", 55, 74, -20.5], ["sawtooth", 62, 79, -24], ["gm_electric_guitar_jazz", 57, 77, -19.5], ["gm_flute", 65, 82, -22]],
  tune: { rhythms: ["x.x.x..x..x.....", "x..x..x...x.x...", "..x.x.x.x.......", "x...x.x..x......"], plans: ["ABAC", "ABA.ABC.", "AB.CAB.D"], most: 6, slides: 0.18 },
  echo: ".room(.3).roomsize(3).roomlp(6500).delay(.15).delayfeedback(.3)",
  bass: { sounds: ["gm_slap_bass_1", "gm_electric_bass_finger"], figures: ["r@2 ~ r o@2 r ~ r@2 5 o ~ 7 o@2", "r@3 r ~@2 o@2 r@2 ~ 5 7@2 a@2", "r@2 r o ~ r 7@2 r@2 5@2 o@2 a@2"], loud: -17, more: ".lpf(1800)" },
  kits: [{ bank: "LinnDrum", bd: 0, sd: 0, hh: 0, oh: 0, tb: 0, cr: 0 }, { bank: "OberheimDMX", bd: 0, sd: 0, hh: 0, oh: 0, tb: 0, cr: 0 }],
  hits: [["bd", [["x.....x.x......."], ["x..x....x.x....."], [FOUR]], -16.5], ["sd", [[BACK]], -18.5], ["hh", [[ALL], [EIGHTHS]], -29, HUMAN], ["oh", [["..............x."]], -28, ".clip(.6)"], ["tb", [[EIGHTHS]], -32, `${HUMAN}.pan(.68)`]],
});

/** What a console of 1986 could do: two squares, a triangle, and noise. Chords are one voice in a great hurry. */
export const chiptune = band({
  title: "Chiptune",
  trim: -1.3,
  bpm: [126, 150],
  minor: 0.5,
  fade: 4,
  major: { theme: ["I | V | VIm | IV", "I | IV | V | I", "IV | V | IIIm7 | VIm"], bridge: ["VIm | IIIm7 | IV | V", "bVI | bVII | I | I"] },
  changes: { theme: ["Im | bVI | bVII | Im", "Im | bVII | bVI | V", "Im | IVm | bVII | bIII"], bridge: ["bVI | bVII | Im | Im", "IVm | bVII | bIII | V"] },
  forms: ["intro theme theme bridge theme solo groove bridge theme outro", "intro groove theme bridge theme break theme solo theme outro"],
  keys: { sounds: ["square"], grids: [[HELD]], loud: -24, clip: 0.9, anchor: "e5", more: `.arp("[0 1 2 1]*8").lpf(5000)` },
  leads: [["square", 65, 86, -20.5], ["triangle", 65, 86, -17.5]],
  tune: { rhythms: ["x.x.x.x...x.x...", "x..x..x.x.x.....", "x.xxx.x.x...x...", "x...x.x.x.x.x..."], plans: ["ABAC", "AABC", "ABACABAD"], most: 4, slides: 0.05 },
  echo: ".vib(6).vibmod(.08).delay(.2).delayfeedback(.3)",
  bass: { sounds: ["triangle"], figures: ["r@2 r@2 o@2 r@2 r@2 r@2 o@2 5@2", "r@3 r@3 o@2 r@3 5@3 o@2", "r@2 o@2 r@2 o@2 5@2 o@2 r@2 o@2"], loud: -14, more: "" },
  kits: [{ bank: "KorgMinipops", bd: 0, sd: 0, hh: 0, oh: 0 }, { bank: "RhythmAce", bd: 0, sd: 0, hh: 0, oh: 0 }],
  hits: [["bd", [["x.....x.x......."], ["x...x...x...x..."], ["x..x..x.x......."]], -17], ["sd", [[BACK], ["....x.......x.xx"]], -19.5], ["hh", [[EIGHTHS], ["x.xxx.xxx.xxx.xx"]], -27, HUMAN]],
});

// --- strings and horns ---------------------------------------------------------

/** Two guitars through an amplifier that is too small for them. */
export const rock = band({
  title: "Rock",
  trim: -2.6,
  bpm: [108, 138],
  minor: 0.45,
  fade: 4,
  major: { theme: ["I | bVII | IV | I", "I | V | VIm | IV", "I | IV | V | IV"], bridge: ["VIm | IV | I | V", "IV | IV | bVII | V"] },
  changes: { theme: ["Im | bVII | bVI | bVII", "Im | bIII | bVII | IV", "Im | bVI | bIII | bVII"], bridge: ["bVI | bVII | Im | Im", "IVm | bVI | V | V"] },
  forms: ["intro groove theme theme bridge theme solo break theme theme outro", "intro theme groove theme bridge solo theme break theme outro"],
  keys: { sounds: ["gm_overdriven_guitar", "gm_distortion_guitar"], grids: [["x.x.x.x.x.x.x.x."], ["x...x.xx..x.x..."], ["x..x..x.x..x..x."]], loud: -26, clip: 0.7, anchor: "g4", more: ".lpf(4200)" },
  riff: { sounds: ["gm_electric_guitar_clean", "gm_rock_organ"], grids: [[HELD], ["x.....x.x......."]], loud: -29, clip: 0.9 },
  leads: [["gm_overdriven_guitar", 57, 79, -20], ["gm_distortion_guitar", 57, 79, -20.5], ["gm_electric_guitar_clean", 57, 78, -20]],
  tune: { rhythms: ["x...x.x.x.......", "x.x.x...x.x.....", "..x.x.x.x...x...", "x..x..x.x......."], plans: ["ABA.ABC.", "AABC", "AB.CAB.D"], most: 8, slides: 0.2 },
  echo: ".room(.25).roomsize(3).roomlp(5500).delay(.15).delayfeedback(.3)",
  bass: { sounds: ["gm_electric_bass_finger"], figures: ["r@2 r@2 r@2 r@2 r@2 r@2 r@2 r@2", "r@4 r@2 r@4 r@2 5@2 a@2", "r@3 r@3 r@4 r@2 7@2 a@2"], loud: -17, more: ".lpf(1500)" },
  kits: [{ bank: "AlesisSR16", bd: 0, sd: 1, hh: 0, oh: 0, cr: 0 }, { bank: "LinnDrum", bd: 0, sd: 2, hh: 0, oh: 0, cr: 0 }],
  hits: [["bd", [["x.......x.x....."], ["x..x....x......."], ["x.....x.x......."]], -16], ["sd", [[BACK], [BACK, BACK, BACK, "....x.......xxxx"]], -17], ["hh", [[EIGHTHS]], -27, HUMAN], ["oh", [["..............x."]], -28, ".clip(.6)"]],
});

/** A train goes by on the snare, and somebody tells the truth over three chords. */
export const country = band({
  title: "Country",
  bpm: [92, 124],
  minor: 0.12,
  fade: 4,
  major: { theme: ["I | IV | I | V", "I | I | IV | V", "I | VIm | IV | V", "I | V | IV | I"], bridge: ["IV | IV | I | I", "VIm | IV | II7 | V7"] },
  changes: { theme: ["Im | bVII | bVI | bVII", "Im | IVm | bVII | bIII"], bridge: ["bVI | bIII | bVII | Im", "IVm | IVm | V7 | V7"] },
  forms: ["intro theme theme bridge theme solo bridge theme outro", "intro theme bridge solo theme groove theme bridge theme outro"],
  keys: { sounds: ["gm_acoustic_guitar_steel"], grids: [["x...x.x...x.x.x."], ["x...x.x.x...x.x."]], loud: -24, clip: 0.8 },
  riff: { sounds: ["gm_banjo", "gm_electric_guitar_clean"], grids: [["x.xxx.xxx.xxx.xx"], ["x.x.xxx.x.x.xxx."]], loud: -29, clip: 0.4, anchor: "g5" },
  leads: [["gm_fiddle", 57, 81, -21.5], ["harmonica", 58, 74, -21], ["gm_electric_guitar_clean", 55, 76, -20], ["gm_acoustic_guitar_steel", 57, 79, -20]],
  tune: { rhythms: ["x.x.x...x.......", "x...x.x.x.x.....", "..x.x.x.x...x...", "x.x...x.x......."], plans: ["ABA.ABC.", "AB..AC..", "AABC"], most: 8, slides: 0.25 },
  echo: ".room(.24).roomsize(2.5).roomlp(6000)",
  bass: { sounds: ["gm_acoustic_bass", "gm_electric_bass_finger"], figures: ["r@4 ~@4 5@4 ~@4", "r@6 ~@2 5@6 a@2"], loud: -17.5, more: ".lpf(1300)" },
  kits: [{ bank: "AlesisSR16", bd: 0, sd: 1, tb: 0 }, { bank: "RolandR8", bd: 0, sd: 0, tb: 0 }],
  hits: [["bd", [["x.......x......."]], -18], ["sd", [[ALL]], -30, `.velocity("[.35 .35 1 .5]*4")`], ["sd", [[BACK]], -23], ["tb", [[BACK]], -32, ".pan(.68)"]],
});

/** A Sunday morning: an organ, a choir, and a piano that cannot sit still. */
export const gospel = band({
  title: "Gospel",
  trim: -2.4,
  bpm: [76, 112],
  minor: 0.1,
  fade: 4,
  major: { theme: ["I | I7 | IV | IVm6", "I^9 III7b13 | VIm9 II9 | IIm9 V13 | I IV", "IV^9 | #IVo7 | I^7 | VI7b9 | IIm9 | V9sus | I | V9sus"], bridge: ["IV^9 | IVm6 | IIIm7 | VI7b9", "VIm9 | II13 | IIm9 | V13", "IV | I | II9 | V9sus"] },
  changes: { theme: ["Im9 | IVm9 | bVI^9 | V7b13", "Im7 | bVII | bVI^7 | V7b9"], bridge: ["IVm9 | bVII13 | bIII^9 | V7b13"] },
  forms: ["intro theme theme bridge theme solo bridge theme theme outro", "intro groove theme bridge theme break solo theme bridge theme outro"],
  swing: [0.2, 8],
  keys: { sounds: ["piano"], grids: [["x...x..xx...x.x."], ["x..x..x...x.x..."], ["x...x.x...x.x..."]], loud: -23.5, clip: 0.8 },
  riff: { sounds: ["gm_drawbar_organ", "gm_rock_organ"], grids: [[HELD], ["x.........x....."]], loud: -26.5, clip: 1 },
  pad: { sounds: ["gm_choir_aahs"], loud: -31 },
  leads: [["gm_choir_aahs", 58, 77, -20], ["gm_voice_oohs", 58, 77, -20.5], ["gm_tenor_sax", 53, 73, -21]],
  tune: { rhythms: ["x...x.x.x.......", "x.x...x.x...x...", "..x.x.x.x.......", "x.....x.x.x....."], plans: ["ABA.ABC.", "A.A.B.C.", "AB.CAB.D"], most: 10, slides: 0.3 },
  echo: ".room(.36).roomsize(4).roomlp(5500)",
  bass: { sounds: ["gm_electric_bass_finger"], figures: ["r@6 r@2 5@4 a@4", "r@4 3@4 5@4 a@4", "r@3 r r@4 5@2 7@2 o@2 a@2"], loud: -17.5, more: ".lpf(1200)" },
  kits: [{ bank: "AlesisSR16", bd: 0, sd: 1, hh: 0, tb: 0 }, { bank: "LinnDrum", bd: 0, sd: 0, hh: 0, tb: 0, cp: 0 }],
  hits: [["bd", [["x.....x.x......."], ["x.......x.x....."]], -17.5], ["sd", [[BACK]], -20], ["cp", [[BACK]], -25], ["hh", [[EIGHTHS]], -30, HUMAN], ["tb", [[ALL], [EIGHTHS]], -31, `${HUMAN}.pan(.68)`]],
});

/** Reggae's older brother, who had horns and was always late for something. */
export const ska = band({
  title: "Ska",
  trim: -1.9,
  bpm: [118, 144],
  minor: 0.35,
  fade: 4,
  major: { theme: ["I | VIm | IIm7 | V", "I | IV | V | IV", "I | I | IV | V"], bridge: ["IV | V | IIIm7 | VIm", "IIm7 | V | I | I7"] },
  changes: { theme: ["Im | IVm | V7 | Im", "Im | bVII | bVI | V7", "Im7 | IVm7"], bridge: ["IVm | Im | V7 | Im", "bVI | bVII | Im | V7"] },
  forms: ["intro theme theme bridge solo theme groove solo bridge theme outro", "intro groove theme bridge theme solo break theme theme outro"],
  keys: { sounds: ["gm_electric_guitar_clean", "piano"], grids: [[OFF]], loud: -23, clip: 0.4, anchor: "e5" },
  riff: { sounds: ["gm_drawbar_organ", "gm_rock_organ"], grids: [["..xx..xx..xx..xx"], [OFF]], loud: -28, clip: 0.4, anchor: "g4" },
  leads: [["gm_trumpet", 60, 79, -21], ["gm_trombone", 50, 68, -20], ["gm_tenor_sax", 53, 73, -21], ["gm_brass_section", 58, 76, -20.5]],
  tune: { rhythms: ["x.x.x.x.x.......", "x..x..x.x.......", "..x.x.x...x.x...", "x.x...x.x.x....."], plans: ["ABAC", "AAB.AAC.", "ABA.ABC."], most: 5, slides: 0.12 },
  echo: ".room(.22).roomsize(2.4).roomlp(6000)",
  bass: { sounds: ["gm_electric_bass_finger", "gm_acoustic_bass"], loud: -17, more: ".lpf(1300)" },
  kits: [{ bank: "LinnDrum", bd: 0, sd: 1, rim: 0, hh: 0, tb: 0 }, { bank: "RolandR8", bd: 0, sd: 0, rim: 0, hh: 0, tb: 0 }],
  hits: [["bd", [[BACK], [FOUR]], -17.5], ["rim", [[BACK]], -20], ["sd", [[NOTHING, NOTHING, NOTHING, "........x.xxx.x."]], -23], ["hh", [["x.xxx.xxx.xxx.xx"], [OFF]], -27, HUMAN], ["tb", [[OFF]], -32, ".pan(.68)"]],
});

/** The sticks that everyone else listens to: three, then two. */
const CLAVE = "x..x..x...x.x...";

export const salsa = band({
  title: "Salsa",
  trim: -1.5,
  // Counted in halves, as a dancer would.
  bpm: [88, 106],
  minor: 0.75,
  fade: 4,
  changes: { theme: ["Im7 | IVm7 | V7b9 | Im7", "Im9 | IIh7 V7b9 | Im9 | V7b9", "Im7 | bVII | bVI^7 | V7b9"], bridge: ["IVm9 | bVII13 | bIII^9 | V7b9", "bVI^9 | V7b9 | Im9 | Im9"] },
  major: { theme: ["I69 | IV69 | V9 | IV69", "I69 | VI7b9 | IIm9 | V13"], bridge: ["IIm9 | V13 | I69 | VI7b9", "IV69 | IV69 | I69 | V13"] },
  forms: ["intro theme theme bridge groove solo groove theme bridge theme outro", "intro groove theme bridge theme groove solo break theme theme outro"],
  keys: { sounds: ["piano"], grids: [["x.xx.x.x.x.xx.x."], ["x.x.xx.xx.x.x.x."], [".xx.x.xx.x.x.xx."]], loud: -22.5, clip: 0.6, anchor: "e5" },
  leads: [["gm_trumpet", 60, 80, -20.5], ["gm_trombone", 50, 69, -20], ["gm_brass_section", 58, 77, -20], ["gm_flute", 67, 86, -22]],
  tune: { rhythms: ["x..x..x.x.......", "..x.x.x...x.x...", "x.x..x..x.......", "..x..x..x.x.x..."], plans: ["A.A.B.C.", "AAB.AAC.", "ABAC"], most: 5, slides: 0.12 },
  echo: ".room(.24).roomsize(2.5).roomlp(6500)",
  bass: { sounds: ["gm_acoustic_bass", "gm_electric_bass_finger"], figures: ["~@3 5@3 r@5 5@3 r@2", "r@3 5@3 o@5 5@3 a@2"], loud: -16.5, more: ".lpf(1200)" },
  kits: [{ bank: "RolandR8", bd: 0, rim: 0, sh: 0 }],
  hits: [["rim", [[CLAVE], ["..x.x...x..x..x."]], -21.5, ".pan(.36)"], ["bd", [["...x..x....x..x."]], -22], ["sh", [["x.xxx.xxx.xxx.xx"]], -30, `${HUMAN}.pan(.68)`]],
  hands: [[1, [["..x...xx..x...xx"]], -23, ".pan(.6)"], [3, [["x...x...x...x..."], ["....x..x....x..."]], -25, ".pan(.44)"]],
});

/** The deep drum answers on two, and forty small ones have the rest. */
export const samba = band({
  title: "Samba",
  trim: -1.6,
  bpm: [94, 112],
  minor: 0.4,
  fade: 4,
  major: { theme: ["I69 | VI7b9 | IIm9 | V13", "I^9 | I^9 | IIm9 | V13", "I69 | II13 | IIm9 V13 | I69"], bridge: ["IV^9 | IVm6 | IIIm7 | VI7b9", "Vm9 | I13 | IV^9 | V13"] },
  changes: { theme: ["Im6 | IVm6 | V7b9 | Im6", "Im9 | I7b9 | IVm9 | V7b9"], bridge: ["IVm9 | bVII13 | bIII^9 | V7b9"] },
  forms: ["intro groove theme theme bridge theme solo groove bridge theme outro", "intro theme bridge theme groove solo break theme bridge theme outro"],
  keys: { sounds: ["gm_acoustic_guitar_nylon"], grids: [["x.x..x.x.x.x..x."], ["x..x.x..x.x..x.."], [".x.x.x.xx.x.x.x."]], loud: -22.5, clip: 0.5, anchor: "e5" },
  leads: [["gm_flute", 65, 84, -21.5], ["gm_trombone", 50, 69, -20], ["gm_clarinet", 58, 79, -21], ["gm_voice_oohs", 60, 77, -20.5]],
  tune: { rhythms: ["x..x..x.x.......", "..x.x..x..x.....", "x.x..x.x........", "..x..x..x.x....."], plans: ["ABA.ABC.", "A.A.B.C.", "ABAC"], most: 6, slides: 0.15 },
  echo: ".room(.25).roomsize(2.6).roomlp(6500)",
  bass: { sounds: ["gm_acoustic_bass", "gm_electric_bass_finger"], figures: ["r@3 r 5@4 r@3 r 5@4", "r@3 5 5@4 r@3 5 a@4"], loud: -17.5, more: ".lpf(1000)" },
  kits: [{ bank: "RolandR8", bd: 0, sd: 0, rim: 0, sh: 0, tb: 0 }, { bank: "AlesisSR16", bd: 0, sd: 1, rim: 0, sh: 0, tb: 0 }],
  hits: [["bd", [["x...x..xx...x..x"], ["....x.......x..x"]], -17.5], ["rim", [["x.x.xx.x.x.xx.x."], ["x.xx.x.x.xx.x.x."]], -24, ".pan(.36)"], ["sh", [[ALL]], -28, `.velocity("[1 .4 .5 .8]*4").pan(.66)`], ["sd", [["x..x..x.x..x..x."]], -31, HUMAN], ["tb", [[ALL]], -31, `${HUMAN}.pan(.6)`]],
  hands: [[1, [["....x.......x.x."]], -24, ".pan(.42)"]],
});

/** A scraper that limps, an accordion that does not mind. */
export const cumbia = band({
  title: "Cumbia",
  trim: -2,
  bpm: [84, 102],
  minor: 0.85,
  fade: 4,
  changes: { theme: ["Im | Im | V7 | Im", "Im | bVII | bVI | V7", "Im | IVm | V7 | Im"], bridge: ["IVm | Im | V7 | Im", "bVI | bIII | V7 | Im"] },
  major: { theme: ["I | IV | V7 | I", "I | V7 | V7 | I"], bridge: ["IV | I | V7 | I", "VIm | IIm7 | V7 | I"] },
  forms: ["intro theme theme bridge theme solo groove bridge theme outro", "intro groove theme bridge theme solo break theme theme outro"],
  keys: { sounds: ["gm_accordion", "gm_drawbar_organ"], grids: [[OFF], ["..x...x...x.x.x."]], loud: -25, clip: 0.5, anchor: "e5" },
  riff: { sounds: ["gm_electric_guitar_clean", "gm_electric_guitar_muted"], grids: [["....x..x....x..x"], ["..xx..x...xx..x."]], loud: -27, clip: 0.4, anchor: "g4" },
  leads: [["gm_accordion", 60, 81, -20.5], ["gm_clarinet", 58, 79, -21], ["gm_electric_guitar_clean", 57, 77, -20], ["gm_flute", 67, 84, -22]],
  tune: { rhythms: ["x.x.x...x.x.....", "x...x.x.x.......", "..x.x.x.x.x.....", "x.xx..x.x......."], plans: ["AAB.AAC.", "ABAC", "A.A.B.C."], most: 5, slides: 0.12 },
  echo: ".room(.24).roomsize(2.5).roomlp(6000).delay(.15).delayfeedback(.3)",
  bass: { sounds: ["gm_electric_bass_finger"], figures: ["r@4 3@2 5@2 r@4 3@2 5@2", "r@4 5@2 5@2 r@4 5@2 a@2"], loud: -16, more: ".lpf(900)" },
  kits: [{ bank: "RolandR8", bd: 0, rim: 0, sh: 0 }, { bank: "AlesisSR16", bd: 0, rim: 0, sh: 0 }],
  hits: [["bd", [[FOUR]], -18], ["sh", [["x.xxx.xxx.xxx.xx"]], -25, `.velocity("[1 .5 .7]*4").pan(.64)`], ["rim", [["....x.......x..."], ["x..x..x.x..x..x."]], -25, ".pan(.36)"]],
  hands: [[1, [["..x...x...x...xx"]], -22, ".pan(.56)"], [3, [["......x.......x."]], -23, ".pan(.42)"]],
});

/** Nobody drums; the bow and the bellows do it. */
export const tango = band({
  title: "Tango",
  trim: -1,
  bpm: [104, 128],
  minor: 0.92,
  fade: 4,
  changes: { theme: ["Im | Im | V7b9 | V7b9 | V7b9 | V7b9 | Im | Im", "Im | IVm6 | V7b9 | Im", "Im | bVII | bVI | V7b9", "Im6 | I7b9 | IVm6 | V7b9"], bridge: ["IVm6 | IVm6 | Im | Im | II7 | II7 | V7b9 | V7b9", "bIII | bVII | bVI | V7b9"] },
  major: { theme: ["I | VI7b9 | IIm7 | V7", "I69 | I69 | V9 | V9"], bridge: ["IVm6 | I | II7 | V7"] },
  forms: ["intro theme theme bridge theme solo bridge theme outro", "intro theme bridge theme break solo theme bridge theme outro"],
  keys: { sounds: ["gm_bandoneon", "piano"], grids: [[FOUR], ["x..x..x.x...x..."], ["x...x...x...x.x."]], loud: -23, clip: 0.35, anchor: "a4" },
  riff: { sounds: ["piano"], grids: [["x..x..x........."], ["............x.xx"]], loud: -25, clip: 0.4, anchor: "e5" },
  pad: { sounds: ["gm_string_ensemble_1"], loud: -34 },
  leads: [["gm_bandoneon", 57, 79, -19.5], ["gm_violin", 60, 84, -20.5], ["gm_cello", 48, 69, -20], ["gm_accordion", 57, 79, -20]],
  tune: { rhythms: ["x.....x.x.x.x...", "x..x..x.x.......", "..x.x.x.x.x.x...", "x.xxx...x......."], plans: ["ABA.ABC.", "AB.CAB.D", "ABAC"], most: 8, slides: 0.35 },
  echo: ".room(.3).roomsize(3).roomlp(5500)",
  bass: { sounds: ["gm_acoustic_bass"], figures: ["r@4 5@4 r@4 5@4", "r@3 r@3 5@2 r@4 a@4"], loud: -16.5, more: ".lpf(1400)" },
  kits: [{ bank: "RolandR8" }],
  hits: [],
});

// --- sound systems and late machines ---------------------------------------------

export const dancehall = band({
  title: "Dancehall",
  trim: -1.3,
  bpm: [92, 108],
  minor: 0.85,
  fade: 4,
  changes: { theme: ["Im | bVI | bVII | Im", "Im7 | Im7 | bVII | bVI", "Im9 | IVm9 | bVI^9 | bVII"], bridge: ["bVI | bVII | Vm7 | Im", "IVm7 | IVm7 | bVII | bVII"] },
  major: { theme: ["VIm | IV | I | V", "IV | V | VIm | VIm"], bridge: ["IIm7 | IV | V | V"] },
  forms: ["intro groove theme theme bridge break theme groove solo theme outro", "intro theme groove theme bridge theme break solo theme outro"],
  keys: { sounds: ["gm_drawbar_organ", "gm_marimba", "gm_epiano1"], grids: [["..x...x...x...x."], ["x..x..x........."], ["......x.x..x...."]], loud: -24.5, clip: 0.45, anchor: "e5" },
  pad: { sounds: ["gm_pad_halo", "gm_synth_strings_1"], loud: -34 },
  leads: [["gm_steel_drums", 60, 82, -20.5], ["gm_voice_oohs", 60, 77, -20.5], ["square", 60, 79, -24], ["gm_flute", 65, 82, -22]],
  tune: { rhythms: ["x..x..x.........", "x..x..x.x..x....", "..x.x..x........", "x.x..x..x......."], plans: ["AAAB", "A.A.B.A.", "ABAC"], most: 4, slides: 0.12 },
  echo: ".room(.3).roomsize(3.5).roomlp(6000).delay(.28).delayfeedback(.4)",
  bass: { sounds: ["sine", "triangle"], figures: ["r@3 r@3 ~@2 r@3 5@3 a@2", "r@6 ~@2 r@3 r@3 7@2", "r@3 r@5 ~@2 5@4 o@2"], loud: -14.5, more: ".fm(.4).lpf(600)" },
  kits: [{ bank: "RolandTR707", bd: 0, sd: 0, cp: 0, rim: 0, hh: 0 }, { bank: "RolandTR909", bd: 0, sd: 0, cp: 0, rim: 0, hh: 0 }],
  hits: [["bd", [["x..x....x..x...."], ["x..x..x.x..x...."]], -15], ["sd", [["......x.......x."]], -18.5], ["cp", [[NOTHING, "......x.......x."]], -22], ["rim", [["...x...x..x....."], ["..x..x....x..x.."]], -25, ".pan(.38)"], ["hh", [[EIGHTHS], [OFF]], -28, HUMAN]],
  pump: 0.3,
});

/** The snare comes late, the hi-hats limp, and the bass slides. */
export const drill = band({
  title: "Drill",
  trim: -2.8,
  // Counted in halves, as its drums are.
  bpm: [138, 146],
  minor: 1,
  fade: 8,
  changes: { theme: ["Im | Im | bVI | V", "Im9 | Im9 | bVI^9 | V7b13", "Im | Im | bII^7 | V"], bridge: ["IVm9 | IVm9 | bVI^9 | V7b13", "bVI^9 | bVI^9 | Im9 | V7b13"] },
  forms: ["intro groove theme theme bridge theme break theme solo groove outro", "intro theme groove theme bridge break theme theme solo theme outro"],
  keys: { sounds: ["piano", "gm_string_ensemble_1", "gm_epiano1"], grids: [["x.....x.....x...", "..x...x........."], ["x..x..x........."], [HELD, "x.....x...x....."]], loud: -25, clip: 0.85, more: ".lpf(3400)" },
  pad: { sounds: ["gm_choir_aahs", "gm_string_ensemble_1"], loud: -34 },
  leads: [["gm_violin", 60, 82, -22.5], ["gm_voice_oohs", 60, 78, -21], ["gm_flute", 65, 82, -22.5], ["gm_celesta", 62, 81, -22.5]],
  tune: { rhythms: ["x..x..x.........", "x..x..x..x..x...", "x.....x..x......", "..x..x..x......."], plans: ["AAAB", "ABAC", "A.A.B.A."], most: 6, slides: 0.2 },
  echo: ".room(.38).roomsize(4.5).roomlp(5000).delay(.22).delayfeedback(.4)",
  bass: { sounds: ["sine"], figures: ["r@6 r@4 ~ o@3 5@2", "r@3 r@5 ~@2 7@3 o@3", "r@8 ~@3 o r@4"], loud: -13.5, more: ".penv(-5).pdecay(.09).fm(.6).fmh(1)" },
  kits: [{ bank: "RolandTR808", bd: 1, cp: 0, sd: 1, hh: 0, oh: 0, rim: 0 }],
  hits: [["bd", [["x.....x.........", "x..x............"], ["x.........x.....", "x.....x........."]], -15.5], ["sd", [["........x.......", "............x..."], ["......x.......x.", "......x.....x..."]], -18], ["cp", [["........x.......", "............x..."]], -21], ["hh", [["x..x..x.x..x..x."], ["x..x..x..x..x.xx"]], -26, `${HUMAN}${ROLLS}`], ["oh", [[NOTHING, "..............x."]], -28, ".clip(.5)"], ["rim", [["...x.......x...."]], -28, ".pan(.66)"]],
  pump: 0.2,
});

/** From Chicago, for feet that are faster than eyes. */
export const footwork = band({
  title: "Footwork",
  trim: -1.1,
  bpm: [152, 162],
  minor: 0.8,
  fade: 8,
  changes: { theme: ["Im9 | Im9 | bVI^9 | bVI^9", "IVm9 | bVII13 | Im9 | Im9", "Im9 | Im9 | IVm9 | V7b13"], bridge: ["bVI^9 | bVII13 | Im9 | Im9", "IVm9 | IVm9 | bIII^9 | bVI^9"] },
  major: { theme: ["IIm9 | V13 | I^9 | I^9", "IV^9 | IIIm7 | IIm9 | I^9"], bridge: ["IVm9 | bVII13 | I^9 | I^9"] },
  forms: ["intro groove theme theme bridge groove break theme solo theme groove outro", "intro theme groove theme break bridge theme groove solo theme theme outro"],
  keys: { sounds: ["gm_epiano1", "fmpiano", "piano"], grids: [["x..x..x..x..x..."], ["x.....x.........", "x..x............"], [HELD, "..x..x..x......."]], loud: -24, clip: 0.8, more: ".lpf(3800)" },
  riff: { sounds: ["gm_voice_oohs", "gm_choir_aahs"], grids: [["x.xx..x.........", "..x.xx..x..x...."], ["x..x..x.x.x....."]], loud: -26, clip: 0.3, anchor: "g5", more: ".hpf(450)" },
  leads: [["gm_voice_oohs", 62, 80, -21], ["gm_tenor_sax", 53, 73, -21.5], ["gm_vibraphone", 55, 72, -21], ["square", 62, 81, -25]],
  tune: { rhythms: ["x..x..x.........", "x.xx..x..x......", "......x..x..x...", "x.....x.....x..."], plans: ["AAAB", "A...B...", "A.A.B.A."], most: 6, slides: 0.15 },
  echo: ".room(.3).roomsize(3.5).roomlp(5500).delay(.28).delayfeedback(.4)",
  bass: { sounds: ["sine"], figures: ["r@6 r@6 ~@2 a@2", "r@3 r@3 r@3 r@3 ~@4", "r@10 ~@2 o@2 r@2"], loud: -14.5, more: ".fm(.35).lpf(500)" },
  kits: [{ bank: "RolandTR808", bd: 1, cp: 0, sd: 1, hh: 0, oh: 0, rim: 0 }],
  hits: [["bd", [["x..x..x..x..x...", "x..x..x.x.x.x..."], ["x..x..x...x..x..", "x..x..x..x..x.xx"]], -16], ["cp", [["............x..."]], -18.5], ["sd", [["......x......x..", "...x..x...x..x.."]], -23], ["hh", [[OFF], ["..x.x.x...x.x.x."]], -26, HUMAN], ["rim", [["x..x..x..x..x..x"]], -26, ".pan(.64)"]],
  pump: 0.25,
});

/** One note, three to every kick, until the sun is up. */
export const psytrance = band({
  title: "Psytrance",
  trim: -1.5,
  bpm: [138, 146],
  minor: 1,
  fade: 8,
  changes: { theme: ["Im | Im | Im | bII", "Im | Im | bVI | bVII", "Im7 | Im7 | Im7 | Im7"], bridge: ["bVI | bVI | bII | bII", "IVm | IVm | bII | V"] },
  forms: ["intro groove theme theme break groove theme bridge theme solo groove outro", "intro groove groove theme bridge break theme theme solo break theme outro"],
  keys: { sounds: ["sawtooth"], grids: [["..x..x..x.....x."], ["x.xx..x...x..x.."], ["......x...x....."]], loud: -28, clip: 0.4, more: ".lpf(sine.range(400, 4500).slow(16)).lpq(8)" },
  pad: { sounds: ["gm_pad_halo", "gm_choir_aahs"], loud: -34 },
  leads: [["sawtooth", 60, 82, -24], ["square", 60, 82, -25], ["triangle", 64, 86, -22]],
  tune: { rhythms: ["x.xx.xx.x.xx.x..", "x.xxx.x.x..x....", "x..x..x.xx.x.x..", "xx.x.xx.x......."], plans: ["AAAB", "ABAC", "AABC"], most: 3, slides: 0.1 },
  echo: ".lpf(sine.range(900, 5000).slow(8)).lpq(6).room(.35).roomsize(4.5).roomlp(6500).delay(.38).delayfeedback(.5)",
  bass: { sounds: ["sawtooth"], figures: ["~ r r r ~ r r r ~ r r r ~ r r r", "~ r r r ~ r r r ~ r r r ~ r r 7"], loud: -15.5, more: ".lpf(380).lpenv(2).lpdecay(.07).lpsustain(.1).lpq(2)" },
  kits: [{ bank: "RolandTR909", bd: 1, cp: 0, hh: 0, oh: 1, cr: 0 }, { bank: "RolandTR909", bd: 2, cp: 0, hh: 1, oh: 0, cr: 0 }],
  hits: [["bd", [[FOUR]], -14.5], ["cp", [[BACK]], -23], ["oh", [[OFF]], -25, ".clip(.5)"], ["hh", [[ALL]], -30, HUMAN]],
  pump: 0.45,
  rise: true,
});

/** Rimini, 1984: a machine that is in love. */
export const italodisco = band({
  title: "Italo disco",
  trim: -1.7,
  bpm: [112, 126],
  minor: 0.85,
  fade: 8,
  changes: { theme: ["Im | bVI | bVII | Im", "Im | bVII | bVI | V", "Im | IVm | bVII | bIII"], bridge: ["bVI | bVII | bIII | Im", "IVm | bVII | bVI | V"] },
  major: { theme: ["I | VIm | IV | V", "VIm | IV | V | I"], bridge: ["IIm7 | V | IIIm7 | VIm"] },
  forms: ["intro groove theme theme bridge theme break solo bridge theme outro", "intro theme groove theme bridge break theme solo theme bridge outro"],
  keys: { sounds: ["gm_synth_strings_1", "gm_synth_strings_2"], grids: [[HELD], ["x.....x...x....."]], loud: -25.5, clip: 0.9 },
  riff: { sounds: ["sawtooth", "square"], grids: [["..x..x....x..x.."], ["x..x..x...x.x..."]], loud: -29, clip: 0.35, anchor: "g5", more: ".lpf(3600)" },
  leads: [["square", 62, 82, -23], ["sawtooth", 62, 81, -23], ["gm_voice_oohs", 62, 78, -21], ["gm_celesta", 65, 84, -22]],
  tune: { rhythms: ["x..x..x.x.x.....", "x.x.x...x.x.....", "..x.x.x.x...x...", "x...x..x..x....."], plans: ["ABAC", "AABC", "ABA.ABC."], most: 6, slides: 0.08 },
  echo: ".room(.32).roomsize(3.5).roomlp(6500).delay(.28).delayfeedback(.38)",
  bass: { sounds: ["sawtooth", "gm_synth_bass_1"], figures: ["r r o r r r o r r r o r r r o r", "r@2 o r r@2 o r r@2 o r 7@2 o 7"], loud: -16.5, more: ".lpf(700).lpenv(1.2).lpdecay(.1)" },
  kits: [{ bank: "LinnDrum", bd: 0, sd: 0, cp: 0, hh: 0, oh: 0, cr: 0 }, { bank: "OberheimDMX", bd: 0, sd: 0, cp: 0, hh: 0, oh: 0, cr: 0 }],
  hits: [["bd", [[FOUR]], -15.5], ["sd", [[BACK]], -19], ["cp", [[NOTHING, NOTHING, NOTHING, "....x.......x.xx"]], -22], ["oh", [[OFF]], -26, ".clip(.6)"], ["hh", [[ALL]], -31, HUMAN]],
  pump: 0.35,
});

/** An empty mall, and a tape that runs too slowly. */
export const vaporwave = band({
  title: "Vaporwave",
  trim: -1.1,
  bpm: [62, 78],
  minor: 0.25,
  fade: 4,
  major: { theme: ["IV^9 | IIIm7 | IIm9 | I^9", "I^9 | VIm9 | IIm9 | V9sus", "IV^9 | III7b13 | VIm9 | I9"], bridge: ["bVI^9 | bVII13 | I^9 | I^9", "IIm9 | V13 | IIIm7 | VIm9"] },
  changes: { theme: ["Im9 | bVI^9 | bIII^9 | bVII13", "IVm9 | bVII13 | bIII^9 | bVI^9"], bridge: ["bVI^9 | bVI^9 | Im9 | Im9"] },
  forms: ["intro groove theme bridge theme solo break theme outro", "intro theme theme bridge solo theme break theme outro"],
  keys: { sounds: ["gm_epiano1", "gm_epiano2", "fmpiano"], grids: [[HELD], ["x.........x....."], ["x.....x........."]], loud: -24, clip: 1, more: ".vib(.35).vibmod(.18).lpf(2400)" },
  pad: { sounds: ["gm_synth_strings_1", "gm_pad_halo", "gm_choir_aahs"], loud: -30 },
  leads: [["gm_tenor_sax", 53, 74, -21], ["gm_soprano_sax", 60, 78, -22], ["gm_celesta", 60, 79, -22], ["gm_electric_guitar_clean", 55, 76, -21]],
  tune: { rhythms: ["x...x.x.x.......", "x.....x...x.....", "..x.x...x.......", "x.x...x........."], plans: ["AB..AC..", "A.B.A.C.", "A...B..."], most: 8, slides: 0.2 },
  echo: ".vib(.35).vibmod(.18).lpf(3600).room(.55).roomsize(6).roomlp(4500).delay(.3).delayfeedback(.45)",
  bass: { sounds: ["gm_fretless_bass", "gm_electric_bass_finger", "triangle"], figures: ["r@6 ~@2 r@4 5@4", "r@10 5@2 7@2 a@2"], loud: -17, more: ".lpf(700)" },
  kits: [{ bank: "LinnDrum", bd: 0, sd: 1, hh: 0 }, { bank: "OberheimDMX", bd: 0, sd: 1, hh: 0 }],
  hits: [["bd", [["x.......x.x....."], ["x.....x.x......."]], -17, ".lpf(2500)"], ["sd", [[BACK]], -19, ".lpf(3500)"], ["hh", [[EIGHTHS]], -31, HUMAN]],
  pump: 0.25,
});
