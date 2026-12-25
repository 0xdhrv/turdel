// Strudel itself, hosted outside a browser. Everything musical — the pattern
// language, transpiler, scheduler, synths, samples and visuals — is the
// published @strudel code; this file only introduces the parts to each other.
import "./shim.ts";
import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Scale } from "@tonaljs/tonal";
import type { Need } from "./composer.ts";
import { log } from "./log.ts";
import { insertMaster, wantsMaster } from "./master.ts";
import { installFetchCache } from "./net.ts";
import { type CanvasElement, ListElement, backdrop, createCanvasElement, openAudio, registerElement, removeElement } from "./shim.ts";
import type { Theme } from "./theme.ts";

const scope = globalThis as any;

export type Hap = any;

/**
 * When an event begins and ends, in cycles. Strudel works these out as exact
 * fractions each time they are asked for, which adds up over a frame.
 */
export function spanOf(hap: Hap): { begin: number; end: number } {
  let span = spans.get(hap);
  if (!span) {
    span = hap.whole ? { begin: Number(hap.whole.begin), end: Number(hap.endClipped) } : { begin: Number.NaN, end: Number.NaN };
    spans.set(hap, span);
  }
  return span;
}
const spans = new WeakMap<object, { begin: number; end: number }>();
export const isSounding = (hap: Hap, now: number): boolean => spanOf(hap).begin <= now && spanOf(hap).end >= now;
export type SoundGroup = "samples" | "drums" | "synths" | "soundfonts" | "user";

export interface Sound {
  name: string;
  group: SoundGroup;
  /** How many variations `n` can pick from. */
  count: number;
}

export interface WidgetSpec {
  id: string;
  type: string;
  /** Where in the code its call ends: it is shown under that line. */
  to: number;
}

export interface SliderSpec {
  id: string;
  from: number;
  to: number;
  value: string;
  min: number;
  max: number;
  step: number | undefined;
}

export interface Evaluation {
  code: string;
  locations: [number, number][];
  widgets: WidgetSpec[];
  sliders: SliderSpec[];
}

/** When a pattern is on the air. */
export interface Airing {
  /** When it begins, in milliseconds since 1970. */
  airs: number;
  /** How long it is. After that there is silence. */
  cycles: number;
}

export interface EngineOptions {
  /** Plays into nothing: for tests, and for machines without a sound card. */
  silent?: boolean;
  /** Skips the default sample banks. */
  bare?: boolean;
  /** Folders of audio files to add as sounds. */
  folders?: string[];
  maxPolyphony?: number;
  multiChannelOrbits?: boolean;
  audioDevice?: string;
  /** Builds the audio context; the WAV renderer passes an offline one. */
  context?: () => any;
}

/** Terminal pixels are about this many times bigger than the ones Strudel's drawing defaults assume. */
const PIXEL_SCALE = 4;
export const WIDGETS = ["_pianoroll", "_punchcard", "_spiral", "_scope", "_pitchwheel", "_spectrum", "_print"] as const;

/** How much of the pattern around now is kept for drawing, in cycles, as on strudel.cc. */
const DRAW_TIME: [number, number] = [-2, 2];

/** Where @strudel/soundfonts gets its fonts from. */
const SOUNDFONTS = "https://felixroos.github.io/webaudiofontdata/sound";

export type Engine = Awaited<ReturnType<typeof createEngine>>;

