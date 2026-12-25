// The styles the radio knows. Each one is a band: who may play, what they
// tend to play, and how it is mixed. The numbers after a player are loudness
// in LUFS for a single note, see LOUDNESS in composer.ts.
//
// The channels are the same everywhere, because reverb and delay belong to
// one: 1 is the drums, 2 the chords, 3 the tune, 4 the bass, 5 what lies
// behind it all. The chords come before the drums in the code: a kick can only
// duck a channel that has been opened.
import { acidhouse, afrobeat, afrohouse, amapiano, blues, breakbeat, chiptune, citypop, classichouse, country, cumbia, dance, dancehall, dnb, drill, dubstep, edm, electro, emotional, footwork, frenchhouse, futurebass, garage, gospel, hardstyle, hiphop, italodisco, jerseyclub, jungle, melodictechno, phonk, progressive, psytrance, reggae, reggaeton, rock, salsa, samba, ska, soul, space, spacedisco, tango, techhouse, techno, trance, trap, triphop, tropical, vaporwave } from "./bands.ts";
import type { Kit, Style, Writer } from "./composer.ts";
import { bassFigure, walkingBass, writeBars, writeGrid, writeTune } from "./theory.ts";

/** The chords of the song, in a rhythm. */
function comp(song: Writer, rhythm: string[], anchor: string): string {
  return `chord(changes).struct(${writeBars(rhythm.map((grid) => writeGrid(grid, "x")))}).anchor("${anchor}").voicing()`;
}

const HELD = "x...............";
/** A copy for each ear, one of them a hair sharp: what makes a pad wide. */
const WIDE = ".jux(x => x.add(note(.08)))";

const jazz: Style = {
  title: "Jazz",
  trim: 1,
  bpm: [112, 156],
  minor: 0.4,
  fade: 4,
  major: {
    theme: ["IIm9 | V13 | I^9 | VI7b9", "I^9 VI7b9 | IIm9 V13 | IIIm7 VI7b9 | IIm9 V13", "I^9 | IVm6 | I^9 | VI7b9 | IIm9 | V13 | I^9 VI7b9 | IIm9 V13", "I^9 | I^9 | IIm9 | V13 | IIIm7 | VI7b13 | IIm9 | V7b9"],
    bridge: ["Vm9 | I13 | IV^9 | IV^9 | VIm9 | II13 | IIm9 | V13", "III7b13 | III7b13 | VIm9 | VIm9 | II13 | II13 | IIm9 | V7b9", "IVm9 | bVII13 | I^9 | I^9 | #IVh7 | VII7b9 | IIIm7 VI7b9 | IIm9 V13"],
  },
  changes: {
    theme: ["IVm9 | bVII13 | bIII^9 | bVI^9 | IIh7 | V7b9 | Im6 | Im6", "Im9 | IVm9 | IIh7 V7b9 | Im6", "Im9 | Im9 | IVm9 | IVm9 | IIh7 | V7b13 | Im9 | IIh7 V7b9"],
    bridge: ["IIh7 | V7b9 | Im6 | Im6 | IVm9 | bVII13 | bIII^9 | V7b13", "bIIIm9 | bVI13 | bII^9 | bII^9 | IIh7 | V7b9 | Im6 | V7b9"],
  },
  forms: ["intro theme theme bridge theme solo solo break theme outro", "intro theme bridge theme solo solo solo bridge theme outro", "intro theme theme bridge solo solo break theme theme outro"],
  write(song) {
    const { chance, key } = song;
    const swing = ".swingBy(1/3, 4)";
    const kit = chance.pick<Kit>([
      { bank: "AlesisSR16", bd: 4, sd: 1, hh: 1, rd: 0, rim: 0 },
      { bank: "RolandR8", bd: 0, sd: 0, hh: 0, rd: 1, rim: 0 },
      { bank: "YamahaRY30", bd: 1, sd: 0, hh: 1, rd: 1, rim: 0 },
    ]);
    const [head, soloist] = chance.some(
      [
        { sound: "gm_vibraphone", low: 53, high: 72, loud: -19 },
        { sound: "piano", low: 65, high: 86, loud: -19 },
        { sound: "gm_muted_trumpet", low: 60, high: 79, loud: -21 },
        { sound: "gm_electric_guitar_jazz", low: 55, high: 76, loud: -19 },
        { sound: "gm_clarinet", low: 58, high: 79, loud: -21 },
        { sound: "saxello_vib", low: 53, high: 74, loud: -20 },
        { sound: "gm_flute", low: 65, high: 84, loud: -21 },
      ],
      2,
    );
    // Two at one piano would be in each other's way.
    const pianist = head.sound === "piano" || soloist.sound === "piano" ? "gm_electric_guitar_jazz" : chance.pick(["piano", "piano", "gm_epiano1"]);
    const guitarist = head.sound === "gm_electric_guitar_jazz" || soloist.sound === "gm_electric_guitar_jazz";
    const chords = pianist === "gm_electric_guitar_jazz" && guitarist ? "gm_epiano1" : pianist;
    const comping = chance.some(["x.....x.........", "..x.......x.....", "......x.....x...", "x...........x...", "..x...x.........", "x.........x....."], 4);
    song.part("chords", undefined, [`${comp(song, comping, "c5")}.clip(.8)`, `${song.player(chords, -28, 45, 74)}.velocity(rand.range(.7, 1))`, `${swing}.hpf(140).orbit(2).room(.2).roomsize(2).roomlp(6000).pan(.4)`]);
    const tune = { rhythms: ["x.x.x...x.x.x...", "..x.x.x.x...x...", "x.....x.x.......", "x.x.x.x.x.......", "x...x.x.....x...", "......x.x.x.x..."], plans: ["ABA.ABC.", "AB.CAB.D", "AABCAABD", "A.B.A.C."] };
    song.part("tune", ["theme", "bridge"], [
      `note(${song.both((bars) => writeTune(bars, key, chance, { ...tune, low: head.low, high: head.high, most: 6, slides: 0.3 }))}).clip(.95)`,
      `${song.player(head.sound, head.loud, head.low, head.high)}.velocity(rand.range(.8, 1)).release(.1)`,
      `${swing}.orbit(3).room(.25).roomsize(2.5).roomlp(6000).pan(.58)`,
    ]);
    const improvising = { low: soloist.low, high: soloist.high, rhythms: ["x.x.x.x.x.x.x.x.", "..x.x.x.x.x.x...", "x.x.x.x.x.......", "x...x.x.x.x.x...", "....x.x.x.x.x.x.", "x.x.....x.x.x..."], plans: ["AB.CDAE.", "A.BCD.EF", "ABC.DEF."], most: 5, slides: 0.45 };
    song.part("solo", ["solo"], [
      `note(${writeBars([...writeTune(song.theme, key, chance, improvising), ...writeTune(song.theme, key, chance, improvising)])}).clip(.95)`,
      `${song.player(soloist.sound, soloist.loud, soloist.low, soloist.high)}.velocity(rand.range(.75, 1)).release(.1)`,
      `${swing}.orbit(3).room(.25).roomsize(2.5).roomlp(6000).pan(.42)`,
    ]);
    song.part("bass", undefined, [`note(${song.both((bars) => walkingBass(bars, key, chance))}).clip(.9)`, `${song.player("gm_acoustic_bass", -19, 28, 48)}.velocity(rand.range(.85, 1)).release(.08)`, ".lpf(1800).orbit(4)"]);
    const snare = chance.some(["......x.........", "..............x.", "..........x.....", "..x...........x.", "................"], 4);
    song.drums(
      "drums",
      ["theme", "bridge", "solo", "outro"],
      [
        song.drum(kit, "rd", ["x...x.x.x...x.x."], -26.5, `.velocity("[.8 1 .6]*2")`),
        song.drum(kit, "hh", ["....x.......x..."], -29),
        song.drum(kit, chance.maybe(0.5) ? "rim" : "sd", snare, -27, ".velocity(rand.range(.5, 1))"),
        song.drum(kit, "bd", ["x...x...x...x..."], -27),
      ],
      [`.bank("${kit.bank}")${swing}.nudge(rand.range(0, .008))`, ".orbit(1).room(.18).roomsize(1.5).roomlp(7000)"],
    );
  },
};

