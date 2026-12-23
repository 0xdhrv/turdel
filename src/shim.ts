// The slice of a browser that Strudel expects, made from native parts:
// Web Audio from node-web-audio-api and Canvas 2D from Skia. Strudel's own
// drawing and audio code then runs unmodified. Import this before Strudel.
import { resolveObjectURL } from "node:buffer";
import { spawn } from "node:child_process";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import { type Canvas, createCanvas } from "@napi-rs/canvas";
import { Complaint } from "./complaint.ts";
import { log } from "./log.ts";

const scope = globalThis as any;

/** What Linux distributions call the libraries that node-web-audio-api is linked to. */
const LIBRARIES: Record<string, string> = {
  "libpipewire-0.3.so.0": "libpipewire-0.3-0t64 on Ubuntu and Debian (libpipewire-0.3-0 on older ones), pipewire-libs on Fedora, libpipewire on Arch",
  "libasound.so.2": "libasound2t64 on Ubuntu and Debian (libasound2 on older ones), alsa-lib on Fedora and Arch",
};
const webaudio = await import("node-web-audio-api").catch((error: Error) => {
  const [, missing] = error.message.match(/^(lib\S+): cannot open shared object file/) ?? [];
  if (!missing) throw error;
  const wanted = LIBRARIES[missing];
  throw new Complaint(`turdel needs the audio library ${missing}, which this system does not have.${wanted ? ` Install ${wanted}.` : ""}`);
});
const audio: any = webaudio.default ?? webaudio;

// --- events ----------------------------------------------------------------

const windowEvents = new EventTarget();
const documentEvents = new EventTarget();

function bindEvents(target: any, events: EventTarget) {
  target.addEventListener = events.addEventListener.bind(events);
  target.removeEventListener = events.removeEventListener.bind(events);
  target.dispatchEvent = events.dispatchEvent.bind(events);
}

/** Dispatches a DOM-shaped event carrying `props`. */
export function emit(on: "window" | "document", type: string, props: Record<string, unknown> = {}): void {
  const event = Object.assign(new Event(type), props);
  (on === "window" ? windowEvents : documentEvents).dispatchEvent(event);
}

// --- elements --------------------------------------------------------------

export interface TextMark {
  text: string;
  x: number;
  y: number;
  color: string;
  alpha: number;
}

export interface CanvasElement extends Canvas {
  id: string;
  style: Record<string, string>;
  /** Text drawn since the canvas was last cleared, in canvas pixels. */
  marks: TextMark[];
  /** Counts draw calls, so an untouched canvas can be told from a used one. */
  draws: number;
  /** Changes with every change to the pixels, so that they are only read back when they did. */
  version: number;
}

/** A list element, just enough of a `div` for Strudel's `_print` widget. */
export class ListElement {
  id = "";
  style: Record<string, string> = {};
  textContent = "";
  scrollTop = 0;
  scrollHeight = 0;
  clientHeight = 0;
  follow = true;
  children: ListElement[] = [];
  get firstChild() {
    return this.children[0];
  }
  get childElementCount() {
    return this.children.length;
  }
  appendChild(child: ListElement) {
    this.children.push(child);
    return child;
  }
  prepend(child: ListElement) {
    this.children.unshift(child);
  }
  removeChild(child: ListElement) {
    this.children.splice(this.children.indexOf(child), 1);
  }
  replaceChildren(...children: ListElement[]) {
    this.children = children;
  }
}

/**
 * A Skia canvas whose text is lifted out rather than rasterized: a cell is far
 * too few pixels for a glyph, so labels are drawn by the terminal's own font.
 */
