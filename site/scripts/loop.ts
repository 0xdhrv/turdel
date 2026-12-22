// Records the loop at the top of the README: the app itself, on a screen that is
// not there, while somebody writes a pattern. The clock is ours, so every
// recording comes out the same: node scripts/loop.ts
//
// GitHub shows pictures without scripts, links or fonts. So what the app draws in
// blocks is one sheet of frames that is stepped through, and the text on top of it
// is outlines that come and go with CSS.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { GlobalFonts, SvgExportFlag, createCanvas } from "../../node_modules/@napi-rs/canvas/index.js";
import { createTestApp } from "../../node_modules/tui/dist/index.js";

const COLUMNS = 84;
const ROWS = 24;
/** One cell, in the units of the SVG. Its blocks are 4 by 8. */
const WIDE = 8;
const TALL = 16;
const TICK = 80;
const FONT = 13;
const BLOCKS = " ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█";

const START = `// @title night bakery
setcpm(30)

$: s("bd*4, [~ cp]*2, hh*8")`;
const LINES = [
  `$: note("<c2 a1 f1 g1>*8").s("sawtooth")`,
  `$: chord("<Cm9 Am7 Fm9 G7>").voicing().s("gm_epiano1")`,
  `$: n("0 [2 4] <7 5> [~ 3]").scale("c5:minor").s("triangle")`,
];

// --- the app, on a clock of our own ------------------------------------------

// Nothing of the player's is read or written.
const home = mkdtempSync(join(tmpdir(), "turdel-loop-"));
process.env.TURDEL_HOME = home;
const { createApp } = await import("../../src/app.ts");
const { createEngine, isSounding, spanOf } = await import("../../src/engine.ts");
const { captureConsole } = await import("../../src/log.ts");
const { layerOf } = await import("../../src/roll.ts");
const { settings } = await import("../../src/settings.ts");
const { css, loadTheme } = await import("../../src/theme.ts");
type Hap = import("../../src/engine.ts").Hap;
Object.assign(settings, { autocompletion: false, tooltips: false, pictureFps: 60 });
const theme = loadTheme(settings.theme);

const restore = captureConsole();
const real = await createEngine({ silent: true, bare: true });
await real.ready;
let begun = 0;
let clock = 0;
let haps: Hap[] = [];
const now = () => (real.state.playing ? ((clock - begun) / 1000) * real.cps : 0);

/** A sketch of the sound, for the wave and the middle of the strudel: nothing is played here. */
function sketch(): Float32Array {
  const wave = new Float32Array(2048);
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (const hap of haps.filter((each) => isSounding(each, now()))) {
    const sound = layerOf(hap);
    const age = (now() - spanOf(hap).begin) / real.cps;
    const pitch = sound === "bd" ? 52 : 440 * 2 ** ((real.core.valueToMidi(hap.value, 48) - 69) / 12);
    const loud = Math.exp(-age * (sound === "hh" ? 30 : 4)) * (sound === "bd" ? 0.6 : 0.22);
    for (let at = 0; at < wave.length; at++) {
      const turn = ((at / 44100 + age) * pitch) % 1;
      wave[at] += loud * (sound === "hh" || sound === "cp" ? noise() : sound === "sawtooth" ? turn * 2 - 1 : Math.sin(turn * Math.PI * 2));
    }
  }
  return wave;
}

const engine = Object.create(real, {
  time: { get: now },
  haps: { get: () => haps },
  wave: { value: sketch },
  evaluate: {
    async value(code: string) {
      const good = await real.evaluate(code, false);
      if (!good) throw new Error(`The pattern does not play: ${code}`, { cause: real.state.error });
      if (!real.state.playing) begun = clock;
      real.state.playing = true;
      // What has played stays on the screen, as it does in the app.
      const past = haps.filter((hap) => spanOf(hap).begin < now());
      haps = [...past, ...real.state.pattern.queryArc(now(), 40).filter((hap: Hap) => hap.whole && spanOf(hap).begin >= now())];
      return true;
    },
  },
});