const bossa: Style = {
  title: "Bossa nova",
  bpm: [118, 138],
  minor: 0.45,
  fade: 4,
  major: {
    theme: ["I^9 | I^9 | II13 | II13 | IIm9 | V7b9 | I^9 | V9sus", "I^9 | bIIIo7 | IIm9 | V13", "I^9 | VI7b9 | IIm9 | IVm6 | I^9 | II13 | IIm9 | V7b9"],
    bridge: ["IV^9 | IVm6 | IIIm7 | VI7b13 | IIm9 | V13 | I^9 | V7b9", "IVm9 | bVII13 | bIII^9 | bIII^9 | IIIm7 | VI7b9 | IIm9 | V7b9"],
  },
  changes: {
    theme: ["Im9 | Im9 | IVm9 | IVm9 | IIh7 | V7b9 | Im9 | V7b13", "Im9 | bVI^9 | IIh7 | V7b9", "Im9 | IV13 | bVII13 | bIII^9 | bVI^9 | IIh7 | V7b9 | Im6"],
    bridge: ["bIIIm9 | bVI13 | bII^9 | bII^9 | IIh7 | V7b9 | Im9 | V7b9", "IVm9 | bVII13 | bIII^9 | bVI^9 | IIh7 | V7b9 | Im9 | Im9"],
  },
  forms: ["intro theme theme bridge theme solo solo theme outro", "intro groove theme bridge theme solo break theme outro", "intro theme bridge solo solo bridge theme theme outro"],
  write(song) {
    const { chance, key } = song;
    const kit = chance.pick<Kit>([
      { bank: "RolandR8", bd: 1, hh: 0, rim: 0, sh: 0 },
      { bank: "AlesisSR16", bd: 0, hh: 0, rim: 0, sh: 0 },
      { bank: "YamahaRY30", bd: 2, hh: 1, rim: 0, sh: 0 },
    ]);
    const [singer, soloist] = chance.some(
      [
        { sound: "gm_flute", low: 65, high: 84, loud: -21 },
        { sound: "gm_vibraphone", low: 53, high: 72, loud: -20 },
        { sound: "piano", low: 65, high: 84, loud: -19 },
        { sound: "gm_electric_guitar_jazz", low: 57, high: 76, loud: -19 },
        { sound: "gm_clarinet", low: 58, high: 77, loud: -21 },
        { sound: "saxello_vib", low: 53, high: 74, loud: -20.5 },
      ],
      2,
    );
    const guitar = chance.pick([
      ["x..x..x...x..x..", "..x...x..x....x."],
      ["x.....x...x.....", "x..x....x..x...."],
      ["x...x.x...x...x.", "..x...x...x.x..."],
    ]);
    song.part("guitar", undefined, [`${comp(song, guitar, "a4")}.clip(.9)`, `${song.player("gm_acoustic_guitar_nylon", -27, 43, 70)}.velocity(rand.range(.75, 1)).release(.08)`, ".hpf(130).orbit(2).room(.2).roomsize(2).roomlp(6000).pan(.36)"]);
    if (chance.maybe(0.6)) {
      song.part("strings", ["bridge", "break", "outro"], [`chord(changes).anchor("${chance.pick(["c5", "e5"])}").voicing()`, `${song.player("gm_string_ensemble_1", -38, 48, 78)}.attack(.4).release(.5)`, `${WIDE}.hpf(250).lpf(3500).orbit(5).room(.4).roomsize(4).roomlp(5000)`]);
    }
    const rhythms = ["x.....x...x.....", "..x...x...x...x.", "x...x...x.x.....", "..x.x.x.......x.", "x.x...x.....x...", "x.........x.x..."];
    song.part("tune", ["theme", "bridge"], [
      `note(${song.both((bars) => writeTune(bars, key, chance, { low: singer.low, high: singer.high, rhythms, plans: ["ABA.ABC.", "AABCAABD", "AB.CAB.D"], most: 10, slides: 0.1 }))}).clip(.95)`,
      `${song.player(singer.sound, singer.loud, singer.low, singer.high)}.velocity(rand.range(.8, 1)).attack(.01).release(.15)`,
      ".orbit(3).room(.3).roomsize(3).roomlp(6000).delay(.12).delayfeedback(.25).pan(.58)",
    ]);
    song.part("solo", ["solo"], [
      `note(${writeBars(writeTune([...song.theme, ...song.theme], key, chance, { low: soloist.low, high: soloist.high, rhythms: ["x.x.x.x.x...x...", "..x.x.x.x.x.....", "x...x.x.x.x.....", "x.x.x.....x.x.x.", "......x.x.x.x..."], plans: ["AB.CAD.E", "A.BCA.DB", "ABC.ADE."], most: 6, slides: 0.3 }))}).clip(.95)`,
      `${song.player(soloist.sound, soloist.loud, soloist.low, soloist.high)}.velocity(rand.range(.75, 1)).attack(.005).release(.12)`,
      ".orbit(3).room(.3).roomsize(3).roomlp(6000).delay(.12).delayfeedback(.25).pan(.62)",
    ]);
    const figures = chance.pick([["r@6 5@2 5@6 a@2"], ["r@6 5@2 r@6 a@2", "r@6 5@2 5@6 r@2"], ["r@6 r@2 5@6 5@2"]]);
    song.part("bass", undefined, [`note(${song.both((bars) => bassFigure(bars, figures, key, chance))}).clip(.85)`, `${song.player("gm_acoustic_bass", -19.5, 28, 51)}.release(.08)`, ".lpf(1400).orbit(4)"]);
    song.drums(
      "drums",
      ["groove", "theme", "bridge", "solo", "outro"],
      [
        song.drum(kit, "rim", chance.pick([["x.....x.....x...", "....x.....x....."], ["x.....x...x.....", "..x.....x...x..."]]), -25),
        song.drum(kit, "sh", ["x.x.x.x.x.x.x.x."], -28, `.velocity("[.6 .5 1 .5]*2").pan(.66)`),
        song.drum(kit, "hh", ["....x.......x..."], -31),
        song.drum(kit, "bd", ["x.....x.x.....x."], -25, `.velocity("[1 .6]*2")`),
      ],
      [`.bank("${kit.bank}").nudge(rand.range(0, .007))`, ".orbit(1).room(.15).roomsize(1.5).roomlp(6500)"],
    );
  },
};

