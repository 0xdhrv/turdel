import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "./style.css";
import { animate } from "animejs";
import { LOGO, SETTLED, drawLogo } from "../../src/logo.ts";
import { type Theme, themeLabel, themeNames } from "../../src/theme.ts";
import { wear } from "./look.ts";
import { tidy } from "./patterns.ts";
import { giveHands, nudge } from "./hands.ts";
import { BACKDROPS, createPreview } from "./preview.ts";
import type { Player, Slider } from "./strudel.ts";
import { WORDMARK } from "./wordmark.ts";
import { type Track, toLoop, toggled, tracksOf, withLoop } from "./tracks.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// --- look ----------------------------------------------------------------------

let theme: Theme;
const preview = createPreview($("preview"));

const logo = $<HTMLCanvasElement>("logo");
let moment = 0;
function paintLogo(): void {
  const pen = logo.getContext("2d")!;
  const unit = logo.width / LOGO.width;
  // Round letters reach a little below the line they stand on.
  const floor = logo.height - unit * 0.25;
  pen.clearRect(0, 0, logo.width, logo.height);
  drawLogo(pen, { dough: theme.fg, fillings: theme.fillings, letters: WORDMARK }, 0, floor, unit, moment);
}
/** The app's splash: a strip of dough with notes on it rolls up, and leaves the word behind. */
const splash = {
  get moment() {
    return moment;
  },
  set moment(value: number) {
    moment = value;
    paintLogo();
  },
};

const themes = $<HTMLSelectElement>("theme");
const backdrops = $<HTMLSelectElement>("backdrop");
themes.append(...themeNames().map((name) => new Option(themeLabel(name), name)));
backdrops.append(...BACKDROPS.map((name) => new Option(name)));

function dress(): void {
  theme = wear(themes.value);
  preview.setTheme(theme);
  preview.setBackdrop(backdrops.value);
  paintLogo();
}
themes.addEventListener("change", dress);
backdrops.addEventListener("change", dress);
$("shuffle").addEventListener("click", () => {
  const pick = (select: HTMLSelectElement, among = select.length) => {
    select.selectedIndex = (select.selectedIndex + 1 + Math.floor(Math.random() * (among - 1))) % among;
  };
  pick(themes);
  // Never "none", the last one.
  pick(backdrops, backdrops.length - 1);
  dress();
});

dress();
preview.resize();
if (matchMedia("(prefers-reduced-motion: reduce)").matches) splash.moment = SETTLED;
// Both numbers are SETTLED. The Anime.js editor can only change them where they are written out.
else animate(splash, { id: "Logo roll", moment: { from: 0, to: 1500 }, duration: 1500, ease: "linear" });

// --- patterns --------------------------------------------------------------------

const files = import.meta.glob<string>("../../examples/*.str", { query: "?raw", import: "default", eager: true });
const examples = new Map(Object.entries(files).map(([path, code]) => [path.split("/").at(-1)!.replace(".str", ""), tidy(code)]));
// It is about the full-screen piano roll, which the preview does not have.
examples.delete("rolling pin");

const patterns = $<HTMLSelectElement>("pattern");
patterns.append(...[...examples.keys()].map((name) => new Option(name)));
patterns.value = "night bakery";

const { area } = preview;
const instrument = $("instrument");
const play = $<HTMLButtonElement>("play");
const reset = $<HTMLButtonElement>("reset");
const notice = $("notice");
const hint = notice.innerHTML;
area.value = examples.get(patterns.value)!;

let player: Player | undefined;
let toHtml: (code: string) => string;
let busy = false;

function tell(message?: string): void {
  notice.toggleAttribute("data-error", message !== undefined);
  if (message === undefined) notice.innerHTML = hint;
  else notice.textContent = message;
}

function label(): void {
  play.dataset.state = busy ? "busy" : player?.playing ? "playing" : "stopped";
  play.querySelector("span")!.textContent = busy ? "Loading" : player?.playing ? "Stop" : "Play";
  reset.disabled = area.value === examples.get(patterns.value);
}

/** Runs what is in the editor. The picture follows, and the sound does if there is any. */
async function update(aloud = false): Promise<void> {
  const code = area.value;
  try {
    await (aloud ? player!.play(code) : player!.evaluate(code));
    if (code !== area.value) return;
    tell();
    preview.setCode(toHtml(code), true);
    showSliders();
    showTracks();
    if (aloud) preview.roll.ring(performance.now());
  } catch (error) {
    tell((error as Error).message);
  }
}

let following = false;
let behind = false;
/** Runs the code after each change of a hand on it, one run at a time. */
async function follow(): Promise<void> {
  behind = true;
  if (following) return;
  following = true;
  while (behind) {
    behind = false;
    await update();
  }
  following = false;
}

/** Changes the code from outside the editor. */
function rewrite(code: string): void {
  area.value = code;
  preview.setCode(toHtml(code), false);
  label();
  follow();
}

async function start(): Promise<void> {
  if (busy) return;
  busy = true;
  label();
  await loaded;
  if (player) await update(true);
  busy = false;
  label();
}

function stop(): void {
  player?.stop();
  label();
}

