import assert from "node:assert/strict";
import { test } from "node:test";
import { createTestApp, runApp, setCell, write } from "tui";
import { type Shift, createPainter, createScreen, keepsColors } from "../src/screen.ts";

const COLUMNS = 24;
const ROWS = 9;

/** Just enough of a terminal to read back what the painter sends: text, colors, moves and scrolling. */
function createTerminal() {
  const blank = () => ({ text: " ", style: "" });
  let screen = Array.from({ length: ROWS }, () => Array.from({ length: COLUMNS }, blank));
  let [x, y, style] = [0, 0, ""];
  let region = [0, ROWS];
  return {
    screen: () => screen,
    lose: (row: number) => (screen[row] = Array.from({ length: COLUMNS }, blank)),
    feed(bytes: string): void {
      for (const [, codes, letter, text] of bytes.matchAll(/\x1b\[([?\d;]*)([A-Za-z])|([^\x1b])/gu)) {
        if (text) {
          assert.ok(x < COLUMNS, "writes past the edge");
          screen[y][x++] = { text, style };
          if (/\p{Script=Han}/u.test(text)) screen[y][x++] = { text: "", style };
          continue;
        }
        const [a = 0, b = 0] = codes.split(";").map(Number);
        if (letter === "H") [y, x] = [a - 1, b - 1];
        else if (letter === "C") x += a;
        else if (letter === "J") screen = Array.from({ length: ROWS }, () => Array.from({ length: COLUMNS }, blank));
        else if (letter === "r") [region, x, y] = [codes ? [a - 1, b] : [0, ROWS], 0, 0];
        else if (letter === "S" || letter === "T") {
          const [top, bottom] = region;
          for (let row = 0; row < a; row++) {
            const fresh = Array.from({ length: COLUMNS }, blank);
            if (letter === "S") screen.splice(bottom - 1, 0, ...(screen.splice(top, 1), [fresh]));
            else screen.splice(top, 0, ...(screen.splice(bottom - 1, 1), [fresh]));
          }
        } else if (letter === "m") {
          const [, , fg = ""] = style.split("|");
          const [bold, bg] = style.split("|");
          const parts = { bold: bold ?? "", bg: bg ?? "", fg };
          if (/^0/.test(codes)) Object.assign(parts, { bold: /^0;1(;|$)/.test(codes) ? "bold" : "", bg: "", fg: "" });
          parts.fg = codes.match(/38;2;(\d+;\d+;\d+)/)?.[1] ?? parts.fg;
          parts.bg = codes.match(/48;2;(\d+;\d+;\d+)/)?.[1] ?? parts.bg;
          style = `${parts.bold}|${parts.bg}|${parts.fg}`;
        }
      }
    },
  };
}

/** A blank has no ink, so what color it would have does not count. */
const look = ({ text, style }: { text: string; style: string }) => (text === " " ? ` ${style.split("|")[1]}` : `${text}${style}`);

test("shows the same as drawing everything anew, whatever changed", () => {
  let seed = 7;
  const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
  let lines = Array.from({ length: 60 }, (_, row) => `${row} ${random(1e9)}${random(1e9)}`.slice(0, 18) + (row % 7 ? "" : "漢字"));
  let [top, tint] = [0, 0];
  const tui = createTestApp({
    fps: 60,
    columns: COLUMNS,
    rows: ROWS,
    view(frame) {
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLUMNS; x++) setCell(frame.cells, x, y, 0x20, frame.styles.rgb(0, 0x102030));
      for (let y = 1; y < ROWS - 1; y++) write(frame.cells, 0, y, lines[top + y], frame.styles.style({ fg: `#${"f084"[(top + y + tint) % 4]}08040`, bg: "#102030", bold: (top + y) % 3 === 0 }));
      write(frame.cells, 0, ROWS - 1, `foot ${random(5)}`, frame.styles.rgb(0xffffff, 0x102030));
    },
  });
  const painter = createPainter();
  const terminal = createTerminal();
  let scrolled = 0;
  for (let step = 0; step < 400; step++) {
    const by = random(3) ? 0 : Math.max(-top, Math.min(40 - top, random(5) - 2));
    top += by;
    if (!random(4)) lines = lines.with(random(60), `${random(1000)} teig`);
    if (!random(6)) tint++;
    tui.advance(16);
    const { cells, styles } = tui.frame;
    const shift: Shift | undefined = by ? { top: 1, bottom: ROWS - 1, by } : undefined;
    const bytes = painter.paint(cells, styles, null, step * 16, shift, true);
    if (/\x1b\[\d+[ST]/.test(bytes)) scrolled++;
    terminal.feed(bytes);
    const whole = createTerminal();
    whole.feed(createPainter().paint(cells, styles, null, 0));
    assert.deepEqual(terminal.screen().map((row) => row.map(look)), whole.screen().map((row) => row.map(look)), `step ${step}`);
  }
  assert.ok(scrolled > 5, "lets the terminal scroll");
});

test("sends little for a scroll, and nothing for a frame that changed nothing", () => {
  let top = 0;
  const tui = createTestApp({ fps: 60, columns: 80, rows: 30, view: (frame) => Array.from({ length: 30 }, (_, y) => write(frame.cells, 0, y, `line ${top + y} ${String((top + y + 3) ** 9).repeat(4)}`, 0)) });
  const painter = createPainter();
  const paint = (by = 0) => {
    top += by;
    tui.advance(16);
    return painter.paint(tui.frame.cells, tui.frame.styles, null, 0, by ? { top: 0, bottom: 30, by } : undefined);
  };
  const all = paint().length;
  assert.equal(paint(), "");
  assert.match(paint(3), /line 32/);
  assert.ok(paint(2).length < all / 8);
  assert.ok(paint(-1).length < all / 8);
});

test("brings back what the terminal lost, by itself and when asked", async () => {
  const sent: string[] = [];
  const stream = { isTTY: true, columns: 20, rows: 3, on() {}, off() {} };
  const input = { isTTY: true, on() {}, off() {}, resume() {}, pause() {} };
  const screen = createScreen(stream, (bytes) => sent.push(Buffer.from(bytes as Uint8Array).toString()));
  const app = runApp({ input, output: screen.output, view: (frame) => write(frame.cells, 0, 0, "strudel", 0) });
  app.settle();
  screen.attach({ frame: app.frame, shift: () => undefined, busy: () => false });
  const next = () => {
    sent.length = 0;
    app.redraw();
    app.settle();
    return sent.join("");
  };
  assert.match(next(), /strudel/);
  assert.equal(next(), "", "an unchanged screen is not sent");
  screen.repaint();
  assert.match(next(), /strudel/);
  assert.equal(sent.join("").includes("\x1b[2J"), false);
  app.stop();
  await app.done();

  const painter = createPainter();
  const paint = (now: number, busy: boolean) => painter.paint(app.frame.cells, app.frame.styles, null, now, undefined, busy);
  paint(0, true);
  assert.doesNotMatch(paint(1000, true), /strudel/);
  assert.match([2000, 4000, 6000].map((now) => paint(now, true)).join(""), /strudel/, "row by row while things move");
  assert.equal(paint(7500, false), "");
  assert.match(paint(11_000, false), /strudel/, "at once while they do not");
});

test("empties the glyph store of xterm.js before it is full, and only there", () => {
  const colors = (tick: number) => Array.from({ length: 400 }, (_, cell) => `#${((tick * 400 + cell) * 97).toString(16).padStart(6, "0").slice(-6)}` as const);
  let tick = 0;
  const tui = createTestApp({ fps: 60, columns: 40, rows: 10, view: (frame) => {
    tick++;
    colors(tick).forEach((fg, cell) => write(frame.cells, cell % 40, Math.floor(cell / 40), "x", frame.styles.style({ fg })));
  } });
  const emptied = (keeps: boolean) => {
    const painter = createPainter(true, keeps);
    const at: number[] = [];
    for (let step = 0; step < 60; step++) {
      tui.advance(20);
      if (painter.paint(tui.frame.cells, tui.frame.styles, null, step * 20).includes("\x1b]4;254;")) at.push(step);
    }
    return { at, end: painter.end() };
  };
  const { at, end } = emptied(true);
  assert.equal(at[0], 0, "whatever ran before may have filled it");
  assert.ok(at.length > 3 && at.slice(1).every((step, index) => step - at[index] >= 11 && step - at[index] <= 14), at.join());
  assert.match(end, /\]104;254/);
  assert.deepEqual(emptied(false), { at: [], end: "" });
  assert.equal(keepsColors({ TERM: "xterm-256color", TERM_PROGRAM: "vscode" }), true);
  assert.equal(keepsColors({ TERM: "xterm-256color" }), true);
  assert.equal(keepsColors({ TERM: "xterm-ghostty" }), false);
  assert.equal(keepsColors({ TERM: "xterm-256color", TERM_PROGRAM: "iTerm.app" }), false);
});