const lofi: Style = {
  title: "Lo-fi",
  bpm: [70, 86],
  minor: 0.5,
  fade: 4,
  major: {
    theme: ["IIm9 | V13 | I^9 | VIm9", "IV^9 | III7b13 | VIm9 | I9", "I^9 | VIm9 | IIm9 | V9sus", "IV^9 | IIIm7 | IIm9 | I^9", "I^9 | IVm6 | IIIm7 | VI7b13 | IIm9 | V13 | I^9 | V9sus"],
    bridge: ["IVm9 | bVII13 | I^9 | VI7b13", "VIm9 | VIm9 | II13 | V9sus", "IV^9 | IVm6 | IIIm7 | VI7b9"],
  },
  changes: {
    theme: ["Im9 | IVm9 | bVII13 | bIII^9", "Im9 | bVI^9 | IIh7 | V7b13", "Im9 | bVII13 | bVI^9 | V7b13", "bVI^9 | V7b13 | Im9 | bIII^9"],
    bridge: ["IVm9 | bVII13 | bIII^9 | V7b9", "bVI^9 | bVI^9 | Vm7 | Im9", "bII^9 | bII^9 | Im9 | V7b13"],
  },
  forms: ["intro groove theme bridge theme solo break outro", "intro theme groove bridge theme break solo outro", "groove theme solo bridge theme groove outro"],
  write(song) {
    const { chance, key } = song;
    const kit = chance.pick<Kit>([
      { bank: "EmuSP12", bd: chance.pick([0, 4, 5]), sd: chance.pick([0, 1, 2]), hh: 0, oh: 0, rim: 0 },
      { bank: "AkaiMPC60", bd: 0, sd: chance.pick([1, 2]), hh: 0, oh: 0, rim: 0 },
      { bank: "MPC1000", bd: chance.pick([1, 3]), sd: chance.pick([1, 3]), hh: chance.pick([0, 2]), oh: 0 },
      { bank: "RhythmAce", bd: chance.pick([0, 1]), sd: chance.pick([0, 1]), hh: 0, oh: 0 },
      { bank: "KorgMinipops", bd: chance.pick([0, 1]), sd: 0, hh: 0, oh: 0 },
    ]);
    const keys = chance.pick(["gm_epiano1", "fmpiano", "fmpiano", "piano", "gm_electric_guitar_jazz"]);
    const [lead, other] = chance.some(
      [
        { sound: "gm_vibraphone", low: 53, high: 72, loud: -23 },
        { sound: "gm_kalimba", low: 62, high: 81, loud: -23 },
        { sound: "gm_music_box", low: 65, high: 84, loud: -25 },
        { sound: "gm_flute", low: 65, high: 81, loud: -25 },
        { sound: "piano", low: 65, high: 84, loud: -22 },
        { sound: "gm_electric_guitar_jazz", low: 57, high: 76, loud: -22 },
        { sound: "gm_muted_trumpet", low: 60, high: 77, loud: -25 },
        { sound: "saxello_vib", low: 53, high: 74, loud: -24 },
      ].filter(({ sound }) => sound !== keys),
      2,
    );
    const swing = `.swingBy(${chance.pick([0.16, 0.2, 0.24, 0.28])}, 8)`;
    song.part("keys", undefined, [
      `${comp(song, chance.pick([[HELD], ["x.........x.....", HELD], ["x.....x.........", "x.........x....."], ["x..x............", "x.....x...x....."]]), chance.pick(["c5", "d5", "e5"]))}`,
      `${song.player(keys, -26, 45, 78)}.velocity(rand.range(.8, 1)).attack(.01).release(.3)`,
      // A tape that does not run quite evenly.
      `.vib(${chance.pick([0.4, 0.5, 0.7])}).vibmod(.08).hpf(150).lpf(${chance.pick([2600, 3400, 4200])})${swing}`,
      ".orbit(2).room(.3).roomsize(3).roomlp(4500)",
    ]);
    song.part("strings", ["bridge", "break"], [`chord(changes).anchor("g5").voicing()`, `${song.player(chance.pick(["gm_string_ensemble_1", "gm_synth_strings_1", "gm_voice_oohs"]), -38, 50, 82)}.attack(.5).release(.6)`, `${WIDE}.hpf(300).lpf(2400).orbit(5).room(.5).roomsize(5).roomlp(4000)`]);
    const rhythms = ["x..x..x.x.......", "..x.x..x..x.....", "x.....x.x...x...", "....x.x.x..x....", "x...x..x..x.....", "......x.x.x....."];
    const line = { rhythms, plans: ["A.B.A.C.", "AB..AC..", "ABA.ABC.", "A.BCA.D."], most: 6, slides: 0.12 };
    const echo = ".orbit(3).room(.35).roomsize(3.5).roomlp(4500).delay(.25).delayfeedback(.35)";
    song.part("tune", ["theme", "bridge"], [`note(${song.both((bars) => writeTune(bars, key, chance, { ...line, low: lead.low, high: lead.high }))})`, `${song.player(lead.sound, lead.loud, lead.low, lead.high)}.velocity(rand.range(.75, 1)).release(.2)`, `.lpf(5500)${swing}`, `${echo}.pan(.6)`]);
    song.part("solo", ["solo"], [`note(${writeBars(writeTune(song.theme, key, chance, { ...line, low: other.low, high: other.high, slides: 0.25 }))})`, `${song.player(other.sound, other.loud, other.low, other.high)}.velocity(rand.range(.75, 1)).release(.2)`, `.lpf(5500)${swing}`, `${echo}.pan(.4)`]);
    song.part("bass", ["groove", "theme", "bridge", "solo", "outro"], [
      `note(${song.both((bars) => bassFigure(bars, chance.some(["r@6 ~ r r@4 5@2 a@2", "r@7 o r@4 ~@2 a@2", "r@10 5@4 a@2", "r@3 r@5 ~@2 5@4 a@2", "r@6 r@4 5@4 a@2"], 2), key, chance))}).clip(.92)`,
      `${song.player(chance.pick(["gm_acoustic_bass", "gm_electric_bass_finger", "gm_fretless_bass"]), -19, 28, 51)}.release(.08)`,
      `.lpf(${chance.pick([500, 700, 900])})${swing}.orbit(4)`,
    ]);
    const kick = chance.pick([
      ["x......x..x.....", "x......x..x..x.."],
      ["x.......x.x.....", "x..x......x....."],
      ["x.....x...x.....", "x.....x...x..x.."],
      ["x..x....x.......", "x..x......x....."],
    ]);
    song.drums(
      "drums",
      ["groove", "theme", "bridge", "solo"],
      [
        song.drum(kit, "bd", [...kick, ...kick, ...kick, kick[0], "x..x...x..x...x."], -17.5, song.duck([{ orbit: 2, attack: 0.18, depth: 0.35 }])),
        song.drum(kit, "sd", ["....x.......x..."], -20.5, ".late(.004)"),
        song.drum(kit, "sd", [".......x........", ".......x.x......", "................", ".........x.....x"], -32),
        song.drum(kit, "hh", chance.pick([["x.x.x.x.x.x.x.x."], ["x.x.x.xxx.x.x.x."], ["x.xxx.x.x.xxx.x."]]), -29, ".velocity(rand.range(.45, 1)).pan(.56)"),
        song.drum(kit, "oh", ["................", "..............x."], -30, ".clip(.5)"),
      ],
      [`.bank("${kit.bank}").lpf(${chance.pick([7000, 9000, 11000])})${swing}`, ".orbit(1).room(.12).roomsize(1.2).roomlp(4000)"],
    );
    song.part("dust", undefined, [`s("crackle*4").density(${chance.pick([0.03, 0.05, 0.08])})`, `.gain(${song.gain("crackle", -36)}).hpf(500).orbit(5)`]);
  },
};

