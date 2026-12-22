// The icons and the link previews, drawn by the app's own code.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { GlobalFonts, createCanvas } from "../../node_modules/@napi-rs/canvas/index.js";
import { drawLogo } from "../../src/logo.ts";
import { css, loadTheme, mix } from "../../src/theme.ts";
import { WORDMARK } from "../src/wordmark.ts";

// Nothing of the player's is read or written.
const home = mkdtempSync(join(tmpdir(), "turdel-images-"));
process.env.TURDEL_HOME = home;
const { createEngine } = await import("../../src/engine.ts");
const { createRoll } = await import("../../src/roll.ts");
const { captureConsole } = await import("../../src/log.ts");

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const theme = loadTheme("poppySeed");

/** The roll alone. Its middle stands 34 units along the line, 4.5 above it. */
function icon(file: string, size: number): void {
  const canvas = createCanvas(size, size);
  const pen: any = canvas.getContext("2d");
  pen.fillStyle = css(theme.bg);
  pen.fillRect(0, 0, size, size);
  const each = size / 11;
  drawLogo(pen, { dough: theme.fg, fillings: theme.fillings, letters: WORDMARK }, size / 2 - 34 * each, size / 2 + 4 * each, each);
  writeFileSync(at(file), canvas.toBuffer("image/png"));
}
icon("../public/favicon.png", 96);
icon("../public/apple-touch-icon.png", 180);

// --- link previews -------------------------------------------------------------

for (const [name, file] of [
  ["Inter", "inter/files/inter-latin-wght-normal.woff2"],
  ["JetBrains Mono", "jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2"],
]) {
  if (!GlobalFonts.registerFromPath(at(`../node_modules/@fontsource-variable/${file}`), `Preview ${name}`)) throw new Error(`Cannot read ${name}`);
}

const restore = captureConsole();
const engine = await createEngine({ silent: true, bare: true });
await engine.ready;
if (!(await engine.evaluate(readFileSync(at("../../examples/night bakery.str"), "utf8"), false))) throw engine.state.error;
restore();
/** A moment when every sound of the pattern can be seen, in cycles. */
const NOW = 7.63;
const haps = engine.state.pattern.queryArc(NOW - 4, NOW + 1.5).filter((hap: any) => hap.whole);
const playing = { haps, time: NOW, state: { ...engine.state, playing: true }, wave: () => new Float32Array(2048).fill(0.2) };

/** What the app looks like, in blocks as in the terminal, beside what it is. */
function preview(file: string, width: number, height: number): void {
  const BLOCK = 8;
  const picture = createCanvas(width / BLOCK, Math.ceil(height / BLOCK));
  const roll = createRoll();
  roll.assign(haps);
  roll.draw(picture.getContext("2d"), playing, theme, { x: picture.width * 0.785, y: picture.height * 0.5, radius: picture.height * 0.66 }, 1000);

  const canvas = createCanvas(width, height);
  const pen: any = canvas.getContext("2d");
  pen.fillStyle = css(theme.bg);
  pen.fillRect(0, 0, width, height);
  pen.imageSmoothingEnabled = false;
  pen.drawImage(picture, 0, 0, width, picture.height * BLOCK);
  // Keeps the words on calm ground.
  const shade = pen.createLinearGradient(width * 0.38, 0, width * 0.66, 0);
  shade.addColorStop(0, css(theme.bg));
  shade.addColorStop(1, css(theme.bg, 0));
  pen.fillStyle = shade;
  pen.fillRect(0, 0, width, height);

  const left = 80;
  const middle = height / 2;
  pen.fillStyle = css(theme.fg);
  const unit = 16;
  for (const letter of WORDMARK) {
    pen.save();
    pen.translate(left + letter.x * unit, middle - 32);
    pen.scale(unit, unit);
    letter.draw(pen);
    pen.restore();
  }
  pen.font = '500 38px "Preview Inter"';
  pen.fillText("Live-code music", left, middle + 44);
  pen.fillText("in your terminal", left, middle + 92);
  pen.font = '26px "Preview JetBrains Mono"';
  pen.fillStyle = css(mix(theme.bg, theme.fg, 0.72));
  pen.fillText("npm install -g turdel-sounds", left, middle + 164);
  writeFileSync(at(file), canvas.toBuffer("image/png"));
}
preview("../public/og.png", 1200, 630);
// GitHub takes this one by hand: Settings, General, Social preview.
preview("../../docs/social.png", 1280, 640);

rmSync(home, { recursive: true });
process.exit();
