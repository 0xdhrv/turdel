// The way out to the terminal. TUI SDK composes each frame; this decides what
// has to be sent for it. Fewer bytes are what makes a terminal feel quick, so
// text that scrolls is moved by the terminal itself, a color is only named when
// it changes, and a frame that changes nothing is not sent at all.
import type { ColorDepth, Frame } from "tui";

type Cells = Frame["cells"];
type Styles = Frame["styles"];

/** Block characters that look the same with their two colors swapped, and as which other one. */
const FLIPPED = new Map([..."▘▝▀▖▌▞▛█"].map((glyph, at) => [glyph, "▟▙▄▜▐▚▗ "[at]]).flatMap(([one, other]) => [[one.codePointAt(0)!, other.codePointAt(0)!], [other.codePointAt(0)!, one.codePointAt(0)!]] as [number, number][]).filter(([one]) => one !== 0x20));
/** What every frame from TUI SDK starts with; anything else is passed on as it is. */
const FRAME = "\x1b[?2026h\x1b[?25l";
/** What follows when the terminal was cleared or resized, and has to be drawn anew. */
const ANEW = `${FRAME}\x1b[0m\x1b[2J`;
const SPACE = 0x20;
/** Codes from here on are characters of several code points, kept in a list of their own. */
const CLUSTER = 0x80000000;
/** A style with this bit holds its two colors itself, at five bits a channel. */
const PACKED = 0x80000000;
const RGB = 0x1000000;
/** An unchanged stretch this short is sent again rather than jumped over. */
const GAP = 4;
/** Everything is sent again this often, in milliseconds: some terminals lose part of what they show. */
const HEAL = 4000;
/**
 * How many glyphs a terminal may be made to keep. xterm.js, which is what
 * editors and desktop apps show terminals with, keeps a picture of every glyph
 * in every pair of colors it ever had, and shows pieces of the wrong ones once
 * it has to make room. That is after about 14000 in small type, and after half
 * as many in large type.
 */
const KEPT = 5000;
/** Makes xterm.js start over with an empty store: it does when a color changes. Nobody sees this one gray do so. */
const EMPTY = ["\x1b]4;254;rgb:e4/e4/e5\x1b\\", "\x1b]4;254;rgb:e4/e4/e4\x1b\\"];
const SGR = [
  [1, 1],
  [2, 2],
  [4, 3],
  [8, 4],
  [16, 7],
  [32, 9],
] as const;
/** Underline, inverse and strikethrough show on a blank, too. */
const SHOWS_ON_BLANK = 8 | 16 | 32;

interface Stream {
  readonly isTTY?: boolean;
  readonly columns?: number;
  readonly rows?: number;
  on(event: "resize", listener: () => void): unknown;
  off(event: "resize", listener: () => void): unknown;
}

/** Rows `top` up to `bottom` moved up by `by`, or down when negative. */
export interface Shift {
  top: number;
  bottom: number;
  by: number;
}

const starts = (bytes: Uint8Array, text: string): boolean => {
  if (bytes.length < text.length) return false;
  for (let at = 0; at < text.length; at++) if (bytes[at] !== text.charCodeAt(at)) return false;
  return true;
};

const unpack = (value: number): number => {
  const [r, g, b] = [(value >> 10) & 31, (value >> 5) & 31, value & 31];
  return RGB | (((r << 3) | (r >> 2)) << 16) | (((g << 3) | (g >> 2)) << 8) | ((b << 3) | (b >> 2));
};

/** The nearest of the 256 colors that every terminal has: from its color cube, or its grays. */
const nearest = new Map<number, number>();
export function indexed(rgb: number): number {
  let index = nearest.get(rgb);
  if (index === undefined) {
    const channels = [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255];
    const levels = channels.map((value) => (value < 48 ? 0 : value < 115 ? 1 : Math.round((value - 55) / 40)));
    const off = (made: number[]) => made.reduce((sum, value, at) => sum + (value - channels[at]) ** 2, 0);
    const gray = Math.max(0, Math.min(23, Math.round((channels[0] + channels[1] + channels[2]) / 30 - 0.8)));
    const cube = levels.map((level) => (level ? level * 40 + 55 : 0));
    index = off([gray, gray, gray].map((level) => level * 10 + 8)) < off(cube) ? 232 + gray : 16 + levels[0] * 36 + levels[1] * 6 + levels[2];
    nearest.set(rgb, index);
  }
  return index;
}