const house: Style = {
  title: "Deep house",
  trim: -2,
  bpm: [118, 124],
  minor: 1,
  fade: 8,
  changes: {
    theme: ["Im9 | Im9 | IVm9 | IVm9", "Im9 | bVI^9 | IVm9 | Vm7", "bVI^9 | Vm7 | Im9 | Im9", "Im9 | bIII^9 | IVm9 | bVI^9", "IVm9 | Vm7 | Im9 | bIII^9"],
    bridge: ["bVI^9 | bVI^9 | Vm7 | Im9", "IVm9 | IVm9 | bVI^9 | V7b13", "bVI^9 | bVII13 | Im9 | Im9"],
  },
  forms: ["intro groove groove theme theme break bridge theme theme groove outro", "intro groove theme theme break solo theme theme bridge groove outro", "intro groove theme bridge break theme theme solo groove outro"],
  write(song) {
    const { chance, key } = song;
    const kit = chance.pick<Kit>([
      { bank: "RolandTR909", bd: chance.pick([0, 1, 2, 3]), cp: 0, hh: chance.pick([0, 1]), oh: chance.pick([0, 1]), rim: 0, cr: 0 },
      { bank: "RolandTR707", bd: chance.pick([0, 1]), cp: 0, hh: 0, oh: 0, rim: 0, cr: 0 },
      { bank: "RolandTR909", bd: 0, cp: 0, hh: 0, oh: 1, rim: 0, cr: 0 },
    ]);
    const stab = chance.pick(["gm_epiano1", "piano", "gm_drawbar_organ", "gm_percussive_organ", "fmpiano"]);
    const lead = chance.pick([
      { sound: "gm_vibraphone", low: 55, high: 72, loud: -21 },
      { sound: "gm_marimba", low: 60, high: 79, loud: -21 },
      { sound: "gm_flute", low: 65, high: 82, loud: -23 },
      { sound: "gm_kalimba", low: 62, high: 81, loud: -21 },
      { sound: "gm_muted_trumpet", low: 60, high: 77, loud: -23 },
    ]);
    const pad = chance.pick(["gm_synth_strings_1", "gm_string_ensemble_1", "gm_pad_halo", "gm_voice_oohs"]);
    song.part("pad", undefined, [`chord(changes).anchor("${chance.pick(["e5", "g5"])}").voicing()`, `${song.player(pad, -37, 48, 80)}.attack(.3).release(.4)`, `${WIDE}.hpf(280).lpf(sine.range(900, ${chance.pick([3600, 4800])}).slow(16)).orbit(5).room(.5).roomsize(5).roomlp(5000)`]);
    song.part("stabs", ["groove", "theme", "bridge", "break", "solo"], [
      comp(song, chance.pick([["x..x..x...x..x..", "..x..x....x..x.."], ["..x...x...x...x."], ["x.....x..x......", "x..x......x..x.."], ["...x..x....x..x.", "...x..x........."]]), chance.pick(["c5", "e5"])),
      `.clip(${chance.pick([0.4, 0.55, 0.7])})${song.player(stab, -25, 45, 78)}.velocity(rand.range(.75, 1)).release(.08)`,
      `.hpf(200).lpf(${chance.pick([3500, 5000, 6500])}).orbit(2).room(.25).roomsize(3).roomlp(5000).delay(${chance.pick([0.2, 0.3])}).delayfeedback(.4).pan(.44)`,
    ]);
    const rhythms = ["x..x..x.........", "..x..x....x.....", "x.....x..x......", "...x..x...x.....", "x..x......x..x..", "......x..x..x..."];
    song.part("tune", ["theme", "bridge", "solo"], [
      `note(${song.both((bars) => writeTune(bars, key, chance, { low: lead.low, high: lead.high, rhythms, plans: ["A.A.B.C.", "A.B.A.C.", "AB..AC..", "A..BA..C"], most: 4, slides: 0.05 }))})`,
      `${song.player(lead.sound, lead.loud, lead.low, lead.high)}.velocity(rand.range(.8, 1)).release(.15)`,
      ".hpf(300).orbit(3).room(.35).roomsize(4).roomlp(5500).delay(.35).delayfeedback(.45).pan(.6)",
    ]);
    const figures = chance.some(["r@2 ~ r@2 ~ o ~ r@2 ~@2 7@2 o@2", "~@2 r@2 ~@2 r@2 ~@2 r@2 ~@2 o@2", "r@3 r@3 ~@2 o@2 ~ 7@3 5@2", "~@2 r@2 ~ r ~@2 r@2 o ~ 5@2 7@2", "r@3 ~@3 r@2 ~@2 r@3 ~ a@2"], 1);
    const bass = chance.pick(["gm_synth_bass_1", "gm_electric_bass_finger", "triangle", "sawtooth"]);
    song.part("bass", ["groove", "theme", "bridge", "solo"], [
      `note(${song.both((bars) => bassFigure(bars, figures, key, chance, 29))}).clip(.85)`,
      `${song.player(bass, bass === "sawtooth" ? -13 : -14.5, 29, 53)}.attack(.004).release(.05)`,
      bass === "sawtooth" ? ".lpf(260).lpenv(2.2).lpdecay(.14).lpsustain(.2).lpq(3).orbit(4)" : `.lpf(${chance.pick([500, 700, 900])}).orbit(4)`,
    ]);
    song.drums(
      "kick",
      ["intro", "groove", "theme", "bridge", "solo", "outro"],
      [song.drum(kit, "bd", ["x...x...x...x..."], -15.5, song.duck([
        { orbit: 5, attack: 0.22, depth: 0.7 },
        { orbit: 2, attack: 0.14, depth: 0.45 },
        { orbit: 4, attack: 0.12, depth: 0.6 },
      ]))],
      [`.bank("${kit.bank}").orbit(1)`],
    );
    song.drums(
      "drums",
      ["intro", "groove", "theme", "bridge", "solo", "outro"],
      [
        song.drum(kit, "cp", ["....x.......x..."], -21.5),
        song.drum(kit, "oh", ["..x...x...x...x."], -24.5, ".clip(.7)"),
        song.drum(kit, "hh", ["xxxxxxxxxxxxxxxx"], -30, `.velocity("[.7 .35 1 .45]*4").pan(sine.range(.42, .58).slow(5))`),
        song.drum(kit, "rim", chance.pick([["...x..x....x..x."], ["x..x..x...x....."], ["......x..x....x.", "...x......x..x.."]]), -29, ".pan(.68)"),
      ],
      [`.bank("${kit.bank}")${chance.pick([".swingBy(.08, 8)", ".swingBy(.14, 8)", ".swingBy(.18, 8)"])}`, ".orbit(1).room(.1).roomsize(1.5).roomlp(6000)"],
    );
    song.part("crash", undefined, [song.drum(kit, "cr", [HELD], -23), `.bank("${kit.bank}")${song.accent(["groove", "theme", "break"])}`, ".hpf(400).orbit(1)"]);
  },
};

const disco: Style = {
  title: "Disco",
  trim: -0.5,
  bpm: [108, 119],
  minor: 0.6,
  fade: 4,
  major: {
    theme: ["IV^9 | IIIm7 | IIm9 | I^9", "I^9 | VIm9 | IIm9 | V9sus", "IV^9 | V9sus | IIIm7 | VIm9"],
    bridge: ["VIm9 | II13 | IIm9 | V9sus", "IV^9 | III7b13 | VIm9 | II13"],
  },
  changes: {
    theme: ["Im9 | IV13", "Im9 | bVII13 | bVI^9 | Vm7", "IVm9 | bVII13 | bIII^9 | bVI^9", "Im9 | Im9 | IVm9 | V7b13"],
    bridge: ["bVI^9 | bVII13 | Im9 | Im9", "IVm9 | Vm7 | bVI^9 | V7b13"],
  },
  forms: ["intro groove theme theme bridge theme break solo theme theme outro", "intro groove theme bridge theme solo break theme theme outro"],
  write(song) {
    const { chance, key } = song;
    const kit = chance.pick<Kit>([
      { bank: "LinnDrum", bd: 0, sd: chance.pick([0, 1, 2]), cp: 0, hh: chance.pick([0, 1]), oh: 0, cr: 0, tb: 0 },
      { bank: "OberheimDMX", bd: chance.pick([0, 1]), sd: chance.pick([0, 1]), cp: 0, hh: 0, oh: 0, cr: 0, tb: 0 },
      { bank: "RolandTR707", bd: chance.pick([0, 1]), sd: chance.pick([0, 1]), cp: 0, hh: 0, oh: 0, cr: 0, tb: 0 },
    ]);
    const latin: Kit = { bank: "RolandTR727", perc: chance.pick([0, 1, 2, 3]) };
    const lead = chance.pick([
      { sound: "gm_flute", low: 67, high: 84, loud: -20 },
      { sound: "gm_brass_section", low: 58, high: 76, loud: -20.5 },
      { sound: "gm_vibraphone", low: 55, high: 72, loud: -19 },
      { sound: "gm_string_ensemble_1", low: 65, high: 84, loud: -20.5 },
      { sound: "gm_muted_trumpet", low: 60, high: 79, loud: -20.5 },
    ]);
    song.part("strings", undefined, [`chord(changes).anchor("g5").voicing()`, `${song.player("gm_string_ensemble_1", -36, 50, 82)}.attack(.12).release(.3)`, `${WIDE}.hpf(300).lpf(4500).orbit(5).room(.35).roomsize(3.5).roomlp(6000)`]);
    song.part("keys", ["groove", "theme", "bridge", "break", "solo"], [
      comp(song, chance.pick([["x.....x...x....."], ["x..x......x....."], ["..x..x....x..x.."]]), "c5"),
      `.clip(.7)${song.player(chance.pick(["gm_epiano1", "piano", "fmpiano"]), -26, 45, 76)}.velocity(rand.range(.8, 1)).release(.1)`,
      ".hpf(200).orbit(2).room(.2).roomsize(2).roomlp(6000).pan(.38)",
    ]);
    const picker = chance.pick(["gm_electric_guitar_clean", "gm_clavinet", "gm_electric_guitar_muted"]);
    song.part("guitar", ["groove", "theme", "solo", "bridge"], [
      comp(song, chance.pick([["..xx..x...xx..x.", "..xx..x..x.x..x."], ["x.xx..xx..xx..x."], ["....x..x....x.xx", "....x..x..x.x..."]]), "g5"),
      `.clip(.35)${song.player(picker, -28, 52, 82)}.velocity(rand.range(.6, 1)).release(.03)`,
      ".hpf(500).orbit(2).room(.15).roomsize(2).roomlp(6000).pan(.68)",
    ]);
    song.part("tune", ["theme", "bridge", "solo"], [
      `note(${song.both((bars) => writeTune(bars, key, chance, { low: lead.low, high: lead.high, rhythms: ["x..x.x..x.......", "..x.x.x...x..x..", "x.....x.x..x....", "x.x...x...x.....", "x...x..x..x.x...", "x..x..x...x....."], plans: ["AB.CAB.D", "ABA.ABC.", "A.B.A.C."], most: 6, slides: 0.12 }))}).clip(.92)`,
      `${song.player(lead.sound, lead.loud, lead.low, lead.high)}.velocity(rand.range(.85, 1)).release(.12)`,
      ".hpf(250).orbit(3).room(.3).roomsize(3).roomlp(6000).delay(.15).delayfeedback(.3).pan(.54)",
    ]);
    const figures = chance.pick([["r@2 o@2 r@2 o@2 r@2 o@2 r@2 o@2"], ["r@2 o@2 r o r@2 o@2 7 o 5@2 a@2"], ["r ~ o r ~ r o ~ r ~ o r 5@2 a@2"], ["r@3 r ~@2 o@2 r@2 ~ 7 o@2 a@2"]]);
    song.part("bass", ["groove", "theme", "bridge", "solo", "outro"], [`note(${song.both((bars) => bassFigure(bars, figures, key, chance))}).clip(.8)`, `${song.player(chance.pick(["gm_electric_bass_finger", "gm_slap_bass_1"]), -18.5, 28, 52)}.release(.04)`, ".lpf(1600).orbit(4)"]);
    const fill = ["x...x...x...x...", "....x.......x..."];
    song.drums(
      "drums",
      ["intro", "groove", "theme", "bridge", "solo", "outro"],
      [
        song.drum(kit, "bd", [fill[0]], -17, song.duck([{ orbit: 5, attack: 0.12, depth: 0.4 }, { orbit: 4, attack: 0.12, depth: 0.35 }])),
        song.drum(kit, "sd", [...Array(7).fill(fill[1]), "....x..x....x.xx"], -20.5),
        song.drum(kit, "cp", [fill[1]], -26),
        song.drum(kit, "hh", ["xxxxxxxxxxxxxxxx"], -30, `.velocity("[1 .4 .7 .4]*4").pan(.45)`),
        song.drum(kit, "oh", ["..x...x...x...x."], -26, ".clip(.7).pan(.45)"),
        song.drum(kit, "tb", ["....x.......x..."], -30, ".pan(.7)"),
      ],
      [`.bank("${kit.bank}")`, ".orbit(1).room(.14).roomsize(1.5).roomlp(6500)"],
    );
    song.part("congas", ["theme", "solo", "break"], [song.drum(latin, "perc", chance.pick([["..x..x.x..x..xx.", "..x..x....x.x.x."], ["x..x..x...x.x..."]]), -28, ".velocity(rand.range(.5, 1))"), `.bank("${latin.bank}").pan(.3).orbit(1).room(.14).roomsize(1.5).roomlp(6500)`]);
    song.part("crash", undefined, [song.drum(kit, "cr", [HELD], -23), `.bank("${kit.bank}")${song.accent(["groove", "theme", "break"])}`, ".hpf(400).orbit(1)"]);
  },
};