export async function createEngine(options: EngineOptions = {}) {
  installFetchCache();
  document.addEventListener("strudel.log", (event: any) => {
    const { message, type } = event.detail;
    log(message, type === "error" || /\berror\b/i.test(message) ? "error" : type === "highlight" ? "highlight" : "log");
  });

  const [core, mini, tonal, webaudio, draw, transpiler, xen, edo, soundfonts, midi, osc, mondo, mqtt] = await Promise.all([
    import("@strudel/core"),
    import("@strudel/mini"),
    import("@strudel/tonal"),
    import("@strudel/webaudio"),
    import("@strudel/draw"),
    import("@strudel/transpiler"),
    import("@strudel/xen"),
    import("@strudel/edo"),
    import("@strudel/soundfonts"),
    import("@strudel/midi"),
    import("@strudel/osc"),
    import("@strudel/mondo"),
    import("@strudel/mqtt"),
  ]);
  const { Pattern } = core;

  // --- audio -----------------------------------------------------------------

  let silent = options.silent ?? false;
  let context: any;
  if (options.context) {
    context = options.context();
  } else {
    try {
      context = openAudio(silent ? { sinkId: { type: "none" } } : { latencyHint: "balanced", sinkId: options.audioDevice || "" });
    } catch (error) {
      log(`[audio] no output: ${(error as Error).message}. Playing silently.`, "error");
      silent = true;
      context = openAudio({ sinkId: { type: "none" } });
    }
  }
  webaudio.setAudioContext(context);
  await webaudio.initAudio({ maxPolyphony: options.maxPolyphony, multiChannelOrbits: options.multiChannelOrbits });

  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.7;
  /** What is heard in the end, which is also what is drawn. */
  const heard = context.createGain();
  heard.connect(analyser);
  let tapped: any;
  let mastered = false;
  let setMaster: ReturnType<typeof insertMaster> | undefined;
  /** Takes Strudel's output through the mastering, again after Strudel has rebuilt it. */
  function tap(seconds = 0) {
    const mix = webaudio.getSuperdoughAudioController().output.destinationGain;
    if (mix && mix !== tapped) {
      heard.channelCount = context.destination.channelCount;
      heard.channelCountMode = "explicit";
      heard.channelInterpretation = context.destination.channelCount > 2 ? "discrete" : "speakers";
      mix.disconnect();
      if (!tapped) heard.connect(context.destination);
      setMaster = insertMaster(context, mix, heard);
      tapped = mix;
      seconds = 0;
    }
    setMaster?.(mastered, seconds);
  }

  // --- sliders ---------------------------------------------------------------

  const sliderValues: Record<string, number> = {};
  const sliderScope = {
    slider: (value: number) => core.pure(value),
    sliderWithID: (id: string, value: number) => {
      sliderValues[id] = value;
      return core.ref(() => sliderValues[id]);
    },
  };

  // --- visuals ---------------------------------------------------------------

  /** Sizes given in browser pixels, scaled to terminal ones. */
  function scaled(given: Record<string, any>, presets: Record<string, number>) {
    const sizes: Record<string, number> = { ...presets };
    for (const key of ["thickness", "hapRadius", "margin", "size", "playheadThickness"]) {
      if (typeof given[key] === "number") sizes[key] = Math.max(1, given[key] / PIXEL_SCALE);
    }
    return { ...given, ...sizes };
  }

  // The full-screen visuals and the inline ones share these presets.
  const presets: Record<string, Record<string, number>> = {
    spiral: { size: 20 },
    tscope: { thickness: 1.4 },
    scope: { thickness: 1.4 },
    pitchwheel: { thickness: 1, hapRadius: 2, margin: 2 },
  };
  for (const [name, sizes] of Object.entries(presets)) {
    const method = Pattern.prototype[name];
    Pattern.prototype[name] = function (given: Record<string, any> = {}) {
      return method.call(this, given.scaled ? given : scaled(given, sizes));
    };
  }

  function widgetCanvas(id: string, given: Record<string, any>) {
    const canvas: CanvasElement = createCanvasElement(
      Math.max(8, Math.round(given.width / PIXEL_SCALE)),
      Math.max(8, Math.round(given.height / PIXEL_SCALE / 4) * 4),
    );
    registerElement(id, canvas);
    return canvas.getContext("2d");
  }

  const widgets: Record<string, (id: string, given: any, pattern: any) => any> = {
    _pianoroll: (id, given, pattern) => {
      const all = { width: 500, height: 60, fold: 1, ...given };
      return pattern.tag(id).pianoroll({ ...all, ctx: widgetCanvas(id, all), id });
    },
    _punchcard: (id, given, pattern) => {
      const all = { width: 500, height: 60, fold: 1, ...given };
      return pattern.tag(id).punchcard({ ...all, ctx: widgetCanvas(id, all), id });
    },
    _spiral: (id, given, pattern) => {
      const size = given.size ?? 275;
      const all = { width: size, height: size, ...given };
      const sized = { ...scaled(all, {}), size: size / 5 / PIXEL_SCALE, scaled: true };
      return pattern.tag(id).spiral({ ...sized, ctx: widgetCanvas(id, all), id });
    },
    _scope: (id, given, pattern) => {
      const all = { width: 500, height: 60, pos: 0.5, scale: 1, ...given };
      return pattern.tag(id).scope({ ...all, ctx: widgetCanvas(id, all), id });
    },
    _pitchwheel: (id, given, pattern) => {
      const size = given.size ?? 200;
      const all = { width: size, height: size, ...given };
      return pattern.pitchwheel({ ...all, ctx: widgetCanvas(id, all), id });
    },
    _spectrum: (id, given, pattern) => {
      const size = given.size ?? 200;
      const all = { width: size, height: size, ...given };
      return pattern.spectrum({ ...all, ctx: widgetCanvas(id, all), id });
    },
    _print: (id, given, pattern) => {
      const element = new ListElement();
      registerElement(id, element);
      return pattern.print({ width: 600, height: 100, maxLines: 500, ...given, el: element, id });
    },
  };
  /** The inline visuals that are scrolled out of sight. Drawing them would cost as much as if they were not. */
  let hidden = new Set<string>();
  let creating: string | undefined;
  const { onPaint } = Pattern.prototype;
  Pattern.prototype.onPaint = function (painter: (...given: any[]) => void) {
    const id = creating;
    return onPaint.call(this, id === undefined ? painter : (...given: any[]) => hidden.has(id) || painter(...given));
  };
  for (const [name, create] of Object.entries(widgets)) {
    transpiler.registerWidgetType(name);
    Pattern.prototype[name] = function (id: string, given: any = {}) {
      creating = id;
      try {
        return create(id, given, this);
      } finally {
        creating = undefined;
      }
    };
  }

  // --- repl ------------------------------------------------------------------

  const state = {
    playing: false,
    pending: false,
    /** What is still loading, for the status line; empty when ready. */
    loading: "sounds",
    error: undefined as Error | undefined,
    pattern: undefined as any,
    evaluation: undefined as Evaluation | undefined,
    /** Counts evaluations, so views can react to a new one. */
    revision: 0,
  };
  let visible: Hap[] = [];
  let playhead = 0;

  const drawer = new draw.Drawer((haps: Hap[], time: number, _: unknown, painters: any[]) => {
    visible = haps;
    playhead = time;
    if (painters.length === 0) return;
    const canvas = backdrop().getContext("2d");
    for (const painter of painters) painter(canvas, time, haps, DRAW_TIME);
  }, DRAW_TIME);

  // --- crossfade -------------------------------------------------------------

  /** Asked for by `evaluate`: the next pattern comes in over this many cycles, from the tempo that was. */
  let fading: { cycles: number; cps: number; resets: boolean } | undefined;
  let settling: ReturnType<typeof setInterval> | undefined;
  /** What plays once no fade is under way. */
  let plain: any;
  /** What the scheduler has, fades and all. */
  let mixed: any;
  /** The fade now under way, in cycles. */
  let fade: { from: number; to: number; cps: number } | undefined;
  /** The cycle a faded-in pattern counts from, so that it begins at its beginning. */
  let origin = 0;
  /**
   * Reverb, delay and ducking belong to an orbit. Two patterns on the same one
   * would keep rebuilding each other's reverb and duck to each other's kick,
   * so each comes in on a deck of its own. The third is for a change during a
   * change. Sixteen is a multiple of what sound cards have, so with orbits on
   * separate channels everyone stays on their own.
   */
  let deck = 0;
  const DECKS = 3;
  const ORBITS = 16;

  const withValues = (pattern: any, change: (value: any, hap: Hap) => any) =>
    pattern.withHap((hap: Hap) => (typeof hap.value === "object" && hap.value !== null ? hap.withValue((value: any) => change(value, hap)) : hap));

  function place(pattern: any): any {
    const moved = origin ? pattern.late(origin) : pattern;
    if (!deck) return moved;
    const offset = deck * ORBITS;
    const shift = (orbit: unknown): unknown => (Array.isArray(orbit) ? orbit.map(shift) : Number(orbit) + offset);
    return withValues(moved, ({ orbit = 1, ...value }) => ({ ...value, orbit: shift(orbit), ...(value.duckorbit != null && { duckorbit: shift(value.duckorbit) }) }));
  }

  /**
   * Makes each event as loud as `level` says for its middle, so that a long one
   * at the very start is heard. Its echo keeps the tempo the pattern has by
   * itself: following the glide would bend the pitch of what is echoing.
   */
  function leveled(pattern: any, cps: number, level: (cycle: number) => number, foreign = false) {
    const middle = (hap: Hap): number => {
      const { begin, end } = hap.whole ?? hap.part;
      return (Number(begin) + Number(end)) / 2;
    };
    const quieter = withValues(
      pattern.filterHaps((hap: Hap) => level(middle(hap)) > 0),
      (value, hap) => ({
        ...value,
        postgain: (value.postgain ?? 1) * level(middle(hap)),
        ...(value.delay && value.delaytime === undefined && { delaytime: (value.delaysync ?? 3 / 16) / cps }),
      }),
    );
    // Its code is no longer on the page, so it has no words there to light up.
    return foreign ? quieter.withHap((hap: Hap) => hap.setContext({ ...hap.context, locations: [] })) : quieter;
  }

  // --- on the air --------------------------------------------------------------

  /** A pattern whose place is given by the clock on the wall, and not by when it was put on. */
  let asked: (Airing & { orbits: number[] }) | undefined;
  let ownChannels = options.multiChannelOrbits ?? false;
  let airing: (Airing & { cps: number }) | undefined;
  /** Its first cycle, for the scheduler. The bars before it are the silence in which it is put on. */
  const LEAD = 8;
  /** Seconds between two looks at the clock. */
  const LOOK = 1;
  /** Further off than this, in seconds, it jumps to where it should be. Less is caught up with unheard. */
  const JUMP = 0.08;
  /** The most the tempo is bent for that. */
  const BEND = 0.004;
  /** What to add to the sound card's time for the time of day, in seconds. */
  let offset = 0;

  /**
   * The sound card's time moves on in steps, so it is late by up to one of
   * them. Of several readings the lowest is the one that is right.
   */
  const readOffset = (): number => Date.now() / 1000 - context.currentTime;

  /** The cycle that has to be scheduled for a time of the sound card's, so that it is heard when it is due. */
  function dueAt(phase: number): number {
    const delay = repl.scheduler.latency + (context.outputLatency || 0);
    return LEAD + (phase + delay + offset - airing!.airs / 1000) * airing!.cps;
  }

  function jump(phase: number): void {
    const { scheduler } = repl;
    scheduler.cps = airing!.cps;
    scheduler.lastEnd = dueAt(phase);
    // It takes both the cycle and the time from the next tick on.
    scheduler.num_ticks_since_checkpoint = 0;
  }

  /** Puts a pattern on at the place it has by now, and keeps it there. */
  function air(pattern: any, { orbits, ...wanted }: Airing & { orbits: number[] }): any {
    const { scheduler } = repl;
    const mine = (airing = { ...wanted, cps: scheduler.cps });
    if (scheduler.started) deck = (deck + 1) % DECKS;
    else deck = 0;
    origin = LEAD;
    // Whoever joins in the middle may hear a kick before the chords it ducks, and Strudel refuses to duck an orbit nobody has used.
    const controller = webaudio.getSuperdoughAudioController();
    for (const each of orbits) {
      const orbit = each + deck * ORBITS;
      controller.getOrbit(orbit, ownChannels ? [orbit * 2 - 2, orbit * 2 - 1] : undefined);
    }
    offset = readOffset();
    // A clock that has not started yet begins this much later.
    jump(scheduler.started ? scheduler.clock.getPhase() : context.currentTime + scheduler.clock.minLatency);
    let lowest = Infinity;
    let looked = performance.now();
    settling = setInterval(() => {
      if (!scheduler.started) return release();
      lowest = Math.min(lowest, readOffset());
      if (performance.now() - looked < LOOK * 1000) return;
      offset = lowest;
      lowest = Infinity;
      looked = performance.now();
      const phase = scheduler.clock.getPhase();
      const late = (dueAt(phase) - scheduler.lastEnd) / mine.cps;
      if (Math.abs(late) > JUMP) return jump(phase);
      // Half of what is missing until the next look, so that it does not swing back and forth.
      const bend = Math.max(-BEND, Math.min(BEND, late / LOOK / 2));
      scheduler.setCps(mine.cps * (1 + (Math.abs(late) < 0.002 ? 0 : bend)));
    }, 40);
    settling.unref?.();
    // Once it is let go it goes round like any other pattern.
    return place(pattern).filterHaps((hap: Hap) => {
      const begin = Number((hap.whole ?? hap.part).begin);
      return begin >= LEAD && (airing !== mine || begin < LEAD + mine.cycles);
    });
  }

  /** Lets a pattern that is on the air go its own way from where it is. */
  function release(): void {
    if (!airing) return;
    clearInterval(settling);
    repl.scheduler.setCps(airing.cps);
    airing = undefined;
  }

  /**
   * Plays the old pattern and the next one together for a while, like two
   * records: from the next whole cycle, one gets quieter as the other gets
   * louder, at equal power, and the tempo glides from one to the other.
   */
  function crossfade(pattern: any): any {
    const wanted = fading;
    fading = undefined;
    clearInterval(settling);
    airing = undefined;
    const { scheduler } = repl;
    const old = fade ? mixed : plain;
    fade = undefined;
    if (asked) return (mixed = plain = air(pattern, asked));
    if (!wanted || !old || !scheduler.started) {
      if (!scheduler.started) origin = deck = 0;
      return (mixed = plain = place(pattern));
    }
    const target = wanted.resets ? 0.5 : scheduler.cps;
    scheduler.setCps(wanted.cps);
    const from = Math.ceil(scheduler.now());
    const to = from + wanted.cycles;
    origin = from;
    deck = (deck + 1) % DECKS;
    const next = place(pattern);
    plain = next;
    fade = { from, to, cps: target };
    const progress = (cycle: number) => Math.max(0, Math.min(1, (cycle - from) / wanted.cycles));
    const finish = () => {
      clearInterval(settling);
      fade = undefined;
      if (plain !== next) return;
      scheduler.setCps(target);
      void scheduler.setPattern(next);
      state.pattern = mixed = next;
    };
    settling = setInterval(() => {
      const now = scheduler.now();
      if (!scheduler.started || now >= to) return finish();
      // By ratio, as a pitch fader does: the same share of the way sounds like the same step.
      scheduler.setCps(wanted.cps * (target / wanted.cps) ** progress(now));
    }, 40);
    settling.unref?.();
    return (mixed = core.stack(
      leveled(old, wanted.cps, (cycle) => (cycle < to ? Math.cos((progress(cycle) * Math.PI) / 2) : 0), true),
      leveled(next, target, (cycle) => (cycle < from ? 0 : Math.sin((progress(cycle) * Math.PI) / 2))),
    ));
  }

  let widgetIds: string[] = [];
  const repl = core.repl({
    // webaudioRepl() would close the very context it is given, so wire the parts by hand.
    getTime: () => context.currentTime,
    onSchedule: webaudio.webaudioOutput,
    transpiler: transpiler.transpiler,
    editPattern: crossfade,
    beforeEval: () => {
      draw.cleanupDraw(true);
      backdrop().draws = 0;
      for (const id of widgetIds) removeElement(id);
    },
    onEvalError: (error: Error) => {
      state.error = error;
      state.pending = false;
    },
    onToggle: (playing: boolean) => {
      state.playing = playing;
      if (playing) {
        drawer.start(repl.scheduler);
      } else {
        drawer.stop();
        visible = [];
        draw.cleanupDraw(true);
        backdrop().draws = 0;
      }
    },
  });

  /**
   * With `fadeCycles`, what plays now is not cut off: the two are crossfaded over that many cycles.
   * With `air`, it does not begin at its beginning but where it is by the time of day.
   */
  async function evaluate(code: string, autostart = true, fadeCycles = 0, air?: Airing): Promise<boolean> {
    state.pending = true;
    state.error = undefined;
    damaged.clear();
    // A pattern that sets no tempo was written for Strudel's own, not for the one the last pattern left behind.
    asked = air && { ...air, orbits: [...code.matchAll(/\.orbit\((\d+)\)/g)].map(([, orbit]) => Number(orbit)) };
    fading = !air && fadeCycles > 0 && state.playing ? { cycles: fadeCycles, cps: repl.scheduler.cps, resets: !/\bset[cC]p[sm]\s*\(/.test(code) } : undefined;
    // Strudel refuses empty code; an empty page is simply silence.
    const pattern = await repl.evaluate(code.trim() ? code : "silence", autostart);
    fading = asked = undefined;
    state.pending = false;
    if (!pattern) return false;
    const { miniLocations, widgets: specs, sliders } = repl.state;
    const inline = specs.filter((spec: any) => spec.type !== "slider");
    state.pattern = pattern;
    state.evaluation = {
      code,
      locations: miniLocations,
      widgets: inline.map((spec: any) => ({ id: transpiler.getWidgetID(spec), type: spec.type, to: spec.to })),
      sliders: sliders.map((spec: any) => ({ ...spec, id: `slider_${spec.from}` })),
    };
    widgetIds = state.evaluation.widgets.map((widget) => widget.id);
    state.revision++;
    if (state.playing) drawer.invalidate(repl.scheduler);
    mastered = wantsMaster(code);
    tap(fade ? fadeCycles / fade.cps : 0);
    return true;
  }

  // --- sounds ----------------------------------------------------------------

  /** Adds a folder of audio files: each subfolder is a sound, and so is each loose file. */
  async function addFolder(folder: string): Promise<number> {
    const root = resolve(folder);
    if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`No folder at ${root}`);
    const playable = (file: string) => /^\.(wav|mp3|ogg|flac|aiff?|m4a)$/i.test(extname(file));
    const url = (...path: string[]) => pathToFileURL(join(root, ...path)).href;
    const named = (name: string) => name.toLowerCase().replace(/[^\w]+/g, "_");
    const found: Record<string, string[]> = {};
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const files = readdirSync(join(root, entry.name)).filter(playable).sort();
        if (files.length) found[named(entry.name)] = files.map((file) => url(entry.name, file));
      } else if (playable(entry.name)) {
        found[named(basename(entry.name, extname(entry.name)))] = [url(entry.name)];
      }
    }
    await webaudio.samples(found, "");
    return Object.keys(found).length;
  }

  /** The notes already reported as damaged since the last evaluation. */
  const damaged = new Set<string>();

  /** Makes soundfonts name the sound when one of their recordings cannot be decoded, once rather than on every note. */
  function reportDamage(): void {
    for (const [name, { onTrigger, data }] of Object.entries<any>(webaudio.soundMap.get())) {
      if (data.type !== "soundfont") continue;
      const trigger = async (...given: unknown[]) => {
        try {
          return await onTrigger(...given);
        } catch (error) {
          const [, note] = (error as Error).message.match(/^no soundfont buffer found .*pitch: (.+)$/) ?? [];
          if (!note) throw error;
          const message = `${name} cannot play note ${note}, its recording is damaged`;
          // Strudel skips a note that comes back without a sound.
          if (damaged.has(message)) return;
          damaged.add(message);
          throw new Error(message);
        }
      };
      webaudio.registerSound(name, trigger, data);
    }
  }

  async function prebake(): Promise<void> {
    webaudio.registerSynthSounds();
    webaudio.registerZZFXSounds();
    if (options.bare) return;
    soundfonts.registerSoundfonts();
    reportDamage();
    const dough = "https://raw.githubusercontent.com/felixroos/dough-samples/main";
    const banks: [string, Record<string, unknown>][] = [
      [`${dough}/tidal-drum-machines.json`, { prebake: true, tag: "drum-machines" }],
      [`${dough}/piano.json`, { prebake: true }],
      [`${dough}/Dirt-Samples.json`, { prebake: true }],
      [`${dough}/vcsl.json`, { prebake: true }],
      [`${dough}/mridangam.json`, { prebake: true, tag: "drum-machines" }],
      ["https://raw.githubusercontent.com/tidalcycles/uzu-drumkit/main/strudel.json", { prebake: true, tag: "drum-machines" }],
    ];
    const results = await Promise.allSettled(banks.map(([url, tags]) => webaudio.samples(url, undefined, tags)));
    const failed = results.filter((result) => result.status === "rejected").length;
    if (failed) log(`[sounds] ${failed} of ${banks.length} sample banks could not be loaded. Synths still work.`, "error");
    try {
      await webaudio.aliasBank("https://raw.githubusercontent.com/todepond/samples/main/tidal-drum-machines-alias.json");
    } catch {
      log("[sounds] short names for drum machines could not be loaded", "warning");
    }
  }

  const maxPan = core.noteToMidi("C8");
  Pattern.prototype.piano = function () {
    return this.fmap((value: any) => ({ ...value, clip: value.clip ?? 1 }))
      .s("piano")
      .release(0.1)
      .fmap((value: any) => {
        const pan = Math.min(Math.round(core.valueToMidi(value)) / maxPan, 1) * 0.5 + 0.25;
        return { ...value, pan: (value.pan || 1) * pan };
      });
  };

  const hydra = () => {
    throw new Error("Hydra needs WebGL, which a terminal does not have");
  };
  core.registerControl("markcss");
  await core.evalScope(core, mini, tonal, webaudio, draw, xen, edo, soundfonts, midi, osc, mondo, mqtt, sliderScope, {
    initHydra: hydra,
    clearHydra: () => {},
  });

  const ready = (async () => {
    await prebake();
    for (const folder of options.folders ?? []) {
      try {
        log(`[sounds] added ${await addFolder(folder)} sounds from ${folder}`);
      } catch (error) {
        log(`[sounds] ${(error as Error).message}`, "error");
      }
    }
    state.loading = "";
  })();

  function sounds(): Sound[] {
    return Object.entries<any>(webaudio.soundMap.get())
      .filter(([name]) => !name.startsWith("_"))
      .map(([name, { data }]) => {
        const { samples, type, tag, prebake: builtin, fonts } = data;
        const count = Array.isArray(samples) ? samples.length : samples ? Object.keys(samples).length : (fonts?.length ?? 1);
        const group: SoundGroup =
          type === "soundfont" ? "soundfonts" : type === "synth" ? "synths" : !builtin ? "user" : tag === "drum-machines" ? "drums" : "samples";
        return { name, group, count };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Loads sounds before they are played, so that nothing comes in late or not
   * at all. False when one cannot be had. They are fetched here first: Strudel
   * remembers a failed download for good.
   */
  async function prepare(needs: Need[]): Promise<boolean> {
    const load = async ({ s, n = 0, low = 60, high = low }: Need): Promise<void> => {
      const data = webaudio.soundMap.get()[s.toLowerCase()]?.data;
      if (!data) throw new Error(`There is no sound called ${s}`);
      for (let note = low; note <= high; note++) {
        if (data.type === "soundfont") {
          const font = data.fonts[n % data.fonts.length];
          if (note === low) await fetch(`${SOUNDFONTS}/${font}.js`);
          await soundfonts.getFontBufferSource(font, { note }, context);
        } else if (data.samples) {
          const value = Array.isArray(data.samples) ? { s, n } : { s, n, note };
          await fetch(webaudio.getSampleInfo(value, data.samples).url.replace("#", "%23"));
          await webaudio.getSampleBuffer(value, data.samples);
          if (Array.isArray(data.samples)) return;
        } else return;
      }
    };
    try {
      await ready;
      const patience = new Promise((_, giveUp) => setTimeout(() => giveUp(new Error("this takes too long")), 60_000).unref());
      await Promise.race([Promise.all(needs.map(load)), patience]);
      return true;
    } catch (error) {
      log(`[sounds] could not be loaded: ${(error as Error).message}`, "warning");
      return false;
    }
  }

  async function preview(sound: Sound, n = 0): Promise<void> {
    const value: Record<string, unknown> = { s: sound.name, n, clip: 1, release: 0.4, duration: 0.5 };
    if (sound.group === "synths" || sound.group === "soundfonts") value.note = 48;
    try {
      await webaudio.superdough(value, context.currentTime + 0.05, 0.6, 1, 0);
      tap();
    } catch (error) {
      log(`[sounds] ${sound.name}: ${(error as Error).message}`, "error");
    }
  }

  // --- signal ----------------------------------------------------------------

  const wave = new Float32Array(analyser.fftSize);
  const spectrum = new Uint8Array(analyser.frequencyBinCount);

  return {
    core,
    webaudio,
    context,
    state,
    ready,
    analyser,
    repl,
    silent,
    evaluate,
    release,
    addFolder,
    sounds,
    /** Scale names as mini-notation takes them, without spaces. */
    scales: Scale.names().map((name) => name.replaceAll(" ", ":")),
    preview,
    stop: () => repl.stop(),
    /** The master output right now, -1 to 1. */
    wave(): Float32Array {
      analyser.getFloatTimeDomainData(wave);
      return wave;
    },
    /** How loud each frequency is right now, 0 to 255, from low to high. */
    spectrum(): Uint8Array {
      analyser.getByteFrequencyData(spectrum);
      return spectrum;
    },
    get haps() {
      return visible;
    },
    /** The current position in cycles. */
    get time() {
      return state.playing ? playhead : 0;
    },
    get cps(): number {
      return repl.scheduler.cps;
    },
    /** The crossfade under way, in cycles, if there is one. */
    get fade() {
      return fade;
    },
    /** Where the pattern that was faded in last is, in cycles of its own. Below 0 it has yet to begin. */
    get position(): number {
      return repl.scheduler.now() - origin;
    },
    prepare,
    /** Which inline visuals nobody can see right now. */
    hide(ids: Set<string>) {
      hidden = ids;
    },
    setSlider(id: string, value: number) {
      sliderValues[id] = value;
    },
    setTheme(theme: Theme) {
      draw.setTheme(theme.css);
    },
    async devices(): Promise<{ id: string; label: string }[]> {
      const found = await scope.navigator.mediaDevices.enumerateDevices();
      return found.filter((device: any) => device.kind === "audiooutput").map((device: any) => ({ id: device.deviceId, label: device.label }));
    },
    async setDevice(id: string) {
      if (!silent) await context.setSinkId(id);
    },
    setPolyphony(max: number, multiChannel: boolean) {
      webaudio.setMaxPolyphony(max);
      webaudio.setMultiChannelOrbits(multiChannel);
      ownChannels = multiChannel;
    },
    async close() {
      clearInterval(settling);
      drawer.stop();
      repl.stop();
      await context.close();
    },
  };
}
