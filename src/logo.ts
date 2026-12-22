// The logo: a strip of dough with notes on it, as flat as a piano roll, is
// rolled up into a strudel, and the word stands where it lay. `drawLogo` draws
// any moment of that. The last one is the logo itself, which `printLogo` turns
// into text for the terminal.
//
// Everything is measured in units of one stroke's width, from the left end of
// the line that the word stands on.
import { createCanvas } from "@napi-rs/canvas";
import { type Rgb, css } from "./theme.ts";

const TURN = Math.PI * 2;

/** How far the roll rolls, and how big it gets by that: the strip is as long as what is rolled up in it. */
const PATH = 34;
const RADIUS = 4.5;
const CORE = 0.35;
/** What each turn adds to the radius: the dough, the filling on it, and a little air. */
const PITCH = (Math.PI * (RADIUS ** 2 - CORE ** 2)) / PATH;
const FILLING = 0.85;
/** The end of the strip that stays flat. */
const TAIL = 5;

/** The size of the finished logo, in units. A spiral is not a circle: at its top it is half a turn thinner. */
export const LOGO = { width: PATH + TAIL, height: 8 };

/** Milliseconds. */
const LAID = 380;
const ROLLED = 1250;
const RISE = 240;
const FALL = 190;
/** When the logo is finished, and when it has been seen. */
export const SETTLED = 1500;
export const SEEN = 1750;

/** The notes on the strip: where each starts, how long it is, and its color. The rhythm is a tresillo. */
const NOTES = [
  [3, 2.2, 0],
  [6, 2.2, 1],
  [9, 1.2, 2],
  [11, 2.2, 3],
  [14, 2.2, 0],
  [17, 1.2, 4],
  [19, 2.6, 1],
  [22.4, 2.6, 5],
  [25.8, 1.8, 2],
  [28.4, 2.6, 0],
  [31.8, 3, 3],
] as const;

type Path = (pen: any) => void;
export interface Letter {
  x: number;
  width: number;
  /** Draws it from its left end, standing on zero. The pen has the dough's color and a stroke's width. */
  draw: Path;
}
/**
 * Strokes along their middle, a unit wide, so that they fall on whole pixels in a
 * terminal. Small letters are 5 units tall, long ones 8.
 */
