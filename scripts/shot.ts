// Renders what the terminal would show to a PNG, to look at the design without
// a terminal: node scripts/shot.ts <out.png> [example] [keys...]
import { writeFileSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import { createTestApp } from "tui";
import { createApp } from "../src/app.ts";
import { createEngine } from "../src/engine.ts";
import { captureConsole, entries } from "../src/log.ts";
import { listExamples } from "../src/patterns.ts";

const { values, positionals } = (await import("node:util")).parseArgs({
  allowPositionals: true,
  options: {
    size: { type: "string", default: "132x40" },
    seconds: { type: "string", default: "4" },
    bare: { type: "boolean", default: false },
    stopped: { type: "boolean", default: false },
    splash: { type: "boolean", default: false },
    log: { type: "boolean", default: false },
  },
});
const [out = "shot.png", name = "night bakery", ...presses] = positionals;
const [columns, rows] = values.size.split("x").map(Number);
const restore = captureConsole();
const engine = await createEngine({ silent: true, bare: values.bare });
await engine.ready;
const example = listExamples().find((each) => each.name === name) ?? { name: "shot", code: name };
const app = createApp({ engine, page: { ...example, kind: "example" }, quit: () => {}, splash: values.splash });
const test = createTestApp({ columns, rows, view: app.view, keys: app.keys, mouse: true, fps: 30 });
const run = async (seconds: number) => {
  for (let frame = 0; frame < seconds * 30; frame++) {
    test.advance(33);
    await new Promise((resolve) => setTimeout(resolve, 33));
  }
};
if (!values.stopped) await app.evaluate();
await run(Number(values.seconds));
for (const press of presses) {
  if (press.startsWith("text:")) test.type(press.slice(5));
  else if (press.startsWith("wait:")) await run(Number(press.slice(5)));
  else test.press(press);
  await run(0.4);
}
restore();
if (values.log) for (const entry of entries) console.log(entry.kind, entry.message);

const WIDE = 10;
const TALL = 20;
const canvas = createCanvas(columns * WIDE, rows * TALL);
const context = canvas.getContext("2d");
context.textBaseline = "alphabetic";
const QUADRANTS = " ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█";
for (let y = 0; y < rows; y++) {
  for (let x = 0; x < columns; x++) {
    const cell = test.cell(x, y);
    const color = (value: unknown, other: string) => (typeof value === "string" && value.startsWith("#") ? value : other);
    context.fillStyle = color(cell.bg, "#000000");
    context.fillRect(x * WIDE, y * TALL, WIDE, TALL);
    context.fillStyle = color(cell.fg, "#ffffff");
    const bits = QUADRANTS.indexOf(cell.text);
    if (bits > 0) {
      for (let quarter = 0; quarter < 4; quarter++) {
        if (bits & (1 << quarter)) context.fillRect(x * WIDE + ((quarter & 1) * WIDE) / 2, y * TALL + ((quarter >> 1) * TALL) / 2, WIDE / 2, TALL / 2);
      }
    } else if (cell.text.trim()) {
      context.font = `${cell.italic ? "italic " : ""}${cell.bold ? "bold " : ""}16px Menlo, monospace`;
      context.fillText(cell.text, x * WIDE, y * TALL + 15);
    }
    if (cell.underline) context.fillRect(x * WIDE, y * TALL + 18, WIDE, 1.5);
  }
}
const { cursor } = test.frame;
if (cursor) context.fillRect(cursor.x * WIDE, cursor.y * TALL, cursor.shape === "bar" ? 2 : WIDE, TALL);
writeFileSync(out, canvas.toBuffer("image/png"));
process.exit();
