// Instruments for songs that may not download anything: jazz, funk or R&B
// played by oscillators, noise and filters alone. Each is a recipe in Strudel's
// own words, so that a song made with them can be read, changed and kept.

export interface Synth {
  sound: string;
  /** Everything after `.gain()`. */
  shape: string;
  /** How loud it is at gain 1, in LUFS: the loudest 400 ms of one note or hit, as LOUDNESS in composer.ts has it. */
  own: number;
  low: number;
  high: number;
}

/** What plays notes. */
export const PLAYERS = {
  // Keys
  tines: { sound: "sine", shape: ".fm(1.1).fmh(1).fmdecay(.35).fmsustain(.25).attack(.003).decay(1.1).sustain(.25).release(.2)", own: -10.4, low: 45, high: 78 },
  organ: { sound: "sine", shape: ".fm(.7).fmh(2).attack(.005).decay(.05).sustain(.9).release(.04)", own: -8.8, low: 45, high: 76 },
  clav: { sound: "square", shape: ".lpf(900).lpenv(2.2).lpdecay(.07).lpq(3).attack(.001).decay(.14).sustain(.12).release(.03)", own: -15.2, low: 48, high: 82 },
  // Struck and plucked
  vibes: { sound: "sine", shape: ".fm(.8).fmh(4).fmdecay(.09).fmsustain(.04).attack(.002).decay(1.3).sustain(.1).release(.5)", own: -10.3, low: 55, high: 77 },
  nylon: { sound: "triangle", shape: ".fm(1.4).fmh(1).fmdecay(.05).fmsustain(.08).attack(.002).decay(.45).sustain(.12).release(.12).lpf(3200)", own: -14.6, low: 45, high: 79 },
  pluck: { sound: "sawtooth", shape: ".lpf(700).lpenv(2.6).lpdecay(.12).lpsustain(.1).attack(.002).decay(.25).sustain(.2).release(.1)", own: -17.3, low: 48, high: 84 },
  bell: { sound: "sine", shape: ".fm(1.6).fmh(3.5).fmdecay(.3).fmsustain(.05).attack(.002).decay(1.4).sustain(0).release(.6)", own: -9.7, low: 60, high: 86 },
  twang: { sound: "sawtooth", shape: ".lpf(1500).lpenv(1.2).lpdecay(.3).lpsustain(.3).attack(.003).decay(.5).sustain(.35).release(.12).vib(5.5).vibmod(.12)", own: -14, low: 52, high: 77 },
  marimba: { sound: "sine", shape: ".fm(.9).fmh(4).fmdecay(.04).fmsustain(0).attack(.001).decay(.32).sustain(0).release(.1)", own: -14.7, low: 57, high: 82 },
  hammers: { sound: "triangle", shape: ".fm(1.6).fmh(2).fmdecay(.12).fmsustain(.15).attack(.002).decay(.6).sustain(.2).release(.1).lpf(5000)", own: -12.8, low: 48, high: 80 },
  // Sung
  voice: { sound: "sawtooth", shape: `.vowel("<a o a e>").attack(.02).decay(.1).sustain(.85).release(.08).vib(5).vibmod(.08)`, own: -22.7, low: 53, high: 77 },
  theremin: { sound: "sine", shape: ".fm(.25).fmh(1).attack(.12).decay(.2).sustain(.9).release(.35).vib(5.5).vibmod(.18)", own: -9.8, low: 57, high: 84 },
  // Strung, squeezed and stepped on
  fiddle: { sound: "sawtooth", shape: ".lpf(3400).attack(.05).decay(.2).sustain(.85).release(.12).vib(5.8).vibmod(.18)", own: -12.3, low: 57, high: 81 },
  squeeze: { sound: "square", shape: ".fm(.3).fmh(2).lpf(2600).attack(.03).decay(.15).sustain(.85).release(.06).vib(5.5).vibmod(.06)", own: -8, low: 53, high: 79 },
  fuzz: { sound: "square", shape: ".fm(.9).fmh(1).lpf(2400).lpq(2).attack(.004).decay(.3).sustain(.8).release(.06)", own: -8.3, low: 48, high: 79 },
  // Blown
  horn: { sound: "sawtooth", shape: ".lpf(800).lpenv(1.6).lpattack(.04).lpdecay(.25).lpsustain(.6).attack(.025).decay(.2).sustain(.75).release(.1).vib(5).vibmod(.1)", own: -13.4, low: 57, high: 77 },
  reed: { sound: "square", shape: ".lpf(1300).lpenv(.8).lpattack(.05).lpdecay(.3).lpsustain(.6).attack(.04).decay(.2).sustain(.8).release(.12).vib(4.6).vibmod(.16)", own: -8.7, low: 53, high: 75 },
  flute: { sound: "triangle", shape: ".fm(.2).fmh(2).attack(.06).decay(.2).sustain(.85).release(.14).vib(4.8).vibmod(.12).lpf(3600)", own: -11.3, low: 64, high: 83 },
  // Electronic
  lead: { sound: "sawtooth", shape: ".lpf(2600).attack(.02).decay(.2).sustain(.7).release(.25).vib(5).vibmod(.12)", own: -13.4, low: 62, high: 81 },
  chip: { sound: "square", shape: ".lpf(3000).attack(.005).decay(.15).sustain(.5).release(.1).vib(6).vibmod(.08)", own: -10.9, low: 62, high: 82 },
  blip: { sound: "triangle", shape: ".attack(.002).decay(.2).sustain(.7).release(.05).vib(6).vibmod(.08)", own: -12.8, low: 62, high: 84 },
  cow: { sound: "square", shape: ".fm(1.2).fmh(1.48).lpf(5000).attack(.001).decay(.22).sustain(0).release(.05)", own: -13.7, low: 62, high: 81 },
  squelch: { sound: "sawtooth", shape: ".lpf(sine.range(260, 1400).slow(16)).lpenv(2.4).lpdecay(.11).lpsustain(.1).lpq(9).attack(.002).decay(.2).sustain(.6).release(.04)", own: -12.7, low: 57, high: 76 },
  stab: { sound: "sawtooth", shape: ".lpf(900).lpenv(1.8).lpdecay(.1).lpq(4).attack(.002).decay(.16).sustain(.1).release(.06)", own: -19.1, low: 48, high: 80 },
  saws: { sound: "sawtooth", shape: ".lpf(4200).attack(.006).decay(.2).sustain(.6).release(.2)", own: -14, low: 60, high: 84 },
  strings: { sound: "sawtooth", shape: ".lpf(1900).attack(.25).decay(.3).sustain(.8).release(.5)", own: -12.7, low: 48, high: 80 },
  air: { sound: "triangle", shape: ".fm(.4).fmh(2).attack(.9).decay(.5).sustain(.8).release(1.6).lpf(2600)", own: -13.2, low: 48, high: 80 },
  // Basses
  upright: { sound: "triangle", shape: ".fm(.8).fmh(1).fmdecay(.04).fmsustain(.1).attack(.004).decay(.5).sustain(.35).release(.08).lpf(900)", own: -14.4, low: 28, high: 52 },
  finger: { sound: "triangle", shape: ".fm(.5).fmh(1).fmdecay(.1).fmsustain(.3).attack(.004).decay(.3).sustain(.7).release(.05).lpf(1100)", own: -14.2, low: 28, high: 52 },
  slap: { sound: "sawtooth", shape: ".lpf(260).lpenv(3.2).lpdecay(.08).lpsustain(.2).lpq(2).attack(.002).decay(.2).sustain(.55).release(.03)", own: -16.4, low: 28, high: 52 },
  sub: { sound: "sine", shape: ".fm(.25).attack(.008).decay(.4).sustain(.85).release(.1)", own: -11.4, low: 28, high: 52 },
  reese: { sound: "sawtooth", shape: ".fm(.6).fmh(.502).lpf(420).lpq(1).attack(.01).decay(.2).sustain(.85).release(.08)", own: -14.3, low: 28, high: 52 },
  log: { sound: "sine", shape: ".fm(1.8).fmh(1).fmdecay(.07).fmsustain(.05).penv(7).pdecay(.035).attack(.001).decay(.4).sustain(.25).release(.06)", own: -14.3, low: 28, high: 52 },
  wobble: { sound: "sawtooth", shape: ".lpf(520).lpq(5).lpsync(4).lpdepth(1.7).attack(.004).decay(.1).sustain(.95).release(.05)", own: -12.7, low: 28, high: 52 },
  eight: { sound: "sine", shape: ".fm(.6).fmh(1).penv(10).pdecay(.04).attack(.002).decay(1.2).sustain(.4).release(.12)", own: -12.1, low: 28, high: 52 },
  pulse: { sound: "triangle", shape: ".attack(.001).decay(.2).sustain(.8).release(.02)", own: -13.8, low: 28, high: 52 },
  acid: { sound: "sawtooth", shape: ".lpf(320).lpenv(1.9).lpdecay(.12).lpsustain(.3).lpq(3).attack(.003).decay(.2).sustain(.7).release(.04)", own: -14.9, low: 28, high: 53 },
} satisfies Record<string, Synth>;
export type Player = keyof typeof PLAYERS;