const app = createApp({ engine, page: { name: "night bakery", code: START, kind: "scratch" }, quit: () => {}, splash: true });
const test = createTestApp({ columns: COLUMNS, rows: ROWS, view: app.view, keys: app.keys, fps: 60 });

// --- recording ---------------------------------------------------------------

interface Glyph {
  text: string;
  color: string;
  bold: boolean;
  italic: boolean;
}
/** Each frame: four blocks to a cell, as 0xrrggbb, the letters by cell, and the cursor. */
const pictures: Uint32Array[] = [];
const letters: Map<number, Glyph>[] = [];
const cursors: ({ x: number; y: number } | null)[] = [];

function record(): void {
  const picture = new Uint32Array(COLUMNS * ROWS * 4);
  const text = new Map<number, Glyph>();
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLUMNS; x++) {
      const cell = test.cell(x, y);
      const fg = typeof cell.fg === "string" ? cell.fg : css(theme.fg);
      const bg = typeof cell.bg === "string" ? cell.bg : css(theme.bg);
      const bits = Math.max(0, BLOCKS.indexOf(cell.text));
      for (let quarter = 0; quarter < 4; quarter++) {
        const at = (y * 2 + (quarter >> 1)) * COLUMNS * 2 + x * 2 + (quarter & 1);
        picture[at] = Number.parseInt((bits & (1 << quarter) ? fg : bg).slice(1), 16);
      }
      if (bits === 0 && cell.text.trim()) text.set(y * COLUMNS + x, { text: cell.text, color: fg, bold: !!cell.bold, italic: !!cell.italic });
    }
  }
  pictures.push(picture);
  letters.push(text);
  const { cursor } = test.frame;
  cursors.push(cursor ? { x: cursor.x, y: cursor.y } : null);
}

async function play(ticks: number, each: (tick: number) => void = () => {}): Promise<void> {
  for (let tick = 0; tick < ticks; tick++) {
    each(tick);
    // An evaluation takes a few turns of the event loop, and no time on our clock.
    await new Promise((resolve) => setTimeout(resolve, 5));
    clock += TICK;
    test.advance(TICK);
    record();
  }
}

/** Puts a change on the next beat, where a player would. */
const toBeat = () => play((25 - (Math.round((clock - begun) / TICK) % 25)) % 25);

await play(27);
test.press("ctrl+end");
await play(4);
test.press("ctrl+s");
await play(25);
for (const line of LINES) {
  const typed = `\n${line}`;
  const quick = 3;
  await play(Math.ceil(typed.length / quick), (tick) => {
    // The editor closes brackets and quotes by itself, and steps over the ones that are typed.
    for (const letter of typed.slice(tick * quick, (tick + 1) * quick)) letter === "\n" ? test.press("enter") : test.type(letter);
  });
  await toBeat();
  test.press("ctrl+s");
  await play(12);
}
await play(50);
restore();
if (app.editor.code !== [START, ...LINES].join("\n")) throw new Error(`Typed something else:\n${app.editor.code}`);

// --- the sheet ---------------------------------------------------------------

/** Splits the colors into at most `most` groups of near ones: median cut. */
function palette(count: Map<number, number>, most: number): Map<number, number> {
  const channel = (color: number, at: number) => (color >> (16 - at * 8)) & 255;
  const widest = (colors: number[]) =>
    [0, 1, 2]
      .map((at) => ({ at, range: Math.max(...colors.map((c) => channel(c, at))) - Math.min(...colors.map((c) => channel(c, at))) }))
      .reduce((a, b) => (b.range > a.range ? b : a));
  const boxes = [[...count.keys()]];
  while (boxes.length < most) {
    const next = boxes.map((colors, index) => ({ index, ...widest(colors) })).reduce((a, b) => (b.range > a.range ? b : a));
    if (next.range === 0) break;
    const colors = boxes[next.index].sort((a, b) => channel(a, next.at) - channel(b, next.at));
    const middle = (channel(colors[0], next.at) + channel(colors.at(-1)!, next.at)) / 2;
    const cut = colors.findIndex((color) => channel(color, next.at) > middle);
    boxes.splice(next.index, 1, colors.slice(0, cut), colors.slice(cut));
  }
  const near = new Map<number, number>();
  for (const colors of boxes) {
    const most = colors.reduce((a, b) => (count.get(b)! > count.get(a)! ? b : a));
    for (const color of colors) near.set(color, most);
  }
  return near;
}