play.addEventListener("click", (event) => {
  // After a click the pads listen to the keys. From the keyboard, the focus stays where it is.
  if (event.detail) pads.focus({ preventScroll: true });
  if (player?.playing) stop();
  else start();
});

function open(): void {
  $("title").textContent = patterns.value;
  scale = SCALES[patterns.value] ?? "c4:minor";
  octave = 0;
  if (!player) {
    area.value = examples.get(patterns.value)!;
    return;
  }
  player.forget();
  player.resetTempo();
  tune();
  rewrite(examples.get(patterns.value)!);
}
patterns.addEventListener("change", open);
reset.addEventListener("click", () => {
  open();
  // The button is off now, which would drop the focus.
  pads.focus({ preventScroll: true });
});

let typing: ReturnType<typeof setTimeout>;
area.addEventListener("input", () => {
  if (!player) return;
  preview.setCode(toHtml(area.value), false);
  label();
  clearTimeout(typing);
  // Without sound the picture can follow every word. Music waits to be told.
  if (!player.playing) typing = setTimeout(update, 400);
});
area.addEventListener("keydown", (event) => {
  const command = event.ctrlKey || event.metaKey;
  if (command && (event.key === "Enter" || event.key === "s")) start();
  else if (command && event.key === ".") stop();
  else if (event.altKey && (event.code === "Equal" || event.code === "Minus")) {
    const number = player && preview.numberAt(area.selectionStart);
    if (number) {
      const from = preview.offsetOf(number);
      const old = number.textContent!;
      write(from, old, nudge(old, event.code === "Equal" ? 1 : -1, area.value.slice(0, from)));
      area.setSelectionRange(from, from);
    }
  } else return;
  event.preventDefault();
});

// --- hands -------------------------------------------------------------------------

function write(from: number, old: string, next: string): void {
  if (old !== next) rewrite(area.value.slice(0, from) + next + area.value.slice(from + old.length));
}

giveHands($("preview"), {
  player: () => player,
  offsetOf: preview.offsetOf,
  write,
  caret(offset) {
    area.focus({ preventScroll: true });
    area.setSelectionRange(offset, offset);
  },
  backdrop: () => backdrops.value,
});

// --- tracks ------------------------------------------------------------------------

let tracks: Track[] = [];
const chips = $("tracks");
function showTracks(): void {
  tracks = tracksOf(area.value);
  // The same buttons as before wherever possible, or a toggle would lose the focus.
  while (chips.children.length > tracks.length) chips.lastElementChild!.remove();
  tracks.forEach((track, index) => {
    let chip = chips.children[index] as HTMLButtonElement | undefined;
    if (!chip) {
      chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip";
      chip.addEventListener("click", () => {
        // Read anew: a second click may come before the first has run.
        const now = tracksOf(area.value)[index];
        if (now) rewrite(toggled(area.value, now));
      });
      chips.append(chip);
    }
    chip.textContent = track.name;
    chip.setAttribute("aria-pressed", String(!track.muted));
  });
}

preview.onLight = (words, haps) => {
  tracks.forEach(({ from, to }, index) => {
    const word = words.find(({ at }) => at >= from && at < to);
    const chip = chips.children[index] as HTMLElement;
    chip.style.setProperty("--lit", word?.color ?? "transparent");
  });
  // The pads show the notes of the tune that they can play.
  const sounding = new Set(haps.map(({ value }) => (typeof value?.note === "number" ? value.note : undefined)));
  notes.forEach((note, index) => pads.children[index].toggleAttribute("data-lit", sounding.has(note)));
};

// --- pads --------------------------------------------------------------------------

/** A scale that goes with each example, so that no pad is wrong. */
const SCALES: Record<string, string> = {
  "euclid's kitchen": "a3:minor:pentatonic",
  "first loaf": "c4:minor:pentatonic",
  "glass crumbs": "a4:minor:pentatonic",
  "poppy field": "d4:dorian",
};
const KEYS = "asdfghjk";
const NAMES = ["c", "db", "d", "eb", "e", "f", "gb", "g", "ab", "a", "bb", "b"];
const pads = $("pads");
const voice = $<HTMLSelectElement>("voice");
const loop = $<HTMLButtonElement>("loop");
let scale = "c4:minor";
let octave = 0;
let notes: number[] = [];
/** How many pads make an octave. */
let perOctave = 7;

/** Gives the pads the notes of the scale. */
function tune(): void {
  const steps = player!.scale(scale, 8);
  perOctave = steps.findIndex((note) => note - steps[0] === 12);
  notes = steps.map((note) => note + 12 * octave);
  notes.forEach((note, index) => {
    pads.children[index].querySelector("b")!.textContent = NAMES[note % 12] + (Math.floor(note / 12) - 1);
  });
  $<HTMLButtonElement>("lower").disabled = octave <= -2;
  $<HTMLButtonElement>("higher").disabled = octave >= 2;
  loop.disabled = !player!.hits.length;
}

function strike(index: number): void {
  if (!player) return;
  const pad = pads.children[index] as HTMLElement;
  player.hit(notes[index], voice.value, index + perOctave * octave).catch((error: Error) => tell(error.message));
  loop.disabled = false;
  preview.draw();
  pad.dataset.struck = "";
  setTimeout(() => delete pad.dataset.struck, 120);
}

