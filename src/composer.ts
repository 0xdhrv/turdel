// The radio's songwriter. Every song is new and none is noise: it takes a
// classic style, changes that have carried songs for decades, players that
// suit it, and writes the parts for them, with a beginning, a middle and an
// end. What comes out is ordinary Strudel code, to be read, changed and kept.
import { type Bar, type Chance, type Key, createChance, keyName, readChanges, writeBars, writeChords } from "./theory.ts";
import { MASTERED } from "./master.ts";
import { STYLES } from "./styles.ts";

export type StyleName = keyof typeof STYLES;
export const styleNames = Object.keys(STYLES) as StyleName[];

/** A sound that has to be there before the song begins, and the notes it plays. */
export interface Need {
  s: string;
  n?: number;
  low?: number;
  high?: number;
}

export interface Song {
  name: string;
  code: string;
  /** `gmt` for the songs that everyone hears at the same time: see broadcast.ts. */
  style: StyleName | "gmt";
  key: Key;
  /** Beats per minute; a cycle is a bar, of four unless `meter` says otherwise. */
  bpm: number;
  /** How long it is, in cycles. */
  cycles: number;
  /** How many of them it shares with the song before it and the one after. */
  fade: number;
  needs: Need[];
  /** Its time signature, when that is not 4/4 as a matter of course. */
  meter?: string;
  /** The style it is in, for a song that is not from a station of that style. */
  genre?: string;
  /** When it is on the air, in milliseconds since 1970: it is joined where it is by now. */
  airs?: number;
}

export const SECTIONS = ["intro", "groove", "theme", "bridge", "solo", "break", "outro"] as const;
export type Section = (typeof SECTIONS)[number];

export interface Style {
  /** What the listener is told. */
  title: string;
  /** What evens the styles out, in decibels: they fill the same loudness differently. */
  trim?: number;
  bpm: [number, number];
  minor: number;
  fade: number;
  /** Changes for the theme, and for the bridge. */
  major?: Changes;
  changes?: Changes;
  /** The order of the sections, eight bars each. */
  forms: string[];
  write: (song: Writer) => void;
}
export interface Changes {
  theme: string[];
  bridge: string[];
}

/**
 * How loud a sound is by itself: the loudest 400 ms of one note or hit at
 * gain 1, in LUFS. With it a part asks for a loudness rather than a gain, and
 * any player can take any part without upsetting the mix. Measured with
 * Strudel's own renderer; a sound that is not here cannot be asked for.
 */