export function createCanvasElement(width = 300, height = 150): CanvasElement {
  const canvas = createCanvas(width, height) as unknown as CanvasElement;
  canvas.id = "";
  canvas.style = {};
  canvas.marks = [];
  canvas.draws = 0;
  canvas.version = 0;
  const context: any = canvas.getContext("2d");
  const { clearRect, fillRect, stroke, fill, strokeRect, putImageData, drawImage } = context;
  context.clearRect = function (x: number, y: number, w: number, h: number) {
    if (w >= canvas.width && h >= canvas.height) canvas.marks = [];
    canvas.version++;
    clearRect.call(context, x, y, w, h);
  };
  const counted = (method: (...args: any[]) => unknown) =>
    function (...args: any[]) {
      canvas.draws++;
      canvas.version++;
      return method.apply(context, args);
    };
  Object.assign(context, {
    fillRect: counted(fillRect),
    strokeRect: counted(strokeRect),
    stroke: counted(stroke),
    fill: counted(fill),
    putImageData: counted(putImageData),
    drawImage: counted(drawImage),
    fillText(text: string, x: number, y: number) {
      canvas.draws++;
      const at = context.getTransform();
      if (canvas.marks.length > 400) canvas.marks.shift();
      canvas.marks.push({
        text: String(text),
        x: at.a * x + at.c * y + at.e,
        y: at.b * x + at.d * y + at.f,
        color: String(context.fillStyle),
        alpha: context.globalAlpha,
      });
    },
    strokeText() {},
    /** Labels are set in cells, which are two pixels wide. */
    measureText: (text: string) => ({ width: String(text).length * 2, actualBoundingBoxAscent: 2, actualBoundingBoxDescent: 2 }),
  });
  // Skia hands out one context per canvas, but keep the patched one regardless.
  canvas.getContext = (() => context) as any;
  return canvas;
}

const elements = new Map<string, any>();
const size = { width: 400, height: 240 };

export function registerElement(id: string, element: any): void {
  element.id = id;
  elements.set(id, element);
}

export const removeElement = (id: string): boolean => elements.delete(id);

/** The full-screen canvas `.pianoroll()`, `.scope()` and friends draw on. */
export function backdrop(): CanvasElement {
  let canvas = elements.get("test-canvas");
  if (!canvas) {
    canvas = createCanvasElement(size.width, size.height);
    registerElement("test-canvas", canvas);
  }
  return canvas;
}

/** Tells Strudel how big its page is: the pixels the backdrop will be shown at. */
export function resizePage(width: number, height: number): void {
  if (size.width === width && size.height === height) return;
  size.width = width;
  size.height = height;
  const canvas = backdrop();
  canvas.width = width;
  canvas.height = height;
  canvas.marks = [];
}

const body = Object.assign(new ListElement(), {
  // Strudel prepends its canvas to the body; that is where we learn about it.
  prepend: (element: any) => element.id && elements.set(element.id, element),
});
Object.defineProperties(body, {
  clientWidth: { get: () => size.width },
  clientHeight: { get: () => size.height },
});

/** Takes the files Strudel offers for download, by clicking a link that points at a blob. */
export const downloads = { take: undefined as ((file: Blob) => void) | undefined };

class LinkElement extends ListElement {
  href = "";
  download = "";
  click(): void {
    const file = resolveObjectURL(this.href);
    if (file) downloads.take?.(file as Blob);
  }
}

const documentShim: any = {
  body,
  documentElement: { style: {} },
  createElement: (tag: string) => (tag === "canvas" ? createCanvasElement() : tag === "a" ? new LinkElement() : new ListElement()),
  getElementById: (id: string) => elements.get(id) ?? null,
  querySelector: (selector: string) => elements.get(selector.replace(/^#/, "")) ?? null,
  querySelectorAll: () => [],
};
bindEvents(documentShim, documentEvents);

// --- frames ----------------------------------------------------------------

let frameId = 0;
let frames = new Map<number, (time: number) => void>();

/** Runs what `requestAnimationFrame` queued. The app calls it once per redraw. */
export function runFrames(time: number): void {
  const due = frames;
  frames = new Map();
  for (const callback of due.values()) {
    try {
      callback(time);
    } catch (error) {
      log(`[draw] error: ${(error as Error).message}`, "error");
    }
  }
}

// --- speech ----------------------------------------------------------------

class Utterance {
  text: string;
  lang = "";
  voice: { name: string } | undefined;
  constructor(text: string) {
    this.text = String(text);
  }
}

let speaking: ReturnType<typeof spawn> | undefined;
const speech = {
  getVoices: () => [] as { name: string; lang: string }[],
  cancel: () => speaking?.kill(),
  speak(utterance: Utterance) {
    const command = process.platform === "darwin" ? "say" : "espeak";
    speaking = spawn(command, ["--", utterance.text], { stdio: "ignore" });
    speaking.on("error", () => log(`[speak] ${command} is not available`, "warning"));
  },
};

// --- storage ---------------------------------------------------------------

const stored = new Map<string, string>();
/** Remembers MIDI knob positions between evaluations. */
const localStorage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, String(value)),
  removeItem: (key: string) => void stored.delete(key),
};

