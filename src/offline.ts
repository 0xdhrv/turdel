// Strudel's own export to WAV, helped over what it only gets from a browser.
import type { Engine } from "./engine.ts";
import { insertMaster, wantsMaster } from "./master.ts";
import { downloads } from "./shim.ts";

const scope = globalThis as any;

/** The reverbs of each rendering. Their echoes are computed in the background. */
const reverbs = new WeakMap<object, { buffer: unknown }[]>();
const PATIENCE = 20_000;

function prepare(engine: Engine): void {
  const { prototype } = scope.OfflineAudioContext;
  // The native offline context cannot be suspended twice, which Strudel's chunked
  // export needs. Without the method it renders in one go, as it does on Firefox.
  prototype.suspend = undefined;
  // The exporter carries a copy of the audio library that would open an output of
  // its own for reverb and delay. It gets the one that is being rendered.
  scope.AudioContext = function () {
    return engine.webaudio.getAudioContext();
  };
  // Rendering in one go would start before the reverbs know what they sound like.
  const { createConvolver, startRendering } = prototype;
  prototype.createConvolver = function () {
    const node = createConvolver.call(this);
    reverbs.set(this, [...(reverbs.get(this) ?? []), node]);
    return node;
  };
  prototype.startRendering = async function () {
    const waiting = reverbs.get(this) ?? [];
    const until = Date.now() + PATIENCE;
    while (waiting.some((node) => !node.buffer) && Date.now() < until) await new Promise((resume) => setTimeout(resume, 5));
    return startRendering.call(this);
  };
}

/**
 * Strudel ducks an orbit at the moment a kick sounds, from a timer that starts
 * a little before it: too early for a kick on the very first beat. Nothing here
 * is live, so the whole curve is written down in advance instead.
 */
function duckInAdvance(controller: any): void {
  const { getOrbit } = controller;
  controller.getOrbit = function (...asked: unknown[]) {
    const orbit = getOrbit.apply(this, asked);
    if (Object.hasOwn(orbit, "duck")) return orbit;
    const { gain } = orbit.output;
    let last = { low: 1, from: 0, recovery: 1 };
    orbit.duck = (at: number, onset: number, attack: number, depth: number) => {
      // How far it had come back up since the last kick.
      const recovered = Math.min(1, Math.max(0, (at - last.from) / last.recovery));
      const now = last.low ** (1 - recovered);
      const low = Math.max(0.01, Math.min(now, 1 - Math.sqrt(depth)));
      const from = at + Math.max(onset, 0.003);
      gain.cancelScheduledValues(at);
      if (recovered < 1) gain.exponentialRampToValueAtTime(now, at);
      else gain.setValueAtTime(1, at);
      gain.exponentialRampToValueAtTime(low, from);
      gain.exponentialRampToValueAtTime(1, from + attack);
      last = { low, from, recovery: attack };
    };
    return orbit;
  };
}

/** Sends the export through the mastering that the engine has for live music. */
function finish({ audioContext, output }: any): void {
  output.destinationGain.disconnect();
  insertMaster(audioContext, output.destinationGain, audioContext.destination)(true);
}

export interface Span {
  /** The first cycle, and the one to stop before. */
  start: number;
  end: number;
  sampleRate: number;
  maxPolyphony: number;
  multiChannelOrbits: boolean;
}

/** Renders a pattern to a WAV file. It ends live audio, so it works once in a process. */
export async function renderWav(engine: Engine, pattern: unknown, cps: number, span: Span): Promise<Buffer> {
  prepare(engine);
  const mastered = wantsMaster(engine.state.evaluation?.code ?? "");
  // The exporter makes a new controller, and the first it does with it is to ask for events.
  let controller: unknown;
  const watched = new Proxy(pattern as object, {
    get(target, key) {
      const value = Reflect.get(target, key);
      if (key !== "queryArc") return value;
      const current = engine.webaudio.getSuperdoughAudioController();
      if (current !== controller) {
        duckInAdvance((controller = current));
        if (mastered) finish(current);
      }
      return value.bind(target);
    },
  });
  // The result is offered as a download, which arrives here.
  const download = new Promise<Blob>((take) => (downloads.take = take));
  await engine.webaudio.renderPatternAudio(watched, cps, span.start, span.end, span.sampleRate, span.maxPolyphony, span.multiChannelOrbits);
  return Buffer.from(await (await download).arrayBuffer());
}