const LOUDNESS: Record<string, number> = {
  gm_acoustic_bass: -20, gm_electric_bass_finger: -22.6, gm_fretless_bass: -19, gm_slap_bass_1: -23.5, gm_synth_bass_1: -18.8,
  piano: -21, gm_epiano1: -19, gm_epiano2: -24.5, gm_clavinet: -18.5, gm_drawbar_organ: -23.2, gm_percussive_organ: -23.5, gm_accordion: -17, gm_bandoneon: -16.5, gm_harmonica: -20,
  gm_electric_guitar_jazz: -21, gm_electric_guitar_clean: -18, gm_electric_guitar_muted: -27.5, gm_acoustic_guitar_nylon: -22,
  gm_vibraphone: -17, gm_kalimba: -27.4, gm_celesta: -17.8, gm_music_box: -19.3, gm_marimba: -27.3, gm_orchestral_harp: -16.4,
  gm_acoustic_guitar_steel: -23.4, gm_banjo: -23.8, gm_overdriven_guitar: -15.7, gm_distortion_guitar: -16.6, gm_rock_organ: -29.5, gm_steel_drums: -22.4,
  gm_fiddle: -18.5, gm_violin: -18.2, gm_trumpet: -21.2, gm_tenor_sax: -16.9,
  gm_flute: -19, gm_clarinet: -17.3, gm_muted_trumpet: -17.5, gm_soprano_sax: -18.2, gm_trombone: -21.5, gm_brass_section: -22,
  gm_string_ensemble_1: -21, gm_synth_strings_1: -21.2, gm_synth_strings_2: -17.5, gm_pad_halo: -18, gm_choir_aahs: -22, gm_voice_oohs: -17.8, gm_cello: -22,
  fmpiano: -24, saxello_vib: -19, harmonica: -21,
  sine: -13.2, triangle: -15, sawtooth: -15.8, square: -11.3, pink: -28, crackle: -44.6,
  RolandTR909_bd: -12.2, "RolandTR909_bd:1": -10.8, "RolandTR909_bd:2": -11.1, "RolandTR909_bd:3": -11.9, RolandTR909_sd: -19.1, RolandTR909_cp: -21.7, RolandTR909_hh: -21.5, "RolandTR909_hh:1": -20.2, RolandTR909_oh: -14.6, "RolandTR909_oh:1": -18.5, RolandTR909_rd: -13.4, RolandTR909_cr: -9.3, RolandTR909_rim: -18.3,
  "RolandTR808_bd:1": -13.4, "RolandTR808_bd:4": -15.3, "RolandTR808_sd:1": -17.6, RolandTR808_cp: -18.8, RolandTR808_hh: -27.7, RolandTR808_oh: -18.8, RolandTR808_rim: -26.3, RolandTR808_cr: -18.1,
  RolandTR707_bd: -15.5, "RolandTR707_bd:1": -15.1, RolandTR707_sd: -15.8, "RolandTR707_sd:1": -15.3, RolandTR707_cp: -14.8, RolandTR707_hh: -16.9, RolandTR707_oh: -11.4, RolandTR707_rim: -19, RolandTR707_cr: -7.5, RolandTR707_tb: -13.1,
  LinnDrum_bd: -16.9, LinnDrum_sd: -15.2, "LinnDrum_sd:1": -16.9, "LinnDrum_sd:2": -14.4, LinnDrum_cp: -14.6, LinnDrum_hh: -16.8, "LinnDrum_hh:1": -15.1, LinnDrum_oh: -10.5, LinnDrum_rim: -17.9, LinnDrum_cr: -7.4, LinnDrum_sh: -16.2, LinnDrum_tb: -18,
  OberheimDMX_bd: -17.1, "OberheimDMX_bd:1": -18, OberheimDMX_sd: -17.9, "OberheimDMX_sd:1": -16.7, OberheimDMX_cp: -13.8, OberheimDMX_hh: -17.5, OberheimDMX_oh: -10, OberheimDMX_cr: -8.5, OberheimDMX_rim: -21.7, OberheimDMX_sh: -14.8, OberheimDMX_tb: -15.7,
  EmuSP12_bd: -14.6, "EmuSP12_bd:4": -14.9, "EmuSP12_bd:5": -14.1, EmuSP12_sd: -16.4, "EmuSP12_sd:1": -15.5, "EmuSP12_sd:2": -16, EmuSP12_hh: -21.8, EmuSP12_oh: -13.8, EmuSP12_rim: -15.7,
  AkaiMPC60_bd: -18.8, "AkaiMPC60_sd:1": -19.2, "AkaiMPC60_sd:2": -15, AkaiMPC60_hh: -21.3, AkaiMPC60_oh: -11.4, AkaiMPC60_rim: -20.6,
  "MPC1000_bd:1": -18.5, "MPC1000_bd:3": -18.3, "MPC1000_sd:1": -20.8, "MPC1000_sd:3": -22.2, MPC1000_hh: -22.4, "MPC1000_hh:2": -24.7, MPC1000_oh: -19.3,
  AlesisSR16_bd: -17.9, "AlesisSR16_bd:4": -18.3, "AlesisSR16_sd:1": -21.9, "AlesisSR16_sd:5": -20.9, AlesisSR16_hh: -23.2, "AlesisSR16_hh:1": -24.3, AlesisSR16_oh: -13, AlesisSR16_rd: -16.8, "AlesisSR16_rd:2": -20.4, AlesisSR16_cr: -10.6, AlesisSR16_rim: -20.6, AlesisSR16_sh: -16.2, AlesisSR16_tb: -14.9,
  RolandR8_bd: -17.4, "RolandR8_bd:1": -18.1, RolandR8_sd: -18.8, "RolandR8_sd:2": -19.3, RolandR8_hh: -19.5, "RolandR8_hh:1": -17.1, RolandR8_oh: -10.7, RolandR8_rd: -13.6, "RolandR8_rd:1": -16.7, RolandR8_cr: -9.8, RolandR8_rim: -26.3, RolandR8_sh: -18.3, RolandR8_tb: -18.8,
  "YamahaRY30_bd:1": -14.9, "YamahaRY30_bd:2": -15, YamahaRY30_sd: -17.1, YamahaRY30_hh: -18.2, "YamahaRY30_hh:1": -21.5, YamahaRY30_oh: -15.5, YamahaRY30_rd: -17.8, "YamahaRY30_rd:1": -21.2, YamahaRY30_cr: -8.8, YamahaRY30_rim: -18.4, YamahaRY30_sh: -15.5,
  RhythmAce_bd: -15.9, "RhythmAce_bd:1": -15.8, RhythmAce_sd: -17.8, "RhythmAce_sd:1": -17.4, RhythmAce_hh: -20.2, RhythmAce_oh: -16.4,
  KorgMinipops_bd: -16.4, "KorgMinipops_bd:1": -16.9, KorgMinipops_sd: -23.9, KorgMinipops_hh: -19.2, KorgMinipops_oh: -14.3,
  SimmonsSDS5_bd: -17.1, SimmonsSDS5_sd: -17.9, "SimmonsSDS5_sd:2": -16.9,
  RolandTR727_perc: -18.1, "RolandTR727_perc:1": -19.1, "RolandTR727_perc:2": -19.9, "RolandTR727_perc:3": -18.8, RolandTR727_sh: -16.8,
};

