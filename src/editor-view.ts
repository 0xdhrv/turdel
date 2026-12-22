// Sets the code on the stage: line numbers, wrapping, the inline widgets that
// Strudel code can carry, and events lighting up as they play.
import { type Frame, type Key, widthOf } from "tui";
import type { Editor } from "./editor.ts";
import { type Engine, type Hap, type SliderSpec, type WidgetSpec, isSounding, spanOf } from "./engine.ts";
import type { Roll } from "./roll.ts";
import type { Shift } from "./screen.ts";
import { createScroll, createWheel, motion } from "./scroll.ts";
import { settings } from "./settings.ts";
import { type CanvasElement, ListElement } from "./shim.ts";
import type { Stage } from "./stage.ts";
import { type Rgb, type Theme, contrast, legible, luminance, mix, parseColor } from "./theme.ts";

interface Cell {
  /** The position in the code this cell stands for. */
  at: number;
  text: string;
  width: number;
  /** Set on the cells of a slider's track, with how far along it they are. */
  slider?: SliderSpec;
  track?: number;
}

interface TextRow {
  line: number;
  first: boolean;
  from: number;
  to: number;
  indent: number;
  cells: Cell[];
}
interface WidgetRow {
  widget: WidgetSpec;
  row: number;
  rows: number;
}
type Row = TextRow | WidgetRow;

/** A stretch of code that sounds right now. */
export interface Glow {
  from: number;
  to: number;
  color: Rgb;
  strength: number;
  underline: boolean;
}

interface Box {
  x: number;
  y: number;
  columns: number;
  rows: number;
}

const TRACK = 10;
const isWidget = (row: Row): row is WidgetRow => "widget" in row;

export type EditorView = ReturnType<typeof createEditorView>;