/** What is struck. A drum plays the same note every time. */
export const DRUMS = {
  kick: { sound: "sbd", shape: ".decay(.32)", own: -9.1 },
  boom: { sound: "sbd", shape: ".decay(.75).pdecay(.35)", own: -8 },
  slam: { sound: "sine", shape: ".note(33).fm(2.5).fmh(1).fmdecay(.2).fmsustain(.3).penv(26).pdecay(.06).attack(.001).decay(.3).sustain(0)", own: -17.4 },
  thud: { sound: "sbd", shape: ".decay(.16).penv(18).lpf(900)", own: -11.1 },
  snare: { sound: "white", shape: ".attack(.001).decay(.15).sustain(0).hpf(500).lpf(7500)", own: -19.2 },
  brush: { sound: "pink", shape: ".attack(.012).decay(.16).sustain(0).hpf(1200)", own: -29 },
  clap: { sound: "white", shape: ".attack(.006).decay(.13).sustain(0).bpf(1500).bpq(1.2)", own: -28.8 },
  rim: { sound: "square", shape: ".note(86).fm(2).fmh(1.6).attack(.001).decay(.025).sustain(0).hpf(900)", own: -21.5 },
  hat: { sound: "white", shape: ".attack(.001).decay(.035).sustain(0).hpf(8000)", own: -22.3 },
  open: { sound: "white", shape: ".attack(.001).decay(.19).sustain(0).hpf(7000)", own: -15.2 },
  ride: { sound: "square", shape: ".note(90).fm(6).fmh(1.47).attack(.001).decay(.32).sustain(0).hpf(6000)", own: -10.1 },
  shaker: { sound: "white", shape: ".attack(.02).decay(.05).sustain(0).bpf(6000).bpq(1)", own: -25.1 },
  crack: { sound: "white", shape: ".attack(.001).decay(.11).sustain(0).hpf(350).lpf(9000)", own: -19.7 },
  cowbell: { sound: "square", shape: ".note(79).fm(1.2).fmh(1.48).attack(.001).decay(.09).sustain(0).bpf(1400).bpq(1)", own: -21.2 },
  conga: { sound: "sine", shape: ".note(57).penv(5).pdecay(.04).attack(.001).decay(.17).sustain(0)", own: -17.7 },
  surdo: { sound: "sine", shape: ".note(38).penv(4).pdecay(.05).attack(.002).decay(.4).sustain(0)", own: -15.8 },
} satisfies Record<string, { sound: string; shape: string; own: number }>;
export type Struck = keyof typeof DRUMS;