function shiftOctave(by: number): void {
  if (!player || Math.abs(octave + by) > 2) return;
  octave += by;
  tune();
}
$("lower").addEventListener("click", () => shiftOctave(-1));
$("higher").addEventListener("click", () => shiftOctave(1));

/** The pad a finger or the mouse is on, by pointer, so that sliding across plays them all. */
const touching = new Map<number, number>();
const padUnder = ({ clientX, clientY }: PointerEvent) => [...pads.children].findIndex((pad) => pad.contains(document.elementFromPoint(clientX, clientY)));
pads.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  const index = padUnder(event);
  if (index < 0) return;
  // Touch captures the pointer by itself, and then every move would seem to be on the first pad.
  const target = event.target as Element;
  if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  touching.set(event.pointerId, index);
  strike(index);
});
addEventListener("pointermove", (event) => {
  const last = touching.get(event.pointerId);
  if (last === undefined) return;
  const index = padUnder(event);
  if (index === last) return;
  touching.set(event.pointerId, index);
  if (index >= 0) strike(index);
});
for (const end of ["pointerup", "pointercancel"] as const) addEventListener(end, ({ pointerId }) => touching.delete(pointerId));
// Enter and Space on a pad. A pointer has already played it.
pads.addEventListener("click", (event) => {
  if (!event.detail) strike([...pads.children].indexOf((event.target as Element).closest("button")!));
});

instrument.addEventListener("keydown", (event) => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  // Letters belong to the editor and to the lists while they have the focus.
  if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
  const key = event.key.toLowerCase();
  const index = KEYS.indexOf(key);
  if (key.length === 1 && index >= 0) strike(index);
  else if (key === "z") shiftOctave(-1);
  else if (key === "x") shiftOctave(1);
  else if ((key === "arrowleft" || key === "arrowright") && !(event.target instanceof HTMLInputElement)) {
    // The strudel, for hands on the keyboard: a sixteenth at a time.
    player?.grab();
    player?.turn(key === "arrowleft" ? -1 / 16 : 1 / 16);
    player?.release(0);
    preview.draw();
  } else return;
  event.preventDefault();
});

loop.addEventListener("click", () => {
  rewrite(withLoop(area.value, toLoop(player!.hits, scale, voice.value)));
  player!.forget();
  loop.disabled = true;
  pads.focus({ preventScroll: true });
  const page = area.closest(".page")!;
  page.scrollTop = page.scrollHeight;
});

// --- sliders ----------------------------------------------------------------------

function showSliders(): void {
  const places: Slider[] = player!.sliders.map((slider) => ({ ...slider }));
  $("sliders").replaceChildren(
    ...places.map((slider) => {
      const row = document.createElement("label");
      const name = document.createElement("span");
      const input = document.createElement("input");
      const value = document.createElement("output");
      // Named after what it is given to, such as `.lpf(slider(620))`.
      name.textContent = area.value.slice(0, slider.from).match(/(\w+)\(\s*slider\(\s*$/)?.[1] ?? "slider";
      Object.assign(input, { type: "range", min: slider.min, max: slider.max, step: slider.step, value: slider.value });
      value.textContent = input.value;
      input.addEventListener("input", () => {
        player!.setSlider(slider.id, Number(input.value));
        value.textContent = input.value;
        if (!preview.current) return;
        const by = input.value.length - (slider.to - slider.from);
        area.setRangeText(input.value, slider.from, slider.to);
        const origin = player!.sliders.find(({ id }) => id === slider.id)!;
        slider.to += by;
        for (const other of places) if (other.from > slider.from) [other.from, other.to] = [other.from + by, other.to + by];
        preview.shift(toHtml(area.value), origin.to, by);
        tracks = tracksOf(area.value);
        label();
      });
      row.append(name, input, value);
      return row;
    }),
  );
}

// --- Strudel, once the page stands ---------------------------------------------------

const loaded = Promise.all([import("./strudel.ts"), import("./highlight.ts")]).then(async ([strudel, highlight]) => {
  toHtml = highlight.toHtml;
  player = await strudel.createPlayer();
  // A few turns in, so that the roll is already full.
  player.seek(3.3);
  await update();
  tune();
  preview.start(player);
}).catch((error: Error) => tell(`The preview could not start: ${error.message}`));
// What goes wrong while it plays, such as a sound that does not exist. Strudel only writes that to the console.
document.addEventListener("strudel.log", (event) => {
  const reason = (event as CustomEvent<{ message: string }>).detail.message.match(/^\[.+?\] error: (.+)/s)?.[1];
  if (reason) tell(reason);
});

// --- copy ----------------------------------------------------------------------------

const copy = $<HTMLButtonElement>("copy");
let copied: ReturnType<typeof setTimeout>;
copy.addEventListener("click", async () => {
  await navigator.clipboard.writeText($("install").textContent!);
  copy.textContent = "Copied";
  clearTimeout(copied);
  copied = setTimeout(() => (copy.textContent = "Copy"), 1500);
});