const dub: Style = {
  title: "Dub",
  trim: 0.5,
  bpm: [68, 78],
  minor: 0.85,
  fade: 4,
  major: { theme: ["I | IV", "I | VIm | IV | V", "IIm7 | V7 | I | I"], bridge: ["IV | V | I | VIm", "VIm | VIm | IV | V"] },
  changes: { theme: ["Im7 | IVm7", "Im7 | bVII", "Im7 | Im7 | IVm7 | Vm7", "Im7 | bVI^7 | bVII | Im7"], bridge: ["IVm7 | IVm7 | Im7 | Im7", "bVI^7 | bVII | Im7 | Im7", "bIII | bVII | IVm7 | Vm7"] },
  forms: ["intro groove theme groove bridge solo break theme outro", "intro theme groove solo break groove theme outro", "groove theme bridge break solo groove theme outro"],
  write(song) {
    const { chance, key } = song;
    const kit = chance.pick<Kit>([
      { bank: "LinnDrum", bd: 0, sd: 1, rim: 0, hh: 0, oh: 0 },
      { bank: "OberheimDMX", bd: 0, sd: 0, rim: 0, hh: 0, oh: 0 },
      { bank: "RolandR8", bd: 0, sd: 2, rim: 0, hh: 0, oh: 0 },
      { bank: "EmuSP12", bd: 0, sd: 0, rim: 0, hh: 0, oh: 0 },
    ]);
    const lead = chance.pick([
      { sound: "harmonica", low: 58, high: 74, loud: -23 },
      { sound: "gm_trombone", low: 48, high: 66, loud: -22 },
      { sound: "gm_accordion", low: 60, high: 77, loud: -25 },
      { sound: "gm_muted_trumpet", low: 60, high: 77, loud: -24 },
      { sound: "gm_flute", low: 65, high: 81, loud: -24 },
    ]);
    // The offbeats, with an echo thrown on one now and then.
    song.part("skank", undefined, [
      comp(song, ["..x...x...x...x."], "a4"),
      `.clip(.4)${song.player(chance.pick(["gm_electric_guitar_clean", "piano", "gm_clavinet"]), -27, 45, 72)}.velocity("[.8 1]*2").release(.04)`,
      `.hpf(350).lpf(5500).orbit(2).delay("<.05!3 [.05 .5]>").delayfeedback(.5).room(.2).roomsize(3).roomlp(4000).pan(.4)`,
    ]);
    song.part("organ", ["groove", "theme", "bridge", "solo"], [
      comp(song, [chance.pick(["..xx..xx..xx..xx", "..xx...x..xx...x", ".xx..xx..xx..xx."])], "e4"),
      `.clip(.6)${song.player(chance.pick(["gm_drawbar_organ", "gm_percussive_organ"]), -26, 45, 68)}.velocity(rand.range(.6, 1)).release(.03)`,
      ".hpf(250).lpf(2800).orbit(2).room(.2).roomsize(3).roomlp(4000).pan(.64)",
    ]);
    song.part("tune", ["theme", "bridge", "solo"], [
      `note(${song.both((bars) => writeTune(bars, key, chance, { low: lead.low, high: lead.high, rhythms: ["x...x.x.........", "..x.x...x.......", "x.....x.x.x.....", "....x.x.x...x...", "x.x.x..........."], plans: ["A...B...", "AB..A.C.", "A.B...C.", "A.A.B..."], most: 6 }))}).clip(.95)`,
      `${song.player(lead.sound, lead.loud, lead.low, lead.high)}.attack(.02).release(.15)`,
      ".hpf(250).lpf(4800).orbit(3).delay(.45).delayfeedback(.55).room(.35).roomsize(5).roomlp(3500).pan(.55)",
    ]);
    const figures = chance.some(["r@4 ~@2 r@2 5@3 ~ r@4", "~@4 r@2 r@2 5@2 7@2 r@4", "r@3 r@3 5@4 ~@2 3@2 a@2", "r@2 r@2 ~@2 5@2 r@4 ~@2 a@2", "r@6 5@2 7@2 5@2 ~@4"], chance.pick([1, 2]));
    song.part("bass", ["groove", "theme", "bridge", "solo", "break", "outro"], [`note(${song.both((bars) => bassFigure(bars, figures, key, chance))}).clip(.92)`, `${song.player(chance.pick(["gm_electric_bass_finger", "gm_fretless_bass", "triangle"]), -16.5, 28, 51)}.attack(.006).release(.06)`, `.lpf(${chance.pick([320, 420, 550])}).orbit(4)`]);
    const kick = chance.pick([["....x.......x..."], ["x...x...x...x..."], ["x.......x......."]])[0];
    const rolls = ["....x.......x...", "....x.......x...", "....x.......x...", "....x.....x.x.xx"];
    song.drums(
      "drums",
      ["groove", "theme", "bridge", "solo", "outro"],
      [
        song.drum(kit, "bd", [kick], -17),
        song.drum(kit, "rim", rolls, -21, `.delay("<0 0 0 .45>").delayfeedback(.6)`),
        song.drum(kit, "sd", ["................", "................", "................", "..............x."], -24, ".delay(.5).delayfeedback(.6)"),
        song.drum(kit, "hh", ["x.x.x.x.x.x.x.x."], -28, `.velocity("[.5 1 .6 .9]*2")`),
        song.drum(kit, "oh", ["................", "......x........."], -29, ".clip(.8)"),
      ],
      [`.bank("${kit.bank}").swingBy(.12, 8).lpf(10000)`, ".orbit(1).room(.25).roomsize(4).roomlp(4000).pan(.5)"],
    );
  },
};