/** A drum machine and which of its sounds to take, by their number. */
export type Kit = { bank: string } & Partial<Record<"bd" | "sd" | "cp" | "hh" | "oh" | "rd" | "cr" | "rim" | "sh" | "tb" | "perc", number>>;
export type Drum = Exclude<keyof Kit, "bank">;

/** Taken off everything, so that the loudest moment of a full band still fits. */
const HEADROOM = 5;
/** Clicks and claps are short: to be as loud as asked they would have to tower over everything. This stops them. */
const MOST_DRUM = 0.5;

const round = (value: number): string => String(Number(value.toPrecision(2)));

/** What a style writes a song with. */
export class Writer {
  readonly sections: { name: Section; from: number; bars: number }[] = [];
  readonly theme: Bar[];
  readonly bridge: Bar[];
  readonly needs: Need[] = [];
  readonly parts: string[] = [];
  readonly cycles: number;
  readonly chance: Chance;
  readonly key: Key;
  private readonly trim: number;
  /** The bar in which an orbit is first heard. */
  private readonly opened = new Map<number, number>();

  constructor(chance: Chance, key: Key, changes: Changes, form: string, trim = 0) {
    this.chance = chance;
    this.key = key;
    this.trim = trim;
    this.theme = eight(readChanges(chance.pick(changes.theme), key));
    this.bridge = eight(readChanges(chance.pick(changes.bridge), key));
    let from = 0;
    for (const name of form.split(" ") as Section[]) {
      const last = this.sections.at(-1);
      if (last?.name === name) last.bars += 8;
      else this.sections.push({ name, from, bars: 8 });
      from += 8;
    }
    this.cycles = from;
  }

  private has(name: Section): boolean {
    return this.sections.some((section) => section.name === name);
  }

  /** A number for every section, held as long as it lasts. */
  private perSection(value: (section: { name: Section; bars: number }) => number): string {
    return perBar(this.sections.flatMap((section) => Array(section.bars).fill(value(section))));
  }

  get form(): string {
    return this.perSection(({ name }) => (name === "bridge" ? 1 : 0));
  }

  /** The same part written twice, for the theme and for the bridge, wherever the song is. */
  both(write: (bars: Bar[]) => string[]): string {
    if (!this.has("bridge")) return writeBars(write(this.theme));
    return `form.pick([\n    ${writeBars(write(this.theme), "    ")},\n    ${writeBars(write(this.bridge), "    ")},\n  ])`;
  }

  get changes(): string {
    if (!this.has("bridge")) return `const changes = ${writeChords(this.theme)}`;
    return `// 0 is the theme, 1 the bridge\nconst form = "${this.form}"\nconst changes = form.pick([\n  ${writeChords(this.theme)},\n  ${writeChords(this.bridge)},\n])`;
  }

  /** How to ask for a sound at a loudness, in LUFS for a single note. */
  gain(sound: string, loudness: number, own = LOUDNESS[sound]): string {
    if (own === undefined) throw new Error(`Nobody has measured ${sound}`);
    return round(10 ** ((loudness + this.trim - HEADROOM - own) / 20));
  }

  /** `.s()` and `.gain()` for a pitched sound that plays between two notes. */
  player(sound: string, loudness: number, low: number, high: number): string {
    this.needs.push({ s: sound, low, high });
    return `.s("${sound}").gain(${this.gain(sound, loudness)})`;
  }