const LETTERS: Letter[] = [];
{
  const add = (width: number, path: Path) => {
    const last = LETTERS.at(-1);
    const draw: Path = (pen) => {
      pen.beginPath();
      path(pen);
      pen.stroke();
    };
    LETTERS.push({ x: last ? last.x + last.width + 1 : 0, width, draw });
  };
  const t: Path = (pen) => {
    pen.moveTo(1.5, -7);
    pen.lineTo(1.5, -2);
    pen.arcTo(1.5, -0.5, 3, -0.5, 1.5);
    pen.lineTo(4, -0.5);
    pen.moveTo(0, -4.5);
    pen.lineTo(4, -4.5);
  };
  const u: Path = (pen) => {
    pen.moveTo(0.5, -5);
    pen.lineTo(0.5, -2.5);
    pen.arc(2.5, -2.5, 2, Math.PI, Math.PI / 2, true);
    pen.arcTo(4.5, -0.5, 4.5, -2.5, 2);
    pen.moveTo(4.5, -5);
    pen.lineTo(4.5, 0);
  };
  const r: Path = (pen) => {
    pen.moveTo(0.5, -5);
    pen.lineTo(0.5, 0);
    pen.moveTo(0.5, -2.5);
    pen.arcTo(0.5, -4.5, 2.5, -4.5, 2);
    pen.lineTo(3, -4.5);
  };
  const d: Path = (pen) => {
    pen.moveTo(4.5, -2.5);
    pen.arc(2.5, -2.5, 2, 0, TURN);
    pen.moveTo(4.5, -8);
    pen.lineTo(4.5, 0);
  };
  const e: Path = (pen) => {
    pen.moveTo(0.5, -2.5);
    pen.lineTo(4.5, -2.5);
    pen.arc(2.5, -2.5, 2, 0, Math.PI / 2, true);
    pen.lineTo(4.5, -0.5);
  };
  const l: Path = (pen) => {
    pen.moveTo(0.5, -8);
    pen.lineTo(0.5, 0);
  };
  add(4, t);
  add(5, u);
  add(3, r);
  add(5, d);
  add(5, e);
  add(1, l);
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const slowing = (part: number) => 1 - (1 - clamp(part)) ** 3;
/** Goes a little too far, and comes back. */
const springy = (part: number) => 1 + 2.4 * (clamp(part) - 1) ** 3 + 1.4 * (clamp(part) - 1) ** 2;

const radiusAt = (rolled: number) => Math.sqrt(CORE ** 2 + (PITCH * Math.max(0, rolled)) / Math.PI);

/** How much of the strip is rolled up by then. */
function rolledAt(time: number): number {
  const part = clamp((time - LAID) / (ROLLED - LAID));
  const eased = part < 0.5 ? 2 * part * part : 1 - 2 * (1 - part) ** 2;
  // It rolls on for a moment, and rocks back.
  const rock = clamp((time - ROLLED) / (SETTLED - ROLLED));
  return PATH * eased + (part === 1 ? Math.sin(rock * Math.PI) * (1 - rock) * 0.9 : 0);
}

/** When the roll has passed each letter, which is when it can stand up. */
function passedAt({ x, width }: Letter): number {
  let time = LAID;
  while (time < ROLLED && rolledAt(time) - radiusAt(rolledAt(time)) < x + width * 0.6) time += 4;
  return time;
}

export interface Inks {
  /** The word and the dough. */
  dough: Rgb;
  fillings: Rgb[];
  /** Other letters than the terminal's, for where there are pixels enough for real ones. */
  letters?: Letter[];
}

/** Draws the logo as it is at a time, in milliseconds since it began. `unit` is a stroke's width in pixels. */
export function drawLogo(pen: any, { dough, fillings, letters = LETTERS }: Inks, left: number, floor: number, unit: number, time = Infinity): void {
  const rolled = time >= SETTLED ? PATH : rolledAt(time);
  const outer = radiusAt(rolled);
  const angle = (radius: number) => (TURN * radius) / PITCH;
  /** Where a place on the strip is by now: still flat, or wound up around the middle. */
  const place = (along: number, above: number): [number, number] => {
    if (along >= rolled) return [along, -above];
    const radius = radiusAt(along);
    const turned = angle(outer) - angle(radius);
    const from = Math.max(0, radius - above);
    return [rolled - from * Math.sin(turned), -outer + from * Math.cos(turned)];
  };
  const strip = (from: number, to: number, above: number) => {
    pen.beginPath();
    pen.moveTo(...place(from, above));
    for (let along = from; along < to; along += 0.25) pen.lineTo(...place(along, above));
    pen.lineTo(...place(to, above));
    pen.stroke();
  };

  pen.save();
  pen.translate(left, floor);
  pen.scale(unit, unit);
  pen.lineCap = "butt";
  pen.lineJoin = "round";
  pen.strokeStyle = pen.fillStyle = css(dough);
  pen.lineWidth = 1;

  for (const letter of letters) {
    const passed = passedAt(letter);
    if (time <= passed) continue;
    pen.save();
    pen.translate(letter.x, 0);
    if (time < SETTLED) {
      // Out of the line the strip lay on.
      pen.beginPath();
      pen.rect(-1, -10, 8, 10);
      pen.clip();
      pen.translate(0, (1 - springy((time - passed) / RISE)) * 9);
    }
    letter.draw(pen);
    pen.restore();
  }

  const laid = (PATH + TAIL) * slowing(time / LAID);
  // Real letters have round ends, and then the dough has them, too.
  const end = letters === LETTERS ? 0 : 0.5;
  if (end) pen.lineCap = "round";
  if (laid - end > Math.max(rolled, end)) strip(end, laid - end, 0.5);
  pen.lineCap = "butt";

  pen.lineWidth = FILLING;
  NOTES.forEach(([from, length, color], index) => {
    const fall = clamp((time - 60 - index * 24) / FALL);
    if (fall <= 0) return;
    pen.strokeStyle = css(fillings[color % fillings.length], Math.min(1, fall * 2));
    strip(from, from + length, 1 + FILLING / 2 + (1 - fall * fall) * 7);
  });
  pen.restore();
}

/** The time after which the logo has made way for the code. */
export const GONE = SEEN + 320;

/** How many pixels a stroke may be wide on a screen this big, or none if there is no room for the logo. */
export function logoUnit(columns: number, rows: number): number | undefined {
  const fits = (unit: number, share: number) => LOGO.width * unit <= columns * 2 * share && (LOGO.height + 2) * unit <= rows * 4;
  return [8, 6].find((unit) => fits(unit, 0.75)) ?? [4, 2].find((unit) => fits(unit, 1));
}

/**
 * One frame of the splash screen. At its end the line that means "now" crosses
 * the page, and the code is what it leaves behind: this returns how many pixels
 * from the left it has got.
 */
export function drawSplash(pen: any, inks: Inks & { page: Rgb; now: Rgb }, width: number, height: number, unit: number, time: number): number {
  pen.fillStyle = css(inks.page);
  pen.fillRect(0, 0, width, height);
  // On whole cells, or straight strokes would blur.
  const left = Math.round((width - LOGO.width * unit) / 4) * 2;
  const floor = Math.round((height + LOGO.height * unit) / 8) * 4;
  drawLogo(pen, inks, left, floor, unit, time);
  if (time <= SEEN) return 0;
  const part = clamp((time - SEEN) / (GONE - SEEN));
  const reached = Math.floor((width * part ** 1.6) / 2) * 2;
  pen.fillStyle = css(inks.now);
  pen.fillRect(reached, 0, 2, height);
  return reached;
}

const QUADRANTS = " ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█";

/**
 * The finished logo as lines of text, 39 columns by 4. The word takes the
 * terminal's own text color, since nobody knows what it stands on there.
 * `paint` names a color as a terminal wants it, or is null for one without any.
 */
export function printLogo(fillings: Rgb[], paint: ((color: Rgb) => string) | null): string {
  const UNIT = 16;
  const columns = LOGO.width;
  const rows = LOGO.height / 2;
  // A cell is one unit wide and two tall, and each of its quarters half of that.
  const [wide, tall] = [UNIT / 2, UNIT];
  const canvas = createCanvas(columns * UNIT, rows * UNIT * 2);
  const pen: any = canvas.getContext("2d");
  const inks = [0xffffff, ...(paint ? fillings : [])];
  drawLogo(pen, { dough: inks[0], fillings: inks.slice(1) }, 0, canvas.height, UNIT);
  const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);

  /** The ink that covers most of a quarter, or -1 when that is none. */
  const inkOf = (column: number, row: number): number => {
    const seen = new Map<number, number>();
    for (let y = row * tall; y < (row + 1) * tall; y++) {
      for (let x = column * wide; x < (column + 1) * wide; x++) {
        const at = (y * canvas.width + x) * 4;
        let ink = -1;
        if (data[at + 3] > 127) {
          const off = (color: Rgb) => Math.abs((color >> 16) - data[at]) + Math.abs(((color >> 8) & 255) - data[at + 1]) + Math.abs((color & 255) - data[at + 2]);
          ink = inks.reduce((best, color, index) => (off(color) < off(inks[best]) ? index : best), 0);
        }
        seen.set(ink, (seen.get(ink) ?? 0) + 1);
      }
    }
    return [...seen].reduce((most, each) => (each[1] > most[1] ? each : most))[0];
  };

  const lines: string[] = [];
  for (let row = 0; row < rows; row++) {
    let line = "";
    let worn = "";
    for (let column = 0; column < columns; column++) {
      const quarters = [0, 1, 2, 3].map((quarter) => inkOf(column * 2 + (quarter & 1), row * 2 + (quarter >> 1)));
      const used = [...new Set(quarters)].filter((ink) => ink >= 0).sort((a, b) => a - b);
      const [front = -1, back = -1] = used;
      // Two inks fill a cell between them. With bare page as well, there is only room for one.
      const both = back >= 0 && !quarters.includes(-1);
      const bits = quarters.reduce((sum, ink, quarter) => sum + (ink >= 0 && (ink === front || !both) ? 1 << quarter : 0), 0);
      const wears = paint ? `\x1b[${front > 0 ? `38;${paint(inks[front])}` : 39};${both ? `48;${paint(inks[back])}` : 49}m` : "";
      if (bits && wears !== worn) line += worn = wears;
      else if (!bits && worn) {
        line += "\x1b[0m";
        worn = "";
      }
      line += QUADRANTS[bits];
    }
    lines.push((line + (worn && "\x1b[0m")).trimEnd());
  }
  return `${lines.join("\n")}\n`;
}