const synthwave: Style = {
  title: "Synthwave",
  bpm: [84, 112],
  minor: 1,
  fade: 4,
  changes: {
    theme: ["Im | bVI^7 | bIII | bVII", "Im9 | Im9 | bVI^9 | bVII", "bVI^9 | bVII | Im | Im", "Im | IVm9 | bVI^7 | bVII", "Im9 | bIII | bVII | IVm9"],
    bridge: ["IVm9 | bVI^7 | bVII | bVII", "bVI^7 | bIII | bVII | Im", "bVI^9 | bVI^9 | Vm7 | V7b13"],
  },
  forms: ["intro groove theme bridge theme break theme outro", "intro groove theme theme bridge break theme theme outro", "intro theme groove bridge theme break solo theme outro"],
  write(song) {
    const { chance, key } = song;
    const kit = chance.pick<Kit>([
      { bank: "LinnDrum", bd: 0, sd: 2, hh: 1, oh: 0, cr: 0 },
      { bank: "OberheimDMX", bd: 0, sd: 1, hh: 0, oh: 0, cr: 0 },
      { bank: "RolandTR707", bd: 1, sd: 1, hh: 0, oh: 0, cr: 0 },
    ]);
    song.part("pad", undefined, [
      `chord(changes).anchor("${chance.pick(["c5", "e5"])}").voicing()`,
      `${song.player("sawtooth", -35, 45, 78)}.attack(.25).release(.5)`,
      `${WIDE}.hpf(220).lpf(sine.range(700, ${chance.pick([3000, 4200])}).slow(${chance.pick([8, 16])})).orbit(5).room(.5).roomsize(5).roomlp(6000)`,
    ]);
    const arp = chance.pick(["0 1 2 3 4 3 2 1", "0 2 1 3 2 4 3 1", "0 1 2 4 2 1 3 2", "0 2 4 6 4 2 3 1"]);
    song.part("arp", ["intro", "groove", "theme", "break", "solo", "outro"], [
      `n("[${arp}]*2").chord(changes).anchor("${chance.pick(["c4", "g4"])}").mode("above").voicing()`,
      `.clip(.6)${song.player(chance.pick(["sawtooth", "square"]), -27, 45, 90)}.velocity("[1 .7 .85 .7]*4").decay(.12).sustain(.15).release(.05)`,
      `.hpf(300).lpf(sine.range(700, ${chance.pick([2600, 3600])}).slow(${chance.pick([16, 32])})).lpq(2)`,
      ".orbit(2).delay(.35).delayfeedback(.45).room(.25).roomsize(3).roomlp(6000).pan(sine.range(.3, .7).slow(3))",
    ]);
    const lead = chance.pick(["sawtooth", "square", "gm_synth_strings_2", "triangle"]);
    song.part("tune", ["theme", "bridge", "solo"], [
      `note(${song.both((bars) => writeTune(bars, key, chance, { low: 62, high: 81, rhythms: ["x.......x...x...", "x...........x...", "x..x..x.........", "x..x..x...x.....", "x.....x...x.x...", "....x.......x..."], plans: ["ABACABAD", "AB.CAB.D", "AABCAABD", "A.B.A.C."], most: 12 }))}).clip(.95)`,
      `${song.player(lead, lead === "triangle" ? -21 : -23, 62, 81)}.attack(.02).release(.25).vib(5).vibmod(.12)`,
      ".hpf(250).lpf(4800).orbit(3).delay(.4).delayfeedback(.45).room(.4).roomsize(4).roomlp(6000).pan(.52)",
    ]);
    const figures = [chance.pick(["r@2 r@2 r@2 r@2 r@2 r@2 r@2 r@2", "r r o r r r o r r r o r r r o r", "r@3 r@3 r@2 r@3 r@3 o@2", "r@2 r r r@2 r r r@2 r r r@2 o o"])];
    song.part("bass", ["groove", "theme", "bridge", "solo", "outro"], [`note(${song.both((bars) => bassFigure(bars, figures, key, chance, 29))}).clip(.75)`, `${song.player("sawtooth", -15.5, 29, 53)}.release(.04)`, `.lpf(${chance.pick([280, 360, 450])}).lpenv(1.8).lpdecay(.12).lpsustain(.3).lpq(2).orbit(4)`]);
    const snare = ["....x.......x...", "....x.......x...", "....x.......x...", "....x.......x..."];
    const kick = chance.pick(["x...x...x...x...", "x.......x.......", "x.....x.x......."]);
    song.drums(
      "drums",
      ["groove", "theme", "bridge", "solo"],
      [
        song.drum(kit, "bd", [kick], -16, song.duck([{ orbit: 5, attack: 0.18, depth: 0.55 }, { orbit: 4, attack: 0.18, depth: 0.45 }])),
        song.drum(kit, "sd", [...snare, ...snare.slice(1), "....x.....x.xxxx"], -18.5, ".room(.5)"),
        song.drum(kit, "hh", [chance.pick(["x.x.x.x.x.x.x.x.", "xxxxxxxxxxxxxxxx"])], -26, ".velocity(rand.range(.55, 1)).pan(.56)"),
      ],
      [`.bank("${kit.bank}")`, ".orbit(1).room(.12).roomsize(2.5).roomlp(7000)"],
    );
    song.part("crash", undefined, [song.drum(kit, "cr", [HELD], -23), `.bank("${kit.bank}")${song.accent(["groove", "theme", "break"])}`, ".hpf(400).orbit(1)"]);
  },
};