function sheet(): { png: Buffer; shades: number } {
  const count = new Map<number, number>();
  for (const picture of pictures) for (const color of picture) count.set(color, (count.get(color) ?? 0) + 1);
  const near = palette(count, 128);
  const shades = [...new Set(near.values())];
  const place = new Map(shades.map((color, index) => [color, index]));
  const width = COLUMNS * 2;
  const height = ROWS * 2 * pictures.length;
  const rows = Buffer.alloc((width + 1) * height);
  pictures.forEach((picture, frame) =>
    picture.forEach((color, at) => {
      rows[(frame * ROWS * 2 + Math.floor(at / width)) * (width + 1) + 1 + (at % width)] = place.get(near.get(color)!)!;
    }),
  );
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const size = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 3], 8);
  const png = Buffer.concat([
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
    chunk("IHDR", header),
    chunk("PLTE", Buffer.from(shades.flatMap((color) => [color >> 16, (color >> 8) & 255, color & 255]))),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return { png, shades: count.size };
}

// --- the letters -------------------------------------------------------------

const fonts = new URL("../node_modules/@fontsource-variable/jetbrains-mono/files/", import.meta.url);
for (const style of ["normal", "italic"]) GlobalFonts.registerFromPath(fileURLToPath(new URL(`jetbrains-mono-latin-wght-${style}.woff2`, fonts)), `Loop ${style}`);
/** Not in the font. */
const SHAPES: Record<string, string> = { "▶": "M1 4.5L7 8.5L1 12.5Z", "■": "M1.5 5.5H6.5V11.5H1.5Z" };

function outline({ text, bold, italic }: Glyph): string {
  if (SHAPES[text]) return SHAPES[text];
  if (!/^[\x21-\x7e•]$/.test(text)) throw new Error(`No outline for ${text}`);
  const canvas = createCanvas(WIDE * 2, TALL * 2, SvgExportFlag.ConvertTextToPaths);
  const context = canvas.getContext("2d");
  context.font = `${bold ? "bold " : ""}${FONT}px "Loop ${italic ? "italic" : "normal"}"`;
  context.fillText(text, (WIDE - context.measureText(text).width) / 2, 12.5);
  const [, path] = canvas.getContent().toString().match(/ d="([^"]+)"/)!;
  return path.replace(/-?\d+\.\d+/g, (number) => String(Math.round(Number(number) * 100) / 100));
}

const total = pictures.length;
const percent = (frame: number) => `${Math.round((frame / total) * 1e5) / 1e3}%`;
/** Steps through values: only where one changes. */
const steps = (value: (frame: number) => string) => {
  let last = "";
  let rules = "";
  for (let frame = 0; frame < total; frame++) {
    const next = value(frame);
    if (next !== last) rules += `${percent(frame)}{${next}}`;
    last = next;
  }
  return `${rules}to{${last}}`;
};