// --- install ---------------------------------------------------------------

const windowShim: any = scope;
Object.assign(scope, audio);
bindEvents(windowShim, windowEvents);
Object.assign(windowShim, {
  window: windowShim,
  document: documentShim,
  devicePixelRatio: 1,
  requestAnimationFrame: (callback: (time: number) => void) => {
    frames.set(++frameId, callback);
    return frameId;
  },
  cancelAnimationFrame: (id: number) => frames.delete(id),
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  postMessage: (data: unknown) => queueMicrotask(() => emit("window", "message", { data })),
  localStorage,
  speechSynthesis: speech,
  SpeechSynthesisUtterance: Utterance,
});
Object.defineProperties(windowShim, {
  innerWidth: { get: () => size.width, configurable: true },
  innerHeight: { get: () => size.height, configurable: true },
  location: { value: new URL("https://strudel.cc/"), configurable: true, writable: true },
});
Object.defineProperties(navigator, {
  mediaDevices: { value: audio.mediaDevices, configurable: true },
  // Native MIDI, opened only once a pattern asks for it.
  requestMIDIAccess: {
    configurable: true,
    value: async (options: unknown) => (await import("jzz")).default.requestMIDIAccess(options),
  },
});

const { AudioContext: NativeAudioContext } = audio;

/** Opens an audio output, and makes it the only one. */
export function openAudio(options: object): any {
  const context = new NativeAudioContext(options);
  // Strudel's MIDI package and the MIDI library would each open one of their
  // own, with a clock that does not agree with the music. They get this one.
  scope.AudioContext = function () {
    return context;
  };
  return context;
}

// The library resolves worklet modules from disk, http or blobs. Strudel ships
// its worklets as data URLs, so turn those into blobs on the way in.
const { AudioWorklet } = audio;
const { addModule } = AudioWorklet.prototype;
Object.defineProperty(AudioWorklet.prototype, "addModule", {
  configurable: true,
  value(this: unknown, url: string) {
    if (!url.startsWith("data:")) return addModule.call(this, url);
    const source = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
    return addModule.call(this, URL.createObjectURL(new Blob([source])));
  },
});

// Strudel's soundfont loader only passes a callback for success. Audio that cannot
// be decoded would leave it waiting, and reject a promise that nobody holds, which
// ends the process. It gets no buffer instead, which it reports like any error.
const { BaseAudioContext } = audio;
const { decodeAudioData } = BaseAudioContext.prototype;
Object.defineProperty(BaseAudioContext.prototype, "decodeAudioData", {
  configurable: true,
  value(this: unknown, data: ArrayBuffer, done?: (buffer?: unknown) => void, failed?: (error: Error) => void) {
    return decodeAudioData.call(this, data, done, failed ?? (done && (() => done())));
  },
});

// soundfont2 is CommonJS whose exports Node cannot name ahead of time, which
// breaks the named import inside @strudel/soundfonts.
// This is TypeScript in a checkout and JavaScript in the package.
const soundfont2 = new URL(`./soundfont2${extname(import.meta.url)}`, import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier !== "soundfont2" || context.parentURL === soundfont2) return next(specifier, context);
    return { url: soundfont2, shortCircuit: true };
  },
});