const ambient: Style = {
  title: "Ambient",
  bpm: [60, 72],
  minor: 0.4,
  fade: 4,
  major: { theme: ["I^9 | I^9 | IV^9 | IV^9", "Iadd9 | VIm9 | IV^9 | Iadd9", "IV^9 | I^9 | VIm11 | V9sus"], bridge: ["VIm9 | VIm9 | IIm9 | IV^9", "bVII^9 | bVII^9 | IV^9 | IV^9"] },
  changes: { theme: ["Im9 | Im9 | bVI^9 | bVI^9", "Im9 | bIII^9 | bVI^9 | IVm9", "bVI^9 | bVII69 | Im9 | Im9"], bridge: ["IVm9 | IVm9 | bVI^9 | bVII69", "bIII^9 | bVII69 | IVm9 | IVm9"] },
  forms: ["intro theme bridge theme solo outro", "intro theme solo bridge theme outro", "intro solo theme bridge solo outro"],
  write(song) {
    const { chance, key } = song;
    const pads = chance.some(["gm_synth_strings_1", "gm_string_ensemble_1", "gm_pad_halo", "gm_choir_aahs", "gm_voice_oohs"], 2);
    song.part("pad", undefined, [`chord(changes).anchor("e5").voicing()`, `${song.player(pads[0], -29, 48, 78)}.attack(1.2).release(2)`, `${WIDE}.hpf(180).lpf(sine.range(1200, 4500).slow(12)).orbit(5).room(.6).roomsize(8).roomlp(7000)`]);
    song.part("haze", ["bridge", "solo", "outro"], [`chord(changes).anchor("c6").voicing()`, `${song.player(pads[1], -34, 55, 79)}.attack(1.8).release(2)`, `${WIDE}.hpf(400).lpf(5000).orbit(5).room(.6).roomsize(8).roomlp(7000)`]);
    const lead = chance.pick([
      { sound: "piano", low: 60, high: 84, loud: -19 },
      { sound: "gm_epiano1", low: 60, high: 82, loud: -21 },
      { sound: "gm_celesta", low: 55, high: 76, loud: -23 },
      { sound: "gm_vibraphone", low: 53, high: 72, loud: -22 },
      { sound: "gm_orchestral_harp", low: 60, high: 82, loud: -21 },
    ]);
    song.part("tune", ["theme", "bridge", "solo"], [
      `note(${song.both((bars) => writeTune(bars, key, chance, { low: lead.low, high: lead.high, rhythms: ["x.......x.......", "x...........x...", "....x.......x...", "x...x...x.......", "x.....x........."], plans: ["AB.CA.D.", "A.B.A.C.", "ABACA.D."], most: 16 }))})`,
      `${song.player(lead.sound, lead.loud, lead.low, lead.high)}.velocity(rand.range(.65, 1)).release(1.5)`,
      ".orbit(3).room(.6).roomsize(7).roomlp(5000).delay(.35).delayfeedback(.5).pan(.56)",
    ]);
    const bells = chance.pick([
      { sound: "gm_celesta", low: 60, high: 84 },
      { sound: "gm_music_box", low: 65, high: 88 },
      { sound: "gm_kalimba", low: 65, high: 88 },
      { sound: "gm_orchestral_harp", low: 60, high: 84 },
    ]);
    song.part("bells", ["theme", "solo", "outro"], [
      `n(irand(8).segment(8)).chord(changes).anchor("${chance.pick(["c5", "g4"])}").mode("above").voicing().degradeBy(${chance.pick([0.5, 0.6, 0.7])})`,
      `${song.player(bells.sound, -25, bells.low, bells.high)}.velocity(rand.range(.4, 1)).release(.8)`,
      ".hpf(400).orbit(2).delay(.5).delayfeedback(.55).room(.5).roomsize(6).roomlp(6000).pan(rand.range(.2, .8))",
    ]);
    song.part("bass", ["theme", "bridge", "solo", "outro"], [`note(${song.both((bars) => bassFigure(bars, ["r@16"], key, chance, 31))})`, `${song.player("triangle", -20, 31, 43)}.attack(.3).release(1)`, ".lpf(260).orbit(4)"]);
    song.part("waves", undefined, [`s("pink").gain(${song.gain("pink", -34)}).attack(.6).release(1)`, ".hpf(300).lpf(sine.range(400, 1800).slow(5)).pan(sine.range(.25, .75).slow(7)).orbit(5)"]);
  },
};

const rnb: Style = {
  title: "R&B",
  trim: -0.5,
  bpm: [66, 90],
  minor: 0.6,
  fade: 4,
  major: {
    theme: ["IV^9 | IIIm7 | VIm9 | I9", "IIm9 | IIIm7 | IV^9 | V9sus", "I^9 | IIIm7 | IV^9 | IVm6", "IV^9 | III7b13 | VIm9 | Vm9"],
    bridge: ["IIm9 | V13 | IIIm7 | VI7b13", "IVm9 | bVII13 | IIIm7 | VIm9", "bVI^9 | bVII13 | I^9 | I^9"],
  },
  changes: {
    theme: ["Im9 | IVm9 | bVI^9 | V7b13", "bVI^9 | Vm7 | Im9 | bIII^9", "IVm9 | Vm7 | Im9 | Im9", "Im9 | bIII^9 | IVm9 | bVII13"],
    bridge: ["bVI^9 | bVII13 | Im9 | bIII^9", "IVm9 | V7b13 | Im9 | bVII13", "bII^9 | bII^9 | IVm9 | V7b13"],
  },
  forms: ["intro groove theme bridge theme solo break theme outro", "intro theme groove theme bridge theme solo theme outro", "groove theme theme bridge break theme solo theme outro"],
  write(song) {
    const { chance, key } = song;
    const kit = chance.pick<Kit>([
      { bank: "RolandTR808", bd: chance.pick([1, 4]), cp: 0, hh: 0, oh: 0, rim: 0 },
      { bank: "AkaiMPC60", bd: 0, sd: chance.pick([1, 2]), hh: 0, oh: 0, rim: 0 },
      { bank: "EmuSP12", bd: chance.pick([0, 4, 5]), sd: chance.pick([0, 1, 2]), hh: 0, oh: 0, rim: 0 },
    ]);
    const back = kit.sd === undefined ? "cp" : "sd";
    const [lead, other] = chance.some(
      [
        { sound: "saxello_vib", low: 53, high: 74, loud: -21 },
        { sound: "gm_electric_guitar_jazz", low: 57, high: 76, loud: -20 },
        { sound: "gm_electric_guitar_clean", low: 57, high: 76, loud: -21 },
        { sound: "gm_flute", low: 65, high: 81, loud: -23 },
        { sound: "gm_voice_oohs", low: 60, high: 77, loud: -21 },
        { sound: "gm_soprano_sax", low: 60, high: 78, loud: -23 },
      ],
      2,
    );
    const swing = `.swingBy(${chance.pick([0.1, 0.16, 0.22])}, 8)`;
    song.part("keys", undefined, [
      comp(song, chance.pick([["x.........x.....", HELD], ["x..x......x.....", "x.........x..x.."], ["x.....x.........", "..x...x...x....."]]), chance.pick(["c5", "e5"])),
      `${song.player(chance.pick(["gm_epiano1", "gm_epiano2", "fmpiano"]), -25, 45, 77)}.velocity(rand.range(.8, 1)).attack(.006).release(.3)`,
      `.hpf(140).lpf(${chance.pick([3800, 4800])})${swing}.orbit(2).room(.3).roomsize(3).roomlp(5000)`,
    ]);
    song.part("pad", ["bridge", "break", "theme"], [`chord(changes).anchor("g5").voicing()`, `${song.player(chance.pick(["gm_synth_strings_1", "gm_choir_aahs", "gm_pad_halo"]), -38, 50, 82)}.attack(.4).release(.6)`, `${WIDE}.hpf(300).lpf(3600).orbit(5).room(.5).roomsize(5).roomlp(5000)`]);
    const line = { rhythms: ["x.xx..x...x.....", "..x.x.xx..x.....", "x...x..x.x......", "......x.x.xxx...", "x..x..x...x.x...", "....x.x.xx..x..."], plans: ["A.B.A.C.", "AB.CAB.D", "ABA.ABC.", "A.BCA.D."], most: 8, slides: 0.3 };
    const echo = ".orbit(3).room(.35).roomsize(3.5).roomlp(5500).delay(.2).delayfeedback(.35)";
    song.part("tune", ["theme", "bridge"], [`note(${song.both((bars) => writeTune(bars, key, chance, { ...line, low: lead.low, high: lead.high }))}).clip(.96)`, `${song.player(lead.sound, lead.loud, lead.low, lead.high)}.velocity(rand.range(.75, 1)).release(.18)${swing}`, `${echo}.pan(.56)`]);
    song.part("solo", ["solo"], [`note(${writeBars(writeTune(song.theme, key, chance, { ...line, low: other.low, high: other.high, most: 5, slides: 0.45 }))}).clip(.96)`, `${song.player(other.sound, other.loud, other.low, other.high)}.velocity(rand.range(.75, 1)).release(.18)${swing}`, `${echo}.pan(.44)`]);
    song.part("bass", ["groove", "theme", "bridge", "solo", "outro"], [
      `note(${song.both((bars) => bassFigure(bars, chance.some(["r@7 r r@2 ~@2 5@2 a@2", "r@6 ~ o r@4 7@2 a@2", "r@3 r@7 5@2 o@2 a@2", "r@10 ~@2 r@2 a@2"], 2), key, chance))}).clip(.95)`,
      `${song.player(chance.pick(["gm_electric_bass_finger", "gm_fretless_bass", "gm_synth_bass_1", "sine"]), -17.5, 28, 51)}.attack(.005).release(.08).lpf(800)${swing}.orbit(4)`,
    ]);
    const kick = chance.pick([["x......x..x.....", "x..x...x..x....."], ["x.....xx........", "x.....x..xx....."], ["x..x......xx....", "x..x......x..x.."]]);
    song.drums(
      "drums",
      ["groove", "theme", "bridge", "solo"],
      [
        song.drum(kit, "bd", kick, -17, song.duck([{ orbit: 2, attack: 0.16, depth: 0.3 }])),
        song.drum(kit, back, ["....x.......x..."], -20.5, ".late(.006)"),
        song.drum(kit, "hh", chance.pick([["x.x.x.xxx.x.x.x.", "x.x.x.x.x.x.xxxx"], ["xxx.xxx.xxx.xxxx"], ["x.x.x.x.x.xxx.x."]]), -29, ".velocity(rand.range(.45, 1)).pan(.56)"),
        song.drum(kit, "oh", ["................", "..............x."], -30, ".clip(.5)"),
        song.drum(kit, "rim", chance.pick([["...x......x....."], [".......x......x."]]), -30, ".pan(.36)"),
      ],
      [`.bank("${kit.bank}")${swing}`, ".orbit(1).room(.16).roomsize(1.8).roomlp(5500)"],
    );
  },
};

