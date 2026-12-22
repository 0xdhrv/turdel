// The icons and the link preview, drawn by the app's own logo code.
import { writeFileSync } from "node:fs";
import { createCanvas } from "../../node_modules/@napi-rs/canvas/index.js";
import { LOGO, drawLogo } from "../../src/logo.ts";
import { WORDMARK } from "../src/wordmark.ts";
import { css, loadTheme } from "../../src/theme.ts";

const theme = loadTheme("poppySeed");
const inks = { dough: theme.fg, fillings: theme.fillings, letters: WORDMARK };

function image(file: string, width: number, height: number, left: number, floor: number, unit: number): void {
  const canvas = createCanvas(width, height);
  const pen: any = canvas.getContext("2d");
  pen.fillStyle = css(theme.bg);
  pen.fillRect(0, 0, width, height);
  drawLogo(pen, inks, left, floor, unit);
  writeFileSync(new URL(`../public/${file}`, import.meta.url), canvas.toBuffer("image/png"));
}

const unit = 24;
image("og.png", 1200, 630, (1200 - LOGO.width * unit) / 2, (630 + LOGO.height * unit) / 2, unit);
/** The roll alone. Its middle stands 34 units along the line, 4.5 above it. */
const icon = (file: string, size: number) => {
  const each = size / 11;
  image(file, size, size, size / 2 - 34 * each, size / 2 + 4 * each, each);
};
icon("favicon.png", 96);
icon("apple-touch-icon.png", 180);
