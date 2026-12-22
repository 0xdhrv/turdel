// The screen, as two layers: a picture that reaches every edge, and type set
// directly on it. There are no panes or borders, so the picture has to make way
// for text by itself: behind each glyph it dims toward the page color.
import { type Frame, setCell, widthOf, write } from "tui";
import { type CanvasElement, createCanvasElement } from "./shim.ts";
import type { Pixels } from "./settings.ts";
import { type Rgb, mix } from "./theme.ts";

const QUADRANTS = [" ", "▘", "▝", "▀", "▖", "▌", "▞", "▛", "▗", "▚", "▐", "▜", "▄", "▙", "▟", "█"].map((glyph) => glyph.codePointAt(0)!);
/** The braille bit of each of a cell's eight pixels, row by row. */
const DOTS = [0x01, 0x08, 0x02, 0x10, 0x04, 0x20, 0x40, 0x80];
const SHADES = [" ", "░", "▒", "▓", "█"].map((glyph) => glyph.codePointAt(0)!);
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export interface TextStyle {
  /** A solid color behind the text, instead of the dimmed picture. */
  bg?: Rgb;
  underline?: boolean;
  bold?: boolean;
  italic?: boolean;
  /** Where to stop, exclusive. */
  right?: number;
  left?: number;
}

/** Whether two colors are too alike to be worth repainting. */
const close = (a: Rgb, b: Rgb): boolean =>
  Math.abs((a >> 16) - (b >> 16)) < STEADY && Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) < STEADY && Math.abs((a & 255) - (b & 255)) < STEADY;
const STEADY = 7;

const pack = (r: number, g: number, b: number, n: number): Rgb => (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n);

/** How far each shade is from the page color, up to white or down to black. */
const STEPS = [0, 0.07, 0.16, 0.28, 0.44, 0.66, 1];

/** For each of a channel's 256 values, the nearest that is one of a few shades of the page color. */
function ladder(page: number): Uint8Array {
  const rungs = STEPS.flatMap((step) => [Math.round(page + (255 - page) * step), Math.round(page * (1 - step))]);
  // Shades that are hardly apart would only be more of them.
  const kept = rungs.filter((rung, at) => at < 2 || !rungs.slice(0, at).some((other) => Math.abs(other - rung) < 12));
  return Uint8Array.from({ length: 256 }, (_, value) => kept.reduce((best, rung) => (Math.abs(rung - value) < Math.abs(best - value) ? rung : best)));
}

export type Stage = ReturnType<typeof createStage>;