  /** One drum: a row of sixteen steps for every bar. */
  drum(kit: Kit, drum: Drum, bars: string[], loudness: number, more = ""): string {
    const n = kit[drum] ?? 0;
    const sound = `${kit.bank}_${drum}${n ? `:${n}` : ""}`;
    if (!this.needs.some((need) => need.s === `${kit.bank}_${drum}` && need.n === n)) this.needs.push({ s: `${kit.bank}_${drum}`, n });
    const word = n ? `${drum}:${n}` : drum;
    return `s(${writeBars(bars.map((bar) => writeDrum(bar, word)))}).gain(${Math.min(MOST_DRUM, Number(this.gain(sound, loudness)))})${more}`;
  }

  /**
   * Lets a drum push parts that were written before it out of its way. An orbit
   * that has not sounded yet cannot be ducked, so each joins a bar after its part.
   */
  duck(targets: { orbit: number; attack: number; depth: number }[]): string {
    const joins = targets.map((target) => ({ ...target, from: this.opened.get(target.orbit) ?? Infinity })).filter((target) => target.from < this.cycles);
    joins.sort((a, b) => a.from - b.from);
    if (!joins.length) return "";
    if (joins[0].from) throw new Error("Nothing sounds yet that the first beat could duck");
    const all = (key: "attack" | "depth") => {
      const values = joins.map((target) => String(target[key]).replace(/^0/, ""));
      return new Set(values).size === 1 ? values[0] : `"${values.join(":")}"`;
    };
    const orbits = perBar(Array.from({ length: this.cycles }, (_, bar) => joins.filter(({ from }) => !from || bar > from).map(({ orbit }) => orbit).join(":")));
    return `.duckorbit(${/^\d+$/.test(orbits) ? orbits : `"${orbits}"`}).duckattack(${all("attack")}).duckdepth(${all("depth")})`;
  }

  /** Adds a part, heard only in these sections. */
  part(label: string, sections: Section[] | undefined, lines: string[]): void {
    const heard = sections ? this.perSection(({ name }) => (sections.includes(name) ? 1 : 0)) : "1";
    if (heard === "0") return;
    const orbit = Number(lines.join("").match(/\.orbit\((\d+)\)/)?.[1]);
    const from = sections ? this.sections.find(({ name }) => sections.includes(name))!.from : 0;
    if (orbit) this.opened.set(orbit, Math.min(from, this.opened.get(orbit) ?? from));
    if (heard !== "1") lines = [...lines, `.mask("${heard}")`];
    this.parts.push(`${label}: ${lines[0]}${lines.slice(1).map((line) => `\n  ${line}`).join("")}`);
  }

  /** The drummer: several drums that share a room. */
  drums(label: string, sections: Section[], drums: string[], more: string[]): void {
    this.part(label, sections, [drums.length > 1 ? `stack(\n  ${drums.join(",\n  ")},\n)` : drums[0], ...more]);
  }

  /** A hit at the head of these sections only. */
  accent(sections: Section[]): string {
    return `.mask("${perBar(this.sections.flatMap(({ name, bars }) => Array.from({ length: bars }, (_, bar) => (bar === 0 && sections.includes(name) ? 1 : 0))))}")`;
  }
}

/** One number for every bar of the song, with runs of the same one written short. */
function perBar(values: (number | string)[]): string {
  const runs: { value: number | string; bars: number }[] = [];
  for (const value of values) {
    const last = runs.at(-1);
    if (last?.value === value) last.bars++;
    else runs.push({ value, bars: 1 });
  }
  return runs.length === 1 ? String(values[0]) : `<${runs.map(({ value, bars }) => (bars > 1 ? `${value}!${bars}` : value)).join(" ")}>`;
}

/** A row of steps as a drummer would count it, by the beat. */
function writeDrum(grid: string, word: string): string {
  if (!grid.includes("x")) return "~";
  const beats = grid.match(/.{4}/g)!.map((beat) => {
    if (beat === "....") return "~";
    if (beat === "x...") return word;
    const steps = beat[1] === "." && beat[3] === "." ? [beat[0], beat[2]] : [...beat];
    return steps.every((step) => step === "x") ? `${word}*${steps.length}` : `[${steps.map((step) => (step === "x" ? word : "~")).join(" ")}]`;
  });
  if (beats.every((beat) => beat === beats[0])) return beats[0] === word ? `${word}*4` : beats[0].startsWith("[") ? `${beats[0]}*4` : `${word}*${Number(beats[0].split("*")[1]) * 4}`;
  return `[${beats.join(" ")}]`;
}