function draw(): string {
  /** What stands still for those who asked for less motion: everything plays, right after the last beat. */
  const poster = total - 25;
  const defs: string[] = [];
  const outlines = new Map<string, string>();
  const drawn = new Map<string, { cell: number; glyph: Glyph; seen: Set<number> }>();
  letters.forEach((text, frame) => {
    for (const [cell, glyph] of text) {
      const key = `${cell} ${Object.values(glyph).join(" ")}`;
      if (!drawn.has(key)) drawn.set(key, { cell, glyph, seen: new Set() });
      drawn.get(key)!.seen.add(frame);
    }
  });
  // Letters that come and go together share one animation, and one color where they can.
  const groups = new Map<string, Map<string, string[]>>();
  const times = new Map<string, Set<number>>();
  for (const { cell, glyph, seen } of drawn.values()) {
    const shape = `${glyph.text}${glyph.bold}${glyph.italic}`;
    if (!outlines.has(shape)) {
      outlines.set(shape, `g${outlines.size.toString(36)}`);
      defs.push(`<path id="${outlines.get(shape)}" d="${outline(glyph)}"/>`);
    }
    const when = [...seen].join();
    times.set(when, seen);
    if (!groups.has(when)) groups.set(when, new Map());
    const colors = groups.get(when)!;
    if (!colors.has(glyph.color)) colors.set(glyph.color, []);
    colors.get(glyph.color)!.push(`<use href="#${outlines.get(shape)}" x="${(cell % COLUMNS) * WIDE}" y="${Math.floor(cell / COLUMNS) * TALL}"/>`);
  }
  const rules: string[] = [];
  const text: string[] = [];
  let index = 0;
  for (const [when, colors] of groups) {
    const seen = times.get(when)!;
    const name = `t${(index++).toString(36)}`;
    rules.push(`@keyframes ${name}{${steps((frame) => `visibility:${seen.has(frame) ? "visible" : "hidden"}`)}}`);
    const inks = [...colors].map(([color, uses]) => `<g fill="${color}">${uses.join("")}</g>`).join("");
    text.push(`<g style="animation-name:${name}"${seen.has(poster) ? "" : ' visibility="hidden"'}>${inks}</g>`);
  }
  const width = COLUMNS * WIDE;
  const height = ROWS * TALL;
  const { png, shades } = sheet();
  const place = (frame: number) => {
    const cursor = cursors[frame];
    return cursor ? `transform:translate(${cursor.x * WIDE}px,${cursor.y * TALL}px)` : "transform:translate(-9px,0)";
  };
  console.log(`${total} frames, ${(total * TICK) / 1000} s, ${shades} colors, ${groups.size} groups of letters, sheet ${Math.round(png.length / 1024)} kB`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 1.05}" height="${height * 1.05}" viewBox="0 0 ${width} ${height}" role="img" aria-label="turdel in a terminal: its logo rolls up, then a pattern is written line by line, and every line that plays adds a filling to the strudel behind the code">
<style>
.f,.t g,.c,.e{animation-duration:${(total * TICK) / 1000}s;animation-iteration-count:infinite;animation-timing-function:step-end}
.f{image-rendering:pixelated;animation-name:f;animation-timing-function:steps(${total});transform:translateY(-${poster * height}px)}
.c{animation-name:c;${place(poster)}}
.e{animation-name:e;animation-timing-function:linear;opacity:0}
.t g g{animation:none}
@keyframes f{from{transform:translateY(0)}to{transform:translateY(-${total * height}px)}}
@keyframes c{${steps(place)}}
@keyframes e{0%,${percent(total - 5)}{opacity:0}${percent(total - 1)},to{opacity:1}}
${rules.join("\n")}
@media (prefers-reduced-motion:reduce){.f,.t g,.c,.e{animation:none}}
</style>
<clipPath id="r"><rect width="${width}" height="${height}" rx="10"/></clipPath>
<defs>${defs.join("")}</defs>
<g clip-path="url(#r)">
<image class="f" width="${width}" height="${height * total}" preserveAspectRatio="none" image-rendering="optimizeSpeed" href="data:image/png;base64,${png.toString("base64")}"/>
<g class="t">${text.join("\n")}</g>
<rect class="c" width="1.5" height="${TALL}" fill="${css(theme.accent)}"/>
<rect class="e" width="${width}" height="${height}" fill="${css(theme.bg)}"/>
</g>
</svg>
`;
}

const file = fileURLToPath(new URL("../../docs/loop.svg", import.meta.url));
const svg = draw();
writeFileSync(file, svg);
console.log(`docs/loop.svg, ${Math.round(svg.length / 1024)} kB`);
rmSync(home, { recursive: true });
process.exit();