/** With `few`, pictures make do with few shades, for terminals that keep a copy of each glyph in each color. */
export function createStage(few = false) {
  let ladders: Uint8Array[] = [];
  const shaded = (color: Rgb): Rgb => (few ? (ladders[0][color >> 16] << 16) | (ladders[1][(color >> 8) & 255] << 8) | ladders[2][color & 255] : color);
  /** Two pixels across and four down in each cell, which makes them about square. */
  const picture: CanvasElement = createCanvasElement(2, 4);
  let frame!: Frame;
  let columns = 0;
  let rows = 0;
  let page: Rgb = 0;
  /** The average color of the picture in each cell, for what sits behind text. */
  let behind = new Int32Array(0);
  /** What the picture last showed in each cell, to leave alone what barely changed. */
  let shownFront = new Int32Array(0);
  let shownBack = new Int32Array(0);
  let shownGlyph = new Uint8Array(0);
  /** The picture as it went on the screen, for the frames in which only the text moves. */
  let keptChars = new Uint32Array(0);
  let keptStyles = new Uint32Array(0);
  let keptBehind = new Int32Array(0);

  /** Starts a frame. True when there is no picture yet that `again` could show. */
  function begin(next: Frame, background: Rgb): boolean {
    const resized = next.rect.columns !== columns || next.rect.rows !== rows;
    const anew = resized || page !== background;
    frame = next;
    if (few && (page !== background || !ladders.length)) ladders = [background >> 16, (background >> 8) & 255, background & 255].map(ladder);
    page = background;
    if (resized) {
      columns = frame.rect.columns;
      rows = frame.rect.rows;
      picture.width = Math.max(2, columns * 2);
      picture.height = Math.max(4, rows * 4);
      behind = new Int32Array(columns * rows);
      shownFront = new Int32Array(columns * rows);
      shownBack = new Int32Array(columns * rows);
      shownGlyph = new Uint8Array(columns * rows);
      keptChars = new Uint32Array(columns * rows);
      keptStyles = new Uint32Array(columns * rows);
      keptBehind = new Int32Array(columns * rows);
    }
    return anew;
  }

  /** The picture to draw on, wiped. */
  function canvas(): any {
    const context: any = picture.getContext("2d");
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    context.fillStyle = `#${page.toString(16).padStart(6, "0")}`;
    context.fillRect(0, 0, picture.width, picture.height);
    return context;
  }

  function keep(): void {
    keptChars.set(frame.cells.chars);
    keptStyles.set(frame.cells.styles);
    keptBehind.set(behind);
  }

  /** Puts the last picture on the screen once more. */
  function again(): void {
    frame.cells.chars.set(keptChars);
    frame.cells.styles.set(keptStyles);
    behind.set(keptBehind);
  }

  /** The bare page, for when there is no picture. */
  function blank(): void {
    frame.cells.chars.fill(0x20);
    frame.cells.styles.fill(frame.styles.rgb(page, page));
    behind.fill(page);
    shownGlyph.fill(0);
    shownBack.fill(page);
    keep();
  }

  /** Baking is slow: a cell is only sent again once the change can be seen. True when it cannot. */
  function steady(cell: number, glyph: number, front: Rgb, back: Rgb): boolean {
    const same = glyph === shownGlyph[cell] && (glyph > 0 || back !== page) && close(back, shownBack[cell]) && (!glyph || close(front, shownFront[cell]));
    if (same) return true;
    shownGlyph[cell] = glyph;
    shownFront[cell] = front;
    shownBack[cell] = back;
    return false;
  }

  /** One cell as dots or as a shade: a single color on the page, and a texture for the shape. */
  const colors = [0, 0, 0, 0, 0, 0, 0, 0];
  const away = [0, 0, 0, 0, 0, 0, 0, 0];
  const channels = [0, 0, 0];
  const total = [0, 0, 0];
  function texture(pixels: Uint8ClampedArray, at: number, line: number, mode: "dots" | "shades", under: Rgb, cell: number, x: number, y: number, opaque: boolean): void {
    colors.fill(0);
    away.fill(0);
    total.fill(0);
    channels[0] = under >> 16;
    channels[1] = (under >> 8) & 255;
    channels[2] = under & 255;
    let strongest = 0;
    for (let pixel = 0; pixel < 8; pixel++) {
      const from = at + (pixel >> 1) * line + (pixel & 1) * 4;
      const alpha = pixels[from + 3] / 255;
      for (let channel = 0; channel < 3; channel++) {
        const value = pixels[from + channel] * alpha + channels[channel] * (1 - alpha);
        total[channel] += value;
        colors[pixel] = (colors[pixel] << 8) | Math.round(value);
        away[pixel] = Math.max(away[pixel], Math.abs(value - channels[channel]));
      }
      if (away[pixel] > away[strongest]) strongest = pixel;
    }
    behind[cell] = pack(total[0], total[1], total[2], 8);
    let glyph = 0;
    if (away[strongest] > 12) {
      if (mode === "dots") for (let pixel = 0; pixel < 8; pixel++) glyph |= away[pixel] > away[strongest] * 0.55 ? DOTS[pixel] : 0;
      else glyph = Math.max(1, Math.min(4, Math.round(away.reduce((sum, value) => sum + value) / 8 / 34)));
    }
    let front = glyph ? colors[strongest] : opaque && cell > 0 ? shownFront[cell - 1] : under;
    if (opaque && steady(cell, glyph, front, under)) front = shownFront[cell];
    const character = !glyph ? 0x20 : mode === "dots" ? 0x2800 + glyph : SHADES[glyph];
    setCell(frame.cells, x, y, character, frame.styles.rgb(shaded(front), under));
  }

  /** Reading a canvas back is slow, and an inline one often stays as it was. */
  const read = new WeakMap<CanvasElement, { version: number; pixels: Uint8ClampedArray }>();
  function pixelsOf(canvas: CanvasElement): Uint8ClampedArray {
    const known = read.get(canvas);
    if (known?.version === canvas.version && known.pixels.length === canvas.width * canvas.height * 4) return known.pixels;
    const pixels = (canvas.getContext("2d") as any).getImageData(0, 0, canvas.width, canvas.height).data as Uint8ClampedArray;
    read.set(canvas, { version: canvas.version, pixels });
    return pixels;
  }

  /**
   * Puts a canvas on the screen, two by four pixels to a cell, over whatever is
   * there. `exact` is for one with few colors of its own, which can stay as they are.
   */
  function blit(canvas: CanvasElement, x: number, y: number, mode: Pixels, opaque: boolean, clip = frame.rect, exact = false): void {
    const width = canvas.width;
    const pixels = pixelsOf(canvas);
    const whole = new Uint32Array(pixels.buffer, pixels.byteOffset, pixels.length >> 2);
    // Pixels are red first in memory, which makes red the lowest byte of the number.
    const empty = ((255 << 24) | ((page & 255) << 16) | (page & 0xff00) | (page >> 16)) >>> 0;
    const across = Math.floor(width / 2);
    const down = Math.floor(canvas.height / 4);
    const red = [0, 0, 0, 0];
    const green = [0, 0, 0, 0];
    const blue = [0, 0, 0, 0];
    const light = [0, 0, 0, 0];
    for (let row = Math.max(0, clip.y - y); row < down && y + row < clip.y + clip.rows; row++) {
      for (let column = Math.max(0, clip.x - x); column < across && x + column < clip.x + clip.columns; column++) {
        const cell = (y + row) * columns + x + column;
        const under = opaque ? page : behind[cell];
        // Most of a picture is bare page, which needs no working out.
        const corner = (row * 4 * width) + column * 2;
        const color = whole[corner];
        if (color === (opaque ? empty : 0)) {
          let bare = true;
          for (let at = corner, line = 0; line < 4 && bare; line++, at += width) bare = whole[at] === color && whole[at + 1] === color;
          if (bare) {
            if (!opaque) continue;
            behind[cell] = page;
            shownGlyph[cell] = 0;
            shownBack[cell] = page;
            shownFront[cell] = cell > 0 ? shownFront[cell - 1] : page;
            setCell(frame.cells, x + column, y + row, 0x20, frame.styles.rgb(page, page));
            continue;
          }
        }
        if (mode === "dots" || mode === "shades") {
          texture(pixels, (row * 4 * width + column * 2) * 4, width * 4, mode, under, cell, x + column, y + row, opaque);
          continue;
        }
        let low = 255;
        let high = 0;
        for (let quarter = 0; quarter < 4; quarter++) {
          const top = ((row * 4 + (quarter >> 1) * 2) * width + column * 2 + (quarter & 1)) * 4;
          let r = 0;
          let g = 0;
          let b = 0;
          for (let at = top; at <= top + width * 4; at += width * 4) {
            const alpha = pixels[at + 3] / 255;
            r += pixels[at] * alpha + (under >> 16) * (1 - alpha);
            g += pixels[at + 1] * alpha + ((under >> 8) & 255) * (1 - alpha);
            b += pixels[at + 2] * alpha + (under & 255) * (1 - alpha);
          }
          red[quarter] = r / 2;
          green[quarter] = g / 2;
          blue[quarter] = b / 2;
        }
        if (mode === "half") {
          for (const value of [red, green, blue]) {
            value[0] = value[1] = (value[0] + value[1]) / 2;
            value[2] = value[3] = (value[2] + value[3]) / 2;
          }
        }
        for (let quarter = 0; quarter < 4; quarter++) {
          light[quarter] = red[quarter] * 0.3 + green[quarter] * 0.59 + blue[quarter] * 0.11;
          low = Math.min(low, light[quarter]);
          high = Math.max(high, light[quarter]);
        }
        // Split the four quarters into light and dark, and give each its mean color.
        const split = high - low > 5 ? (low + high) / 2 : 256;
        let glyph = 0;
        let count = 0;
        let fr = 0;
        let fg = 0;
        let fb = 0;
        let br = 0;
        let bg = 0;
        let bb = 0;
        for (let quarter = 0; quarter < 4; quarter++) {
          if (light[quarter] > split) {
            glyph |= 1 << quarter;
            count++;
            fr += red[quarter];
            fg += green[quarter];
            fb += blue[quarter];
          } else {
            br += red[quarter];
            bg += green[quarter];
            bb += blue[quarter];
          }
        }
        let back = pack(br, bg, bb, 4 - count);
        // A blank keeps its neighbor's color, which saves switching to one nobody sees.
        let front = count ? pack(fr, fg, fb, count) : opaque && cell > 0 ? shownFront[cell - 1] : back;
        if (opaque && steady(cell, glyph, front, back)) {
          front = shownFront[cell];
          back = shownBack[cell];
        }
        behind[cell] = pack(fr + br, fg + bg, fb + bb, 4);
        const [ink, paper] = exact ? [front, back] : [shaded(front), shaded(back)];
        setCell(frame.cells, x + column, y + row, ink === paper ? 0x20 : QUADRANTS[glyph], frame.styles.rgb(ink, paper));
      }
    }
  }

  /** The page color with a trace of the picture left in it. */
  const veil = (cell: number, amount: number): Rgb => mix(behind[cell], page, amount);

  /** Dims the picture in a run of cells, and clears what was drawn there. */
  function shade(x: number, y: number, width: number, amount = 0.78, tint?: Rgb): void {
    if (y < 0 || y >= rows) return;
    for (let column = Math.max(0, x); column < Math.min(columns, x + width); column++) {
      const cell = y * columns + column;
      const color = tint === undefined ? veil(cell, amount) : tint;
      behind[cell] = color;
      setCell(frame.cells, column, y, 0x20, frame.styles.rgb(color, color));
    }
  }

  /** The styles with attributes, by number: asking the SDK for one takes making two strings. */
  let dress = new Map<number, number>();
  let wardrobe = -1;
  function dressed(color: Rgb, back: Rgb, { underline, bold, italic }: TextStyle): number {
    if (wardrobe !== frame.styles.generation()) {
      wardrobe = frame.styles.generation();
      dress = new Map();
    }
    const short = (value: Rgb) => ((value >> 9) & 0x7c00) | ((value >> 6) & 0x3e0) | ((value >> 3) & 31);
    const key = ((underline ? 1 : 0) + (bold ? 2 : 0) + (italic ? 4 : 0)) * 2 ** 30 + short(color) * 2 ** 15 + short(back);
    let id = dress.get(key);
    if (id === undefined) {
      id = frame.styles.style({ fg: hex(color), bg: hex(back), underline, bold, italic });
      dress.set(key, id);
    }
    return id;
  }

  /** Sets one line of text and returns the column after it. */
  function text(x: number, y: number, value: string, color: Rgb, style: TextStyle = {}): number {
    const right = Math.min(style.right ?? columns, columns);
    const left = Math.max(style.left ?? 0, 0);
    if (y < 0 || y >= rows) return x;
    const plain = /^[\x20-\x7e]*$/.test(value);
    const parts = plain ? value : segmenter.segment(value);
    for (const part of parts as Iterable<any>) {
      const glyph: string = plain ? part : part.segment;
      const width = plain ? 1 : widthOf(glyph);
      if (width === 0) continue;
      if (x + width > right) break;
      if (x >= left) {
        const back = style.bg ?? veil(y * columns + x, 0.78);
        const packed = style.underline || style.bold || style.italic ? dressed(color, back, style) : frame.styles.rgb(color, back);
        if (width === 1 && plain) setCell(frame.cells, x, y, glyph.charCodeAt(0), packed);
        else write(frame.cells, x, y, glyph, packed);
      }
      x += width;
    }
    return x;
  }

  return {
    picture,
    begin,
    canvas,
    again,
    blank,
    blit,
    shade,
    text,
    finish(mode: Pixels): void {
      blit(picture, 0, 0, mode, true);
      keep();
    },
    get columns() {
      return columns;
    },
    get rows() {
      return rows;
    },
  };
}

// Attributes need a registered style, so keep their colors to 32 levels a
// channel, as packed ones are: a moving picture must not register thousands.
const hex = (color: Rgb): `#${string}` => `#${(color & 0xf8f8f8).toString(16).padStart(6, "0")}`;