const funk: Style = {
  title: "Funk",
  bpm: [94, 112],
  minor: 0.75,
  fade: 4,
  major: {
    theme: ["I9 | I9 | IV9 | I9", "I13 | IV13", "I9 | bVII9 | IV9 | I9"],
    bridge: ["IV9 | IV9 | I13 | I13", "IIm9 | V13 | IIm9 | V9sus", "bVI^9 | bVII13 | I9 | I9"],
  },
  changes: {
    theme: ["Im9 | IV13", "Im7 | Im7 | IV9 | IV9", "Im9 | Im9 | bVII13 | IV13", "Im9 | bIII^9 | IV13 | Im9"],
    bridge: ["bVI^9 | bVII13 | Im9 | Im9", "IVm9 | bVII13 | bIII^9 | V7b13", "IV9 | IV9 | bVI^9 | V7b13"],
  },
  forms: ["intro groove theme theme bridge groove solo break theme outro", "groove theme bridge theme solo solo break groove theme outro", "intro groove theme bridge theme break solo theme groove outro"],
  write(song) {
    const { chance, key } = song;
    const kit = chance.pick<Kit>([
      { bank: "LinnDrum", bd: 0, sd: chance.pick([0, 1]), hh: chance.pick([0, 1]), oh: 0, tb: 0, cr: 0 },
      { bank: "AlesisSR16", bd: chance.pick([0, 4]), sd: chance.pick([1, 5]), hh: 0, oh: 0, tb: 0, cr: 0 },
      { bank: "OberheimDMX", bd: 0, sd: chance.pick([0, 1]), hh: 0, oh: 0, tb: 0, cr: 0 },
    ]);
    const lead = chance.pick([
      { sound: "gm_brass_section", low: 58, high: 76, loud: -20 },
      { sound: "gm_muted_trumpet", low: 60, high: 79, loud: -20.5 },
      { sound: "saxello_vib", low: 55, high: 74, loud: -20 },
      { sound: "gm_trombone", low: 50, high: 68, loud: -20 },
    ]);
    song.part("keys", undefined, [
      comp(song, chance.pick([["x..x......x..x..", "x..x..x........."], ["..x..x....x....x"], ["x.....xx..x....."]]), "c5"),
      `.clip(.5)${song.player(chance.pick(["gm_drawbar_organ", "gm_epiano1", "gm_percussive_organ"]), -27, 45, 77)}.velocity(rand.range(.75, 1)).release(.05)`,
      ".hpf(220).orbit(2).room(.15).roomsize(2).roomlp(6000).pan(.36)",
    ]);
    song.part("clav", ["groove", "theme", "solo", "bridge"], [
      comp(song, chance.pick([["x.xx..xx.xx..xx.", "x.xx..xx.x..x.xx"], ["..xx..x...xx.xx."], ["xx..xx.x..x.xx.x"]]), "g5"),
      `.clip(.3)${song.player(chance.pick(["gm_clavinet", "gm_electric_guitar_muted", "gm_electric_guitar_clean"]), -26.5, 52, 82)}.velocity(rand.range(.5, 1)).release(.02)`,
      ".hpf(400).orbit(2).room(.15).roomsize(2).roomlp(6000).pan(.66)",
    ]);
    const line = { low: lead.low, high: lead.high, rhythms: ["x.x..xx.........", "..x.xx.x........", "x..x..x.x.x.....", "........x.xx..x.", "x.xx....x.x.....", "xx.x..x........."], plans: ["A.B.A.C.", "AB.CAB.D", "A.A.B.C."], most: 4, slides: 0.2 };
    const place = ".hpf(200).orbit(3).room(.2).roomsize(2.2).roomlp(6500)";
    song.part("tune", ["theme", "bridge"], [`note(${song.both((bars) => writeTune(bars, key, chance, line))}).clip(.85)`, `${song.player(lead.sound, lead.loud, lead.low, lead.high)}.velocity(rand.range(.85, 1)).release(.06)`, `${place}.pan(.54)`]);
    song.part("solo", ["solo"], [`note(${writeBars(writeTune(song.theme, key, chance, { ...line, low: 60, high: 79, rhythms: ["x.xx.xx.x.x.....", "xxx.x.x...xxx...", "..x.xx.xx.x.x...", "x...x.xxx.x.xx.."], plans: ["AB.CAD.B", "ABC.ADB."], slides: 0.35 }))}).clip(.9)`, `${song.player("gm_electric_guitar_jazz", -19, 60, 79)}.velocity(rand.range(.75, 1)).release(.08)`, `${place}.pan(.46)`]);
    const figures = chance.some(["r@2 ~ r ~ o r ~ r ~ 7 o ~ 5 7@2", "r@3 r ~@2 7 o ~@2 r@2 5 7 a@2", "r ~ r ~@2 r o ~ ~ r ~ 7 o@2 a@2", "r@2 ~@2 o ~ 7 r ~ r@2 ~ 5@2 a@2"], 2);
    song.part("bass", ["groove", "theme", "bridge", "solo", "outro"], [`note(${song.both((bars) => bassFigure(bars, figures, key, chance))}).clip(.75)`, `${song.player(chance.pick(["gm_slap_bass_1", "gm_electric_bass_finger"]), -17.5, 28, 52)}.velocity(rand.range(.85, 1)).release(.03).lpf(2200).orbit(4)`]);
    const kick = chance.pick([["x.x....x..x.....", "x.x....x..x..x.."], ["x..x..x...x..x.."], ["x.x.......xx....", "x.x...x...x....."]]);
    song.drums(
      "drums",
      ["groove", "theme", "bridge", "solo", "outro"],
      [
        song.drum(kit, "bd", kick, -17),
        song.drum(kit, "sd", ["....x.......x..."], -18.5),
        song.drum(kit, "sd", [".......x.x.....x", ".x.....x.x......"], -31),
        song.drum(kit, "hh", [chance.pick(["x.x.x.x.x.x.x.x.", "xxxxxxxxxxxxxx.x", "x.xxx.xxx.xxx.x."])], -28, ".velocity(rand.range(.5, 1)).pan(.56)"),
        song.drum(kit, "oh", ["..............x."], -28, ".clip(.6)"),
        song.drum(kit, "tb", ["....x.......x..."], -31, ".pan(.7)"),
      ],
      [`.bank("${kit.bank}").swingBy(${chance.pick([0.06, 0.12])}, 8)`, ".orbit(1).room(.12).roomsize(1.4).roomlp(6500)"],
    );
    song.part("crash", undefined, [song.drum(kit, "cr", [HELD], -24), `.bank("${kit.bank}")${song.accent(["theme", "solo"])}`, ".hpf(400).orbit(1)"]);
  },
};

export const STYLES = { jazz, blues, soul, gospel, rnb, funk, hiphop, triphop, trap, drill, phonk, lofi, vaporwave, rock, country, bossa, samba, salsa, cumbia, tango, afrobeat, reggae, ska, dancehall, reggaeton, dub, disco, spacedisco, italodisco, citypop, house, classichouse, acidhouse, emotional, techhouse, frenchhouse, progressive, afrohouse, amapiano, tropical, dance, edm, hardstyle, techno, melodictechno, trance, psytrance, electro, breakbeat, garage, jerseyclub, footwork, dubstep, futurebass, jungle, dnb, synthwave, chiptune, ambient, space };