export function createEditorView(editor: Editor, onSlide: (slider: SliderSpec, value: number) => void) {
  let rows: Row[] = [];
  let built = "";
  let laid: unknown;
  let widest = 0;
  const scroll = createScroll();
  const wheel = createWheel();
  /** The first drawn row on the screen, and the one the terminal was last told about. */
  let top = 0;
  let sent = 0;
  /** How fast a selection drags the page along, in rows per frame, once it leaves the page. */
  let pull = 0;
  let pointer = { x: 0, y: 0 };
  /** Where on the scrollbar's thumb it is held. */
  let grip: number | undefined;
  let lit: Glow[] = [];
  let across = 0;
  let box: Box = { x: 0, y: 0, columns: 0, rows: 0 };
  let gutter = 0;
  let sliding: string | undefined;
  let selecting = false;
  let goals = { head: -1, column: 0 };
  let clicked = { time: 0, at: -1, count: 0 };

  const widgetRows = (widget: WidgetSpec): number => {
    const element: any = document.getElementById(widget.id);
    if (!element) return 0;
    return element instanceof ListElement ? 5 : Math.ceil((element as CanvasElement).height / 4);
  };

  function layout(columns: number): void {
    const heights = editor.widgets.map((widget) => widgetRows(widget)).join();
    const key = `${editor.revision} ${columns} ${settings.lineWrapping} ${heights}`;
    if (key === built) return;
    built = key;
    const { doc } = editor.state;
    // Visuals that appear, or lines that wrap anew, must not move what is being read.
    const first = doc === laid ? rows[top] : undefined;
    const anchor = first && (isWidget(first) ? first.widget.to : first.from);
    laid = doc;
    rows = [];
    const { sliders } = editor;
    for (let number = 1; number <= doc.lines; number++) {
      const line = doc.line(number);
      const cells: Cell[] = [];
      const here = sliders.filter((slider) => slider.from >= line.from && slider.from <= line.to);
      let at = line.from;
      const parts = /^[\x20-\x7e]*$/.test(line.text) ? line.text : [...new Intl.Segmenter().segment(line.text)].map((part) => part.segment);
      for (const text of parts) {
        const slider = here.find((each) => each.from === at);
        if (slider) for (let track = 0; track <= TRACK; track++) cells.push({ at, text: " ", width: 1, slider, track });
        cells.push({ at, text: text === "\t" ? "  " : text, width: text === "\t" ? 2 : Math.max(1, widthOf(text)) });
        at += text.length;
      }
      const hang = Math.min(12, line.text.match(/^\s*/)![0].length + 2);
      let start = 0;
      let first = true;
      do {
        const indent = first ? 0 : hang;
        let width = indent;
        let end = start;
        let soft = -1;
        while (end < cells.length && (!settings.lineWrapping || width + cells[end].width <= columns)) {
          width += cells[end].width;
          end++;
          // Break before a method call or after a space or comma, like a person would.
          if (cells[end]?.text === "." && !/\d/.test(cells[end + 1]?.text ?? "")) soft = end;
          else if (/[\s,]/.test(cells[end - 1].text) && cells[end - 1].track === undefined) soft = end;
        }
        if (end < cells.length && soft > start + columns / 3) end = soft;
        if (end === start && end < cells.length) end++;
        rows.push({
          line: number,
          first,
          from: cells[start]?.at ?? line.from,
          to: end < cells.length ? cells[end].at : line.to,
          indent,
          cells: cells.slice(start, end),
        });
        start = end;
        first = false;
      } while (start < cells.length);
      for (const widget of editor.widgets) {
        if (widget.to < line.from || widget.to > line.to) continue;
        const count = widgetRows(widget);
        for (let row = 0; row < count; row++) rows.push({ widget, row, rows: count });
      }
    }
    widest = rows.reduce((most, row) => (isWidget(row) ? most : Math.max(most, row.indent + row.cells.reduce((sum, cell) => sum + cell.width, 0))), 0);
    if (anchor !== undefined) scroll.carry(locate(anchor).row - top);
  }

  /** How far the code can be scrolled: until only its last lines are left. */
  const furthest = () => rows.length - Math.min(box.rows, 4);

  /** The drawn row and column of a position in the code. */
  function locate(at: number): { row: number; column: number } {
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      if (isWidget(row) || at < row.from || at > row.to) continue;
      const next = rows[index + 1];
      // At a wrap, the position belongs to the start of the next row.
      if (at === row.to && next && !isWidget(next) && next.from === at && next.line === row.line) continue;
      let column = row.indent;
      for (const cell of row.cells) {
        if (cell.at >= at && cell.track === undefined) break;
        column += cell.width;
      }
      return { row: index, column };
    }
    return { row: 0, column: 0 };
  }

  function positionAt(index: number, column: number): number {
    let row = rows[Math.max(0, Math.min(rows.length - 1, index))];
    while (row && isWidget(row)) row = rows[--index];
    if (!row) return 0;
    let x = row.indent;
    for (const cell of row.cells) {
      if (column < x + cell.width) return cell.at;
      x += cell.width;
    }
    return row.to;
  }

  function vertical(count: number, extend: boolean): void {
    const { main } = editor.state.selection;
    const from = locate(main.head);
    // Remembers the column, so passing a short line does not lose it.
    const goal = goals.head === main.head ? goals.column : from.column;
    let row = from.row;
    for (let left = Math.abs(count); left > 0; left--) {
      let next = row + Math.sign(count);
      while (rows[next] && isWidget(rows[next])) next += Math.sign(count);
      if (!rows[next]) break;
      row = next;
    }
    const head = row === from.row ? (count < 0 ? 0 : editor.state.doc.length) : positionAt(row, goal);
    editor.move((current, range) => (range.eq(main) ? head : current), extend);
    goals = { head, column: goal };
  }

  function paint(
    frame: Frame,
    stage: Stage,
    theme: Theme,
    area: Box,
    engine: Pick<Engine, "haps" | "time" | "state" | "hide">,
    roll: Roll,
    look: { focused: boolean; flash: number; block: boolean; error?: number },
  ): void {
    let { state } = editor;
    gutter = settings.lineNumbers ? String(state.doc.lines).length + 2 : 0;
    box = { x: area.x + gutter, y: area.y, columns: Math.max(8, area.columns - gutter), rows: area.rows };
    layout(box.columns);

    scroll.fit(furthest());
    if (selecting && pull) {
      scroll.by(pull);
      motion.moving = true;
      extend();
    }
    const { head } = editor.state.selection.main;
    const cursor = locate(head);
    state = editor.state;
    const reveal = editor.revealed();
    if (reveal) {
      const margin = Math.min(2, Math.floor(box.rows / 4));
      const goal = Math.max(cursor.row - box.rows + 1 + margin, Math.min(scroll.goal, cursor.row - margin));
      // One row is as smooth as it gets, and typing should never wait for the page.
      if (goal !== scroll.goal) scroll.to(goal, settings.smoothScrolling && reveal === "glide" && Math.abs(goal - top) > 1);
      if (!settings.lineWrapping) across = Math.max(cursor.column - box.columns + 4, Math.min(across, cursor.column));
    }
    across = settings.lineWrapping ? 0 : Math.min(across, Math.max(0, widest - box.columns + 4));
    top = scroll.step(box.rows);

    // Which events are sounding, by where they were written.
    const sounding = new Map<string, Hap>();
    if (settings.patternHighlighting && engine.state.playing) {
      for (const hap of engine.haps) {
        if (!isSounding(hap, engine.time) || !hap.context?.locations) continue;
        for (const { start, end } of hap.context.locations) {
          const id = `${start}:${end}`;
          const other = sounding.get(id);
          if (!other || spanOf(other).begin < spanOf(hap).begin) sounding.set(id, hap);
        }
      }
    }
    const glow = new Map<number, Glow>();
    lit = [];
    for (const { id, from, to } of sounding.size ? editor.locations : []) {
      const hap = sounding.get(id);
      if (!hap) continue;
      const { begin, end } = spanOf(hap);
      const age = (engine.time - begin) / Math.max(0.001, end - begin);
      const mark = String(hap.value?.markcss ?? "");
      const own = mark.match(/(?:background(?:-color)?|color)\s*:\s*([^;]+)/)?.[1];
      const color = own ? parseColor(own.trim()).rgb : roll.colorOf(hap, theme);
      const style = { from, to, color, strength: 1 - 0.62 * Math.min(1, Math.max(0, age)), underline: /underline/.test(mark) };
      lit.push(style);
      for (let at = from; at < to; at++) glow.set(at, style);
    }

    const { colors, italics } = editor.colors(theme);
    const pair = settings.bracketMatching && look.focused ? editor.brackets() : [];
    const ranges = state.selection.ranges;
    const current = state.doc.lineAt(head).number;

    if (editor.widgets.length) {
      // One screen further counts as seen, so that nothing scrolls in as it was a while ago.
      const near = rows.slice(Math.max(0, top - box.rows), top + box.rows * 2);
      const seen = new Set(near.flatMap((row) => (isWidget(row) ? [row.widget.id] : [])));
      engine.hide(new Set(editor.widgets.filter(({ id }) => !seen.has(id)).map(({ id }) => id)));
    }
    for (let y = 0; y < box.rows; y++) {
      const row = rows[top + y];
      if (!row) break;
      if (isWidget(row)) {
        const screen = area.y + y;
        if (row.row === 0 || y === 0) paintWidget(stage, theme, row, screen - row.row);
        continue;
      }
      const screenY = area.y + y;
      const width = row.indent + row.cells.reduce((sum, cell) => sum + cell.width, 0);
      const highlight = settings.activeLine && row.line === current ? theme.line : undefined;
      stage.shade(area.x - 1, screenY, highlight === undefined ? Math.min(area.columns, gutter + width - across + 2) : area.columns + 1, 0.8, highlight);
      if (gutter && row.first) {
        const number = String(row.line).padStart(gutter - 2);
        stage.text(area.x, screenY, number, row.line === current ? theme.fg : mix(theme.muted, theme.bg, 0.25), { bg: highlight });
      }
      let x = box.x + row.indent - across;
      const limits = { left: box.x, right: box.x + box.columns };
      for (const cell of row.cells) {
        if (cell.slider) {
          paintTrack(stage, theme, cell, x, screenY);
          x += cell.width;
          continue;
        }
        const light = glow.get(cell.at);
        const chosen = ranges.some((range) => cell.at >= range.from && cell.at < range.to);
        let color = colors[cell.at] ?? theme.fg;
        let bg = highlight;
        if (light) {
          bg = mix(theme.bg, light.color, light.strength);
          color = contrast(theme.bg, bg) > contrast(theme.fg, bg) ? theme.bg : theme.fg;
        } else if (chosen) {
          bg = theme.selection;
          color = legible(color, bg, 3.5);
        }
        if (look.flash > 0) bg = mix(bg ?? theme.bg, theme.accent, look.flash * 0.3);
        const wrong = look.error !== undefined && cell.at === look.error;
        stage.text(x, screenY, cell.text, wrong ? theme.error : pair.includes(cell.at) ? theme.accent : color, {
          ...limits,
          bg,
          underline: wrong || light?.underline || pair.includes(cell.at),
          italic: italics[cell.at] === 1,
        });
        x += cell.width;
      }
      // An empty selected line still shows that it is selected.
      if (!row.cells.length && ranges.some((range) => !range.empty && row.from >= range.from && row.from < range.to)) {
        stage.text(box.x, screenY, " ", theme.fg, { bg: theme.selection });
      }
    }

    // The terminal draws the main cursor; the others are blocks of our own.
    for (const range of ranges) {
      const place = range === state.selection.main ? cursor : locate(range.head);
      const x = box.x + place.column - across;
      const y = area.y + place.row - top;
      if (y < area.y || y >= area.y + box.rows || x < box.x || x >= box.x + box.columns + 1) continue;
      if (range === state.selection.main) {
        if (look.focused) frame.cursor = { x, y, shape: look.block ? "block" : "bar" };
      } else {
        const text = state.sliceDoc(range.head, range.head + 1);
        stage.text(x, y, /\S/.test(text) ? text : " ", theme.bg, { bg: theme.caret });
      }
    }

    // Only when there is more than fits: where in the code this is.
    const bar = thumb();
    if (bar) {
      const color = grip === undefined ? mix(theme.bg, theme.muted, 0.7) : theme.accent;
      for (let y = bar.from; y < bar.from + bar.size; y++) stage.text(0, area.y + y, "▎", color);
    }
  }

  function thumb(): { from: number; size: number } | undefined {
    if (rows.length <= box.rows) return undefined;
    const size = Math.max(1, Math.round((box.rows / rows.length) * box.rows));
    return { size, from: Math.round((Math.min(1, top / Math.max(1, rows.length - box.rows))) * (box.rows - size)) };
  }

  /** Takes the selection to where the pointer is, or to the edge it went past. */
  function extend(): void {
    const y = Math.max(box.y, Math.min(box.y + box.rows - 1, pointer.y));
    editor.select(editor.state.selection.main.anchor, positionAt(scroll.row + y - box.y, pointer.x - box.x + across));
    // The page follows the pointer here, not the cursor.
    editor.revealed();
  }

  function paintTrack(stage: Stage, theme: Theme, cell: Cell, x: number, y: number): void {
    const { slider, track } = cell;
    if (track === TRACK || !slider) return;
    const value = Number(editor.state.sliceDoc(slider.from, slider.to));
    const knob = Math.round(((value - slider.min) / (slider.max - slider.min)) * (TRACK - 1));
    if (track === knob) stage.text(x, y, "●", theme.accent);
    else stage.text(x, y, "━", track! < knob ? mix(theme.bg, theme.accent, 0.7) : mix(theme.bg, theme.fg, 0.28));
  }

  function paintWidget(stage: Stage, theme: Theme, { widget, rows: height }: WidgetRow, y: number): void {
    const element: any = document.getElementById(widget.id);
    if (!element) return;
    const clip = { x: box.x, y: box.y, columns: box.columns, rows: box.rows };
    const visible = (row: number) => row >= box.y && row < box.y + box.rows;
    if (element instanceof ListElement) {
      const lines = element.children.slice(-height);
      for (let row = 0; row < height; row++) {
        if (!visible(y + row)) continue;
        stage.shade(box.x, y + row, Math.min(72, box.columns), 0.86);
        if (lines[row]) stage.text(box.x + 1, y + row, lines[row].textContent, row === lines.length - 1 ? theme.fg : theme.muted, { right: box.x + Math.min(72, box.columns) });
      }
      return;
    }
    const canvas = element as CanvasElement;
    for (let row = 0; row < height; row++) if (visible(y + row)) stage.shade(box.x, y + row, Math.min(canvas.width / 2, box.columns), 0.86);
    stage.blit(canvas, box.x, y, settings.pixels, false, clip);
    paintMarks(stage, theme, canvas, box.x, y, clip);
  }

  /** Mouse on the code: places the cursor, selects, drags sliders and the scrollbar, scrolls. */
  function mouse(key: Key): boolean {
    const { x, y, action, button } = key.mouse!;
    const index = top + y - box.y;
    pointer = { x, y };
    if (action === "release") {
      const was = selecting || sliding !== undefined || grip !== undefined;
      selecting = false;
      sliding = grip = undefined;
      if (pull) scroll.halt();
      pull = 0;
      return was;
    }
    if (action.startsWith("scroll-")) {
      const back = action === "scroll-up" || action === "scroll-left";
      const rows = wheel(performance.now(), settings.scrollSpeed) * (back ? -1 : 1);
      if (action === "scroll-left" || action === "scroll-right" || key.shift) across = Math.max(0, across + rows * 2);
      else scroll.by(rows, settings.smoothScrolling);
      return true;
    }
    if (action === "drag") {
      if (grip !== undefined) {
        const size = thumb()?.size ?? 1;
        scroll.to(((y - box.y - grip) / Math.max(1, box.rows - size)) * (rows.length - box.rows), false);
        return true;
      }
      if (sliding) {
        const slider = editor.sliders.find((each) => each.id === sliding);
        if (slider) slide(slider, x);
        return true;
      }
      if (!selecting) return false;
      // Past an edge, the page comes along: faster the further out.
      const over = y < box.y ? y - box.y : Math.max(0, y - box.y - box.rows + 1);
      pull = Math.sign(over) * Math.min(3, 0.3 + Math.abs(over) * 0.3);
      extend();
      return true;
    }
    if (action !== "press" || button !== "left" || y < box.y || y >= box.y + box.rows) return false;
    const bar = thumb();
    if (x === 0 && bar) {
      const on = y - box.y - bar.from;
      if (on >= 0 && on < bar.size) grip = on;
      else scroll.by(Math.sign(on) * (box.rows - 2), settings.smoothScrolling);
      return true;
    }
    if (x < box.x - gutter || x >= box.x + box.columns) return false;
    // What is under the pointer is what was meant, so nothing may move away from it.
    scroll.halt();
    const row = rows[index];
    if (row && !isWidget(row)) {
      let column = box.x + row.indent - across;
      for (const cell of row.cells) {
        if (x >= column && x < column + cell.width && cell.slider && cell.track! < TRACK) {
          sliding = cell.slider.id;
          slide(cell.slider, x);
          return true;
        }
        column += cell.width;
      }
    }
    const at = positionAt(index, x - box.x + across);
    const again = performance.now() - clicked.time < 400 && clicked.at === at;
    clicked = { time: performance.now(), at, count: again ? clicked.count + 1 : 1 };
    if (key.shift) editor.select(editor.state.selection.main.anchor, at);
    else if (clicked.count === 2) {
      const word = editor.wordAt(at);
      editor.select(word.from, word.to);
    } else if (clicked.count === 3) editor.run(editor.commands.selectLine);
    else if ((key.ctrl || key.alt) && settings.multiCursor) editor.addCursor(at);
    else editor.select(at);
    editor.revealed();
    selecting = clicked.count === 1;
    return true;
  }

  function slide(slider: SliderSpec, x: number): void {
    const { column } = locate(slider.from);
    const start = box.x + column - across - TRACK - 1;
    onSlide(slider, editor.setSlider(slider, (x - start) / (TRACK - 1)));
  }

  return {
    paint,
    mouse,
    vertical,
    locate,
    /** The position in the code under a screen cell, or -1 beside the text. */
    under(x: number, y: number): number {
      const row = rows[top + y - box.y];
      if (y < box.y || y >= box.y + box.rows || !row || isWidget(row)) return -1;
      const column = x - box.x + across;
      return column < row.indent || column >= row.indent + row.cells.reduce((sum, cell) => sum + cell.width, 0) ? -1 : positionAt(top + y - box.y, column);
    },
    /** Where the cursor is on the screen, for what pops up beside it. */
    anchor(at: number): { x: number; y: number } {
      const { row, column } = locate(at);
      return { x: box.x + column - across, y: box.y + row - top };
    },
    get page() {
      return Math.max(1, box.rows - 2);
    },
    /** What sounds right now, by where it is written. */
    get lit() {
      return lit;
    },
    /** Scrolls so that a position is in the upper part of the page. */
    show: (at: number) => scroll.to(locate(at).row - Math.floor(box.rows / 5), settings.smoothScrolling),
    get top() {
      return scroll.goal;
    },
    set top(row: number) {
      scroll.to(row, settings.smoothScrolling);
    },
    /** What moved on the screen since this was last asked. */
    shift(): Shift | undefined {
      const by = top - sent;
      sent = top;
      return by ? { top: box.y, bottom: box.y + box.rows, by } : undefined;
    },
  };
}

/** Draws the labels a canvas collected, in the terminal's own type. */
export function paintMarks(stage: Stage, theme: Theme, canvas: CanvasElement, x: number, y: number, clip: Box): void {
  for (const mark of canvas.marks) {
    const row = y + Math.floor(mark.y / 4);
    if (row < clip.y || row >= clip.y + clip.rows || mark.alpha <= 0) continue;
    const { rgb } = parseColor(mark.color);
    // Strudel writes black on filled notes; keep that only where it can be read.
    const color = luminance(rgb) < 0.05 && !theme.light ? theme.fg : rgb;
    stage.text(x + Math.round(mark.x / 2), row, mark.text, color, { left: clip.x, right: clip.x + clip.columns });
  }
}
