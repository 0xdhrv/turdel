// Strudel's own export to WAV, helped over what it only gets from a browser.
import type { Engine } from "./engine.ts";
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
  // The result is offered as a download, which arrives here.
  const download = new Promise<Blob>((take) => (downloads.take = take));
  await engine.webaudio.renderPatternAudio(pattern, cps, span.start, span.end, span.sampleRate, span.maxPolyphony, span.multiChannelOrbits);
  return Buffer.from(await (await download).arrayBuffer());
}