/** Whether a terminal may keep a copy of each glyph in each color. These are known not to; any other might. */
export const keepsColors = ({ TERM = "", TERM_PROGRAM = "", WT_SESSION }: Record<string, string | undefined>): boolean =>
  !WT_SESSION && !/ghostty|iterm|kitty|wezterm|apple_terminal|alacritty|foot/i.test(`${TERM} ${TERM_PROGRAM}`);

/** Turns frames of cells into the bytes that change the terminal from the last one to this one. */
export function createPainter(truecolor = true, keeps = false) {
  /** The glyphs the terminal had to draw since its store was last emptied, each with its colors. */
  const kept = new Set<number>();
  let most = 0;
  let emptied = 0;
  const keep = (char: number, fg: number, bg: number, attr: number) => char !== SPACE && kept.add(Math.imul(Math.imul(Math.imul(char, 0x9e3779b1) ^ fg, 0x85ebca6b) ^ bg, 0xc2b2ae35) ^ attr);

  let columns = 0;
  let rows = 0;
  /** What the terminal shows. A character of -1 is not known. */
  let chars = new Float64Array(0);
  let fore = new Int32Array(0);
  let back = new Int32Array(0);
  let attrs = new Uint8Array(0);
  let clusters: string[] = [];
  let cursor = "";
  let healed = -1;
  let healedAt = 0;

  function forget(from = 0, to = rows): void {
    chars.fill(-1, from * columns, to * columns);
  }

  /** The next frame's cells, resolved to colors. */
  let next = { chars, fore, back, attrs };
  function resolve(cells: Cells, styles: Styles): void {
    let last = -1;
    let fg = -1;
    let bg = -1;
    let attr = 0;
    for (let cell = 0; cell < columns * rows; cell++) {
      const id = cells.styles[cell];
      if (id !== last) {
        last = id;
        if (id >= PACKED) {
          fg = unpack((id >>> 15) & 0x7fff);
          bg = unpack(id & 0x7fff);
          attr = 0;
        } else {
          fg = styles.foregrounds[id] ?? -1;
          bg = styles.backgrounds[id] ?? -1;
          attr = styles.attributes[id] ?? 0;
        }
      }
      const char = cells.widths[cell] === 0 ? 0 : cells.chars[cell];
      next.chars[cell] = char;
      next.back[cell] = bg;
      // A blank has no ink, so its color and weight are nobody's business.
      const blank = char === SPACE && !(attr & SHOWS_ON_BLANK);
      next.fore[cell] = blank ? -2 : fg;
      next.attrs[cell] = blank ? 0 : attr;
    }
  }

  const same = (cell: number, before: number, names: string[]): boolean => {
    const char = next.chars[cell];
    return (
      char === chars[before] &&
      next.back[cell] === back[before] &&
      next.fore[cell] === fore[before] &&
      next.attrs[cell] === attrs[before] &&
      (char < CLUSTER || names[char - CLUSTER] === clusters[char - CLUSTER])
    );
  };

  /** Lets the terminal move rows it already shows, when that leaves less to send. */
  function shift({ top, bottom, by }: Shift, names: string[]): string {
    const tall = bottom - top;
    if (top < 0 || bottom > rows || by === 0 || Math.abs(by) >= tall) return "";
    let still = 0;
    let moved = Math.abs(by) * columns;
    for (let y = top; y < bottom; y++) {
      const from = y + by;
      for (let cell = y * columns; cell < (y + 1) * columns; cell++) {
        if (!same(cell, cell, names)) still++;
        if (from >= top && from < bottom && !same(cell, cell + by * columns, names)) moved++;
      }
    }
    if (moved >= still * 0.8) return "";
    for (const kept of [chars, fore, back, attrs]) {
      if (by > 0) kept.copyWithin(top * columns, (top + by) * columns, bottom * columns);
      else kept.copyWithin((top - by) * columns, top * columns, (bottom + by) * columns);
    }
    if (by > 0) forget(bottom - by, bottom);
    else forget(top, top - by);
    return `\x1b[0m\x1b[${top + 1};${bottom}r\x1b[${Math.abs(by)}${by > 0 ? "S" : "T"}\x1b[r`;
  }

  const color = (value: number, base: number): string =>
    value < 0 ? String(base + 9) : value & RGB && !truecolor ? `${base + 8};5;${indexed(value & 0xffffff)}` : value & RGB ? `${base + 8};2;${(value >> 16) & 255};${(value >> 8) & 255};${value & 255}` : `${base + 8};5;${value}`;

  /**
   * The bytes that show these cells, or none when nothing changed. While the
   * picture is `busy`, healing goes row by row, so that no frame is a heavy one.
   */
  function paint(cells: Cells, styles: Styles, place: Frame["cursor"], now: number, moved?: Shift, busy = false, anew = false): string {
    if (cells.columns !== columns || cells.rows !== rows) {
      ({ columns, rows } = cells);
      const size = columns * rows;
      [chars, fore, back, attrs] = [new Float64Array(size), new Int32Array(size), new Int32Array(size), new Uint8Array(size)];
      next = { chars: new Float64Array(size), fore: new Int32Array(size), back: new Int32Array(size), attrs: new Uint8Array(size) };
      anew = true;
    }
    resolve(cells, styles);
    let start = "";
    if (keeps && kept.size >= most) {
      start = EMPTY[emptied++ % 2];
      kept.clear();
      // What is on the screen goes right back in.
      for (let cell = 0; cell < columns * rows; cell++) keep(next.chars[cell], next.fore[cell], next.back[cell], next.attrs[cell]);
      most = Math.max(KEPT, kept.size * 2);
    }
    let body = "";
    if (anew) {
      forget();
      body = "\x1b[0m\x1b[2J";
      cursor = "?";
      [healed, healedAt] = [0, now];
    } else {
      if (moved) body = shift(moved, cells.clusters);
      const due = Math.floor(((now - healedAt) / HEAL) * rows);
      if (due > 0 && (busy || due >= rows)) {
        for (let row = 0; row < Math.min(due, rows); row++) {
          healed = (healed + 1) % rows;
          forget(healed, healed + 1);
        }
        healedAt = now;
      }
    }

    // Where the terminal's own cursor is, and what it would write with.
    let atX = Number.NaN;
    let atY = -1;
    let penFore = -3;
    let penBack = -3;
    let penAttrs = 0;
    let pen = false;
    const names = cells.clusters;
    const put = (cell: number) => {
      let char = next.chars[cell];
      let fg = next.fore[cell];
      let bg = next.back[cell];
      const attr = next.attrs[cell];
      // Pictures are two colors to a cell, and either may be the ink: take what is already in the pen.
      if (!keeps && char >= 0x2580 && char <= 0x259f && !attr && (bg === penFore || fg === penBack) && fg !== -1 && bg !== -1) {
        const flipped = FLIPPED.get(char);
        const [asIs, turned] = [Number(fg !== penFore) + Number(bg !== penBack), Number(bg !== penFore && flipped !== SPACE) + Number(fg !== penBack)];
        if (flipped !== undefined && turned < asIs) [char, fg, bg] = [flipped, flipped === SPACE ? -2 : bg, fg];
      }
      let sgr = "";
      if (!pen || attr !== penAttrs) {
        sgr = "0";
        for (const [bit, code] of SGR) if (attr & bit) sgr += `;${code}`;
        [penFore, penBack, penAttrs, pen] = [-1, -1, attr, true];
      }
      if (fg !== penFore && fg !== -2) {
        sgr += `${sgr && ";"}${color(fg, 30)}`;
        penFore = fg;
      }
      if (bg !== penBack) {
        sgr += `${sgr && ";"}${color(bg, 40)}`;
        penBack = bg;
      }
      if (sgr) body += `\x1b[${sgr}m`;
      if (keeps) keep(char, fg, bg, attr);
      const width = cells.widths[cell];
      body += char >= CLUSTER ? (names[char - CLUSTER] ?? "\ufffd") : drawable(char);
      atX += width;
      // Terminals do not agree on how wide these are, so say again where to go on.
      if (width === 2 || char >= CLUSTER) atX = Number.NaN;
    };

    for (let y = 0; y < rows; y++) {
      const start = y * columns;
      let x = 0;
      while (x < columns) {
        const cell = start + x;
        if (same(cell, cell, names)) {
          x++;
          continue;
        }
        // Half of a wide character changes by drawing the whole.
        if (next.chars[cell] === 0 && x > 0) x--;
        if (atY !== y || atX !== x) {
          const ahead = x - atX;
          if (atY === y && ahead > 0 && ahead <= GAP) for (let gap = start + atX; gap < start + x; gap++) put(gap);
          if (atY !== y || atX !== x) body += atY === y && x > atX ? `\x1b[${x - atX}C` : `\x1b[${y + 1};${x + 1}H`;
          [atX, atY] = [x, y];
        }
        put(start + x);
        x += Math.max(1, cells.widths[start + x]);
        // At the edge a terminal holds the cursor back until it knows whether to wrap.
        if (x >= columns) atX = Number.NaN;
      }
    }
    chars.set(next.chars);
    fore.set(next.fore);
    back.set(next.back);
    attrs.set(next.attrs);
    clusters = names.slice();

    const shown = place ? `\x1b[${Math.max(0, Math.min(rows - 1, Math.floor(place.y))) + 1};${Math.max(0, Math.min(columns - 1, Math.floor(place.x))) + 1}H\x1b[?25h` : "";
    if (!start && !body && shown === cursor) return "";
    cursor = shown;
    return `${FRAME}${start}${body}${shown}\x1b[?2026l`;
  }

  return {
    paint,
    /** Takes nothing for granted any more: not what the terminal shows, nor what it keeps. */
    forget(): void {
      forget();
      most = 0;
    },
    /** Gives the terminal back as it was. */
    end: (): string => (emptied ? "\x1b]104;254\x1b\\" : ""),
  };
}

