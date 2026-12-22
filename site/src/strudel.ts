// Strudel in the browser, wired the way src/engine.ts wires it in Node. Until
// someone presses play there is no sound: the pattern runs on a clock of its
// own, and the wave is a sketch of what would be heard.
import * as core from "@strudel/core";
import * as mini from "@strudel/mini";
import * as soundfonts from "@strudel/soundfonts";
import * as tonal from "@strudel/tonal";
import { transpiler } from "@strudel/transpiler";
import * as webaudio from "@strudel/webaudio";
import { type Hap, isSounding } from "./stubs/engine.ts";

const { Pattern } = core;
const SAMPLES = "https://raw.githubusercontent.com/felixroos/dough-samples/main";
const SIZE = 2048;
/** How many cycles to look back for notes that still sound. */
const BACK = 5;

export interface Slider {
  id: string;
  from: number;
  to: number;
  value: number;
  min: number;
  max: number;
  step: number;
}

/** A round step, fine enough for the range. */
const stepOf = (range: number): number => (range >= 100 ? 1 : range >= 10 ? 0.1 : 0.01);

export type Player = Awaited<ReturnType<typeof createPlayer>>;

export async function createPlayer() {
  const sliderValues: Record<string, number> = {};
  await core.evalScope(core, mini, tonal, webaudio, soundfonts, {
    slider: (value: number) => core.pure(value),
    sliderWithID: (id: string, value: number) => {
      sliderValues[id] = value;
      return core.ref(() => sliderValues[id]);
    },
  });
  core.registerControl("markcss");
  // Strudel would draw these on a canvas over the whole page. Here they do nothing, so that code with them still plays.
  for (const name of ["pianoroll", "punchcard", "wordfall", "spiral", "scope", "tscope", "fscope", "spectrum", "pitchwheel", "print", "draw", "animate"]) {
    for (const method of [name, `_${name}`]) {
      Pattern.prototype[method] = function () {
        return this;
      };
    }
  }

  let context: AudioContext | undefined;
  let analyser: AnalyserNode;
  let tapped: AudioNode | undefined;
  let sounds: Promise<unknown> | undefined;
  let error: Error | undefined;
  let audible = false;
  let pattern: any;
  let sliders: Slider[] = [];
  let quietTime = 0;
  /** A hand is on the strudel. */
  let held = false;
  /** How fast it still turns after the hand let go, in cycles a second. */
  let spin: number | undefined;
  /** Whether the music goes on once it has settled. */
  let resumes = false;
  let sampled = false;
  /** What was played on the pads, as events like the pattern's own. */
  let hits: Hap[] = [];
  let cycles = new Map<number, Hap[]>();

  const repl = core.repl({
    getTime: () => context?.currentTime ?? 0,
    onSchedule: webaudio.webaudioOutput,
    transpiler,
    onEvalError: (reason: Error) => (error = reason),
    onToggle: (started: boolean) => (audible = started),
  });

  /** Listens to the master output, again after Strudel has rebuilt it. */
  function tap(): void {
    const output = webaudio.getSuperdoughAudioController().output.destinationGain;
    if (output === tapped) return;
    output.connect(analyser);
    tapped = output;
  }

  let awake: Promise<void> | undefined;
  /** Opens the audio. A browser only allows that in answer to a click or a key. */
  async function wake(): Promise<AudioContext> {
    context ??= webaudio.getAudioContext() as AudioContext;
    await context.resume();
    await (awake ??= (async () => {
      await webaudio.initAudio();
      webaudio.registerSynthSounds();
      webaudio.registerZZFXSounds();
      soundfonts.registerSoundfonts();
      analyser = context.createAnalyser();
      analyser.fftSize = SIZE;
      analyser.smoothingTimeConstant = 0.7;
    })());
    return context;
  }

  async function loadSounds(): Promise<void> {
    await Promise.all([
      webaudio.samples(`${SAMPLES}/tidal-drum-machines.json`),
      webaudio.samples(`${SAMPLES}/piano.json`),
      webaudio.samples("https://raw.githubusercontent.com/tidalcycles/uzu-drumkit/main/strudel.json"),
    ]);
    await webaudio.aliasBank("https://raw.githubusercontent.com/todepond/samples/main/tidal-drum-machines-alias.json");
    sampled = true;
  }

  /** The scheduler starts at zero by itself. This lets the music begin where the picture is. */
  const align = () => {
    if (!repl.scheduler.started) repl.scheduler.lastEnd = quietTime;
  };

  /** Turns the strudel, and sounds what passes under the hand. */
  function turn(cycles: number): void {
    const from = quietTime;
    quietTime = Math.max(0, from + cycles);
    if (!sampled || !context) return;
    const [low, high] = [Math.min(from, quietTime), Math.max(from, quietTime)];
    const passed = player.haps.filter((hap) => Number(hap.whole.begin) > low && Number(hap.whole.begin) <= high && !hits.includes(hap));
    for (const hap of passed.slice(0, 8)) webaudio.webaudioOutput(hap, context.currentTime + 0.01, repl.scheduler.cps).catch((reason: Error) => core.errorLogger(reason, "turn"));
  }

  async function evaluate(code: string, start = audible): Promise<void> {
    error = undefined;
    const next = await repl.evaluate(code.trim() ? code : "silence", start);
    if (error) throw error;
    pattern = next;
    cycles = new Map();
    sliders = repl.state.sliders.map((spec: any) => {
      const [value, min, max] = [spec.value, spec.min ?? 0, spec.max ?? 1].map(Number);
      return { id: `slider_${spec.from}`, from: spec.from, to: spec.to, value, min, max, step: Number(spec.step ?? 0) || stepOf(max - min) };
    });
    if (audible) tap();
  }

  function hapsOf(cycle: number): Hap[] {
    let haps = cycles.get(cycle);
    if (!haps) {
      try {
        haps = pattern.queryArc(cycle, cycle + 1).filter((hap: Hap) => hap.hasOnset()) as Hap[];
        // A note that is none throws here, once a cycle, and not in every frame that sketches it.
        haps.forEach(pitchOf);
      } catch (reason) {
        core.errorLogger(reason, "query");
        haps = [];
      }
      cycles.set(cycle, haps);
      if (cycles.size > 40) cycles.delete(cycles.keys().next().value!);
    }
    return haps;
  }

  const wave = new Float32Array(SIZE);
  const spectrum = new Uint8Array(SIZE / 2);
  const RATE = 48_000;
  const isDrum = ({ value }: Hap) => value?.note === undefined && value?.freq === undefined;
  const pitchOf = (hap: Hap): number => {
    if (isDrum(hap)) return ({ bd: 55, rim: 900, sd: 1400, cp: 1800 } as Record<string, number>)[hap.value?.s] ?? 6000;
    return 440 * 2 ** ((core.valueToMidi(hap.value) - 69) / 12);
  };
  /** What sounds now, as if every note only faded out. */
  const sketched = () => {
    const now = player.time;
    return player.haps
      .filter((hap) => isSounding(hap, now))
      .map((hap) => {
        const age = (now - Number(hap.whole.begin)) / Math.max(0.05, Number(hap.duration));
        return { pitch: pitchOf(hap), level: 0.32 * (hap.value?.gain ?? 1) * Math.max(0, 1 - age) ** (isDrum(hap) ? 3 : 1.2) };
      });
  };

  const player = {
    /** For the drawing code, which draws a pattern at rest differently. */
    state: { playing: true },
    get audible() {
      return audible;
    },
    /** Also true while a hand holds up the music. */
    get playing() {
      return audible || resumes;
    },
    get turning() {
      return held || spin !== undefined;
    },
    get cps(): number {
      return repl.scheduler.cps;
    },
    get sliders() {
      return sliders;
    },
    /** The current position in cycles. */
    get time(): number {
      return audible ? Math.max(0, repl.scheduler.now()) : quietTime;
    },
    get haps(): Hap[] {
      if (!pattern) return [];
      const cycle = Math.floor(this.time);
      return Array.from({ length: BACK + 3 }, (_, at) => hapsOf(cycle - BACK + at))
        .flat()
        .concat(hits.filter(({ whole }) => whole.begin <= this.time));
    },
    evaluate,
    /** Moves the silent clock on. `settle` is how many seconds a spin takes to calm down. */
    advance(seconds: number, settle: number) {
      if (audible || held) return;
      const { cps } = repl.scheduler;
      if (spin === undefined) {
        quietTime += seconds * cps;
        return;
      }
      spin += (cps - spin) * (1 - Math.exp(-seconds / settle));
      turn(spin * seconds);
      if (Math.abs(spin - cps) > cps * 0.08) return;
      spin = undefined;
      if (!resumes) return;
      resumes = false;
      align();
      repl.start();
    },
    /** Puts a hand on the strudel. */
    grab() {
      if (audible) {
        quietTime = this.time;
        repl.stop();
        resumes = true;
      }
      held = true;
      spin = undefined;
    },
    turn,
    release(speed: number) {
      held = false;
      spin = Math.max(-6, Math.min(6, speed));
    },
    seek(time: number) {
      quietTime = time;
    },
    async play(code: string) {
      await wake();
      await (sounds ??= loadSounds().catch((cause) => {
        sounds = undefined;
        throw new Error("The sounds could not be loaded. Check the connection, then press Play again.", { cause });
      }));
      [held, spin, resumes] = [false, undefined, false];
      align();
      await evaluate(code, true);
    },
    stop() {
      quietTime = this.time;
      [held, spin, resumes] = [false, undefined, false];
      repl.stop();
    },
    /** The first notes of a scale, by degree, as MIDI numbers. */
    scale(name: string, count: number): number[] {
      return Array.from({ length: count }, (_, degree) => core.valueToMidi(core.n(core.pure(degree)).scale(name).queryArc(0, 1)[0].value));
    },
    /** Plays one note now, and leaves it in the picture. */
    async hit(note: number, voice: string, degree: number): Promise<void> {
      const begin = this.time;
      const end = begin + 0.09;
      const value = { s: voice, note, gain: 0.8 };
      hits = [...hits.slice(-63), { whole: { begin, end }, endClipped: end, duration: end - begin, value, degree, context: { locations: [] } }];
      const { currentTime } = await wake();
      await webaudio.superdough({ ...value, release: 0.35, delay: 0.25, orbit: 8 }, currentTime + 0.005, 0.18, repl.scheduler.cps, begin);
    },
    get hits(): { begin: number; degree: number }[] {
      return hits.map(({ whole, degree }) => ({ begin: whole.begin, degree }));
    },
    forget() {
      hits = [];
    },
    /** Back to Strudel's own tempo, for a pattern that sets none. */
    resetTempo() {
      repl.setCps(0.5);
    },
    setSlider(id: string, value: number) {
      sliderValues[id] = value;
    },
    /** The output right now, -1 to 1. */
    wave(): Float32Array {
      if (audible) {
        analyser.getFloatTimeDomainData(wave);
        return wave;
      }
      wave.fill(0);
      for (const { pitch, level } of sketched()) {
        const step = (Math.PI * 2 * Math.min(pitch, 2400)) / RATE;
        for (let at = 0; at < SIZE; at++) wave[at] += Math.sin(at * step) * level;
      }
      return wave;
    },
    /** How loud each frequency is right now, 0 to 255, from low to high. */
    spectrum(): Uint8Array {
      if (audible) {
        analyser.getByteFrequencyData(spectrum);
        return spectrum;
      }
      spectrum.fill(0);
      for (const { pitch, level } of sketched()) {
        const middle = pitch / (RATE / SIZE);
        const spread = 1 + middle * 0.35;
        for (let bin = Math.max(0, Math.floor(middle - spread * 2)); bin < Math.min(spectrum.length, middle + spread * 2); bin++) {
          spectrum[bin] = Math.min(255, spectrum[bin] + 700 * level * Math.exp(-(((bin - middle) / spread) ** 2)));
        }
      }
      return spectrum;
    },
  };
  return player;
}