function eight(bars: Bar[]): Bar[] {
  if (8 % bars.length) throw new Error(`${bars.length} bars do not fit into eight`);
  return Array.from({ length: 8 }, (_, index) => bars[index % bars.length]);
}

// --- names -------------------------------------------------------------------

const TIMES = ["at midnight", "at first light", "at closing time", "at low tide", "before noon", "in October", "in the blue hour", "in late August", "after the last tram", "after the rain", "on a Tuesday", "on the night shift"];
const THINGS = ["cinnamon", "poppy seed", "burnt sugar", "warm milk", "cardamom", "rye", "plum jam", "butter paper", "apricots", "flour dust", "vanilla", "sour cherry", "honey", "walnut", "lemon peel", "black coffee"];
const PLACES = ["the back room", "the corner bakery", "the harbor", "the fire escape", "the empty bar", "the garden wall", "the upstairs window", "the river road", "the old arcade", "the station café"];
const WAYS = ["slow", "quiet", "golden", "velvet", "paper", "silver", "borrowed", "folded", "distant", "tender"];

export function title(chance: Chance): string {
  const thing = chance.pick(THINGS);
  return chance.pick([() => `${thing} ${chance.pick(TIMES)}`, () => `${thing} by ${chance.pick(PLACES)}`, () => `${chance.pick(WAYS)} ${thing}`, () => `${thing} and ${chance.pick(THINGS.filter((other) => other !== thing))}`, () => `${chance.pick(["letters", "a postcard", "rain", "footsteps", "a waltz", "news", "steam", "a radio"])} from ${chance.pick(PLACES)}`, () => `${chance.pick(WAYS)} ${chance.pick(["waltzing", "drifting", "morning", "evening", "hands", "lights", "Sunday", "weather", "corridors", "windows", "sparrows", "machinery", "staircase", "company"])}`])();
}

// --- composing -----------------------------------------------------------------

export interface Wishes {
  seed?: number;
  style?: StyleName;
  /** The song it is to follow, so that the two go together. */
  after?: Pick<Song, "key" | "bpm">;
}

/** Keys that share all their notes with this one, or all but one. */
function neighbors({ tonic, minor }: Key): Key[] {
  const relative = (tonic + (minor ? 3 : 9)) % 12;
  return [0, 7, 5].flatMap((step) => [
    { tonic: (tonic + step) % 12, minor },
    { tonic: (relative + step) % 12, minor: !minor },
  ]);
}

/** Writes a song. The same seed and wishes give the same song. */
export function compose({ seed = Math.floor(Math.random() * 2 ** 32), style: wanted, after }: Wishes = {}): Song {
  const chance = createChance(seed);
  const name = title(chance);
  const styleName = wanted ?? chance.pick(styleNames);
  const style: Style = STYLES[styleName];
  const minor = chance.maybe(style.minor);
  const near = after ? neighbors(after.key).filter((key) => key.minor === minor) : [];
  const key = near.length ? chance.pick(near) : { tonic: chance.whole(0, 11), minor };
  const [slowest, fastest] = style.bpm;
  // Of three tempos the one closest to the song before, which leaves less to glide over.
  const tempos = [0, 1, 2].map(() => chance.whole(slowest, fastest));
  const bpm = after ? tempos.reduce((best, tempo) => (Math.abs(tempo - after.bpm) < Math.abs(best - after.bpm) ? tempo : best)) : tempos[0];
  const song = new Writer(chance, key, (minor ? style.changes : style.major) ?? style.changes ?? style.major!, chance.pick(style.forms), style.trim);
  style.write(song);
  const code = [
    `// @title ${name}\n// @by turdel radio\n// ${style.title} in ${keyName(key)}, ${bpm} beats per minute\n${MASTERED}\nsetcpm(${bpm} / 4)`,
    `// ${song.sections.map((section) => `${section.name} ${section.bars}`).join(", ")}\n${song.changes}`,
    ...song.parts,
  ].join("\n\n");
  return { name, code: `${code}\n`, style: styleName, key, bpm, cycles: song.cycles, fade: style.fade, needs: song.needs };
}