const plain = Array.from({ length: 256 }, (_, code) => (code > 0x1f && (code < 0x7f || code > 0x9f) ? String.fromCharCode(code) : "\ufffd"));
/** A character a terminal can show: never one that it would take for a command. */
const drawable = (code: number): string => (code < 256 ? plain[code] : code >= 0xd800 && code <= 0xdfff ? "\ufffd" : code > 0x10ffff ? "\ufffd" : String.fromCodePoint(code));

export interface Source {
  frame: Frame;
  /** What scrolled since the last frame. */
  shift: () => Shift | undefined;
  /** Whether frames follow each other quickly right now. */
  busy: () => boolean;
}

export function createScreen(stream: Stream, write: (bytes: Uint8Array | string) => unknown, colors: ColorDepth = "truecolor", keeps = false) {
  const painter = createPainter(colors === "truecolor", keeps);
  // With 16 colors or none, which colors to take is better left to TUI SDK.
  const ours = colors === "truecolor" || colors === "256";
  let source: Source | undefined;
  let frames = 0;
  let sent = 0;
  let cost = 0;

  function send(bytes: Uint8Array | string): unknown {
    const begun = performance.now();
    const result = write(bytes);
    // Writing to a terminal waits until it has taken everything, so this is how far behind it is.
    cost += (performance.now() - begun - cost) * 0.1;
    sent += bytes.length;
    return result;
  }

  return {
    output: {
      get isTTY() {
        return stream.isTTY;
      },
      get columns() {
        return stream.columns;
      },
      get rows() {
        return stream.rows;
      },
      write(bytes: Uint8Array | string): unknown {
        if (typeof bytes === "string" || !source || !ours || !starts(bytes, FRAME)) return send(bytes);
        const { frame } = source;
        const text = painter.paint(frame.cells, frame.styles, frame.cursor, performance.now(), source.shift(), source.busy(), starts(bytes, ANEW));
        frames++;
        return text ? send(Buffer.from(text)) : true;
      },
      on: (event: "resize", listener: () => void) => stream.on(event, listener),
      off: (event: "resize", listener: () => void) => stream.off(event, listener),
    },
    /** From here on, frames are painted from their cells rather than passed on. */
    attach(from: Source): void {
      source = from;
      painter.forget();
    },
    /** Sends everything again with the next frame, for a terminal that lost some of it. */
    repaint: () => painter.forget(),
    end: () => write(painter.end()),
    /** How long the terminal takes to accept a frame, in milliseconds. */
    get cost() {
      return cost;
    },
    /** Frames drawn and bytes sent since this was last asked. */
    count() {
      const counted = { frames, sent };
      frames = sent = 0;
      return counted;
    },
  };
}
