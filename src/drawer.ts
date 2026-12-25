// What the drawers are made of: the parts they share, and how they reach the app.
import type { Key } from "tui";
import type { Editor } from "./editor.ts";
import type { Engine, SliderSpec } from "./engine.ts";
import type { ExportJob, ExportOptions } from "./render.ts";
import { createScroll, createWheel } from "./scroll.ts";
import type { Station } from "./radio.ts";
import { type Settings, settings } from "./settings.ts";
import type { Stage } from "./stage.ts";
import { type Rgb, type Theme, mix } from "./theme.ts";
import type { Glow } from "./editor-view.ts";

export interface Area {
  x: number;
  y: number;
  columns: number;
  rows: number;
}

export interface Host {
  engine: Engine;
  code: () => string;
  /** Replaces the code, and plays it when something is already playing. */
  open: (pattern: { name: string; code: string; path?: string; example?: boolean }) => void;
  currentName: () => string;
  renamed: (from: string, to: string) => void;
  insert: (text: string) => void;
  settingsChanged: (key: keyof Settings) => void;
  /** Shows a theme without keeping it; none goes back to the one that is set. */
  tryTheme: (name?: string) => void;
  /** The station of the radio, when it is on. */
  station: () => Station | undefined;
  /** Goes over to a station right away, and turns the radio on if it is off. */
  tuneIn: (station: Station) => void;
  startExport: (options: ExportOptions) => ExportJob;
  copy: (text: string) => void;
  notify: (message: string) => void;
  close: () => void;
  editor: Editor;
  /** Sets a slider in the code, and in what is playing. */
  slide: (slider: SliderSpec, fraction: number) => void;
  /** Changes the code in one place, and plays it when something is already playing. */
  change: (from: number, to: number, text: string) => void;
  /** Puts the cursor somewhere, with the page around it. */
  jump: (at: number) => void;
  /** Shows a place without going there; none goes back. */
  look: (at?: number) => void;
  /** What sounds right now, by where it is written. */
  lit: () => Glow[];
}

export interface Panel {
  title: string;
  paint: (stage: Stage, theme: Theme, area: Area, host: Host) => { x: number; y: number } | undefined;
  key: (key: Key, host: Host) => boolean;
  /** A click on a row of the panel's own area, counted from its top. */
  click?: (row: number, column: number, host: Host) => void;
  /** The pointer moved while it is held down after a click. */
  drag?: (row: number, column: number, host: Host) => void;
  opened?: (host: Host) => void;
  closed?: (host: Host) => void;
  /** The keys that work here, for the foot of the drawer. */
  help: string;
}

export const isText = (key: Key) => key.name === "char" && !key.ctrl && !key.alt;

/** A list with a highlight. Keys keep the highlight in view; the wheel moves only the view. */
export function createChoice() {
  const scroll = createScroll();
  let index = 0;
  let top = 0;
  let count = 0;
  let visible = 1;
  let loose = false;
  let fresh = true;
  return {
    fit(items: number, rows: number) {
      count = items;
      visible = Math.max(1, rows);
      index = Math.max(0, Math.min(index, count - 1));
      scroll.fit(count - visible);
      if (!loose) {
        const goal = Math.max(index - visible + 1, Math.min(scroll.goal, index));
        if (goal !== scroll.goal) scroll.to(goal, !fresh && settings.smoothScrolling && Math.abs(goal - top) > 1);
      }
      fresh = false;
      top = scroll.step(visible);
    },
    key(key: Key): boolean {
      if (key.name === "mouse") {
        const turned = wheelRows(key);
        if (!turned) return false;
        scroll.by(turned, settings.smoothScrolling);
        loose = true;
        return true;
      }
      if (key.ctrl || key.alt) return false;
      if (key.name === "up") index = index === 0 ? count - 1 : index - 1;
      else if (key.name === "down") index = index >= count - 1 ? 0 : index + 1;
      else if (key.name === "pageup") index -= visible;
      else if (key.name === "pagedown") index += visible;
      else if (key.name === "home") index = 0;
      else if (key.name === "end") index = count - 1;
      else return false;
      index = Math.max(0, Math.min(count - 1, index));
      loose = false;
      return true;
    },
    /** Moves the highlight to where a list that just opened or changed should start. */
    set(next: number) {
      index = next;
      loose = false;
      fresh = true;
    },
    get index() {
      return index;
    },
    get top() {
      return top;
    },
  };
}

const wheel = createWheel();
/** How many rows a turn of the wheel moves a drawer: down is positive, and 0 is no turn at all. */
export function wheelRows(key: Key): number {
  const action = key.mouse?.action;
  if (action !== "scroll-up" && action !== "scroll-down") return 0;
  return wheel(performance.now(), settings.scrollSpeed) * (action === "scroll-up" ? -1 : 1);
}

export function createField() {
  let value = "";
  return {
    key(key: Key): boolean {
      if (isText(key)) value += key.text;
      else if (key.name === "paste") value += key.text.replace(/\s+/g, " ");
      else if (key.name === "backspace") value = key.alt || key.ctrl ? "" : value.slice(0, -1);
      else return false;
      return true;
    },
    paint(stage: Stage, theme: Theme, x: number, y: number, right: number, placeholder: string): { x: number; y: number } {
      const end = stage.text(x, y, value, theme.fg, { right });
      if (!value) stage.text(x, y, placeholder, theme.muted, { right });
      return { x: Math.min(end, right - 1), y };
    },
    set value(next: string) {
      value = next;
    },
    get value() {
      return value;
    },
  };
}

export function wrap(text: string, columns: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      if (line && line.length + word.length + 1 > columns) {
        lines.push(line);
        line = "";
      }
      line = line ? `${line} ${word}` : word;
      while (line.length > columns) {
        lines.push(line.slice(0, columns));
        line = line.slice(columns);
      }
    }
    lines.push(line);
  }
  return lines;
}

/** One selectable row: a bar at the left marks the current one. */
export function row(stage: Stage, theme: Theme, area: Area, y: number, label: string, current: boolean, note = "", color: Rgb = theme.fg): void {
  const right = area.x + area.columns;
  if (current) stage.shade(area.x, y, area.columns, 1, mix(theme.bg, theme.fg, 0.13));
  if (current) stage.text(area.x, y, "▌", theme.accent, { bg: mix(theme.bg, theme.fg, 0.13) });
  const bg = current ? mix(theme.bg, theme.fg, 0.13) : undefined;
  stage.text(area.x + 2, y, label, color, { bg, right: right - (note ? note.length + 2 : 0) });
  if (note) stage.text(right - note.length - 1, y, note, theme.muted, { bg });
}
