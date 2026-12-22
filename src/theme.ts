import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { log } from "./log.ts";
import { themesDir } from "./paths.ts";

/** A color as 0xRRGGBB. */
export type Rgb = number;

interface ThemeData {
  settings: Record<string, string>;
  styles: { tags: string[]; color?: string; fontStyle?: string; fontWeight?: string; textDecoration?: string }[];
  /** Taken from the syntax colors when not given. */
  fillings?: string[];
}

/** A theme as we and players write them: the syntax colors follow from the fillings. */
interface Recipe {
  background: string;
  foreground: string;
  caret: string;
  fillings: string[];
}

export interface Theme {
  id: string;
  light: boolean;
  bg: Rgb;
  fg: Rgb;
  muted: Rgb;
  caret: Rgb;
  selection: Rgb;
  line: Rgb;
  /** The one color that means "now": playhead, focus, active controls. */
  accent: Rgb;
  error: Rgb;
  /** Colors for the layers of a pattern, one per sound. */
  fillings: Rgb[];
  styles: ThemeData["styles"];
  css: { foreground: string; background: string; gutterForeground: string };
}

// --- colors ----------------------------------------------------------------

const probe: any = createCanvas(1, 1).getContext("2d");
const parsed = new Map<string, { rgb: Rgb; alpha: number }>();

/** Any CSS color, by way of the canvas, which already knows them all. */
export function parseColor(css: string): { rgb: Rgb; alpha: number } {
  let color = parsed.get(css);
  if (!color) {
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = "#000";
    probe.fillStyle = css;
    const text = String(probe.fillStyle);
    const channels = text.startsWith("#")
      ? [1, 3, 5].map((at) => Number.parseInt(text.slice(at, at + 2), 16))
      : (text.match(/[\d.]+/g) ?? ["0", "0", "0"]).map(Number);
    color = { rgb: (channels[0] << 16) | (channels[1] << 8) | channels[2], alpha: channels[3] ?? 1 };
    if (parsed.size > 2000) parsed.clear();
    parsed.set(css, color);
  }
  return color;
}

export const css = (color: Rgb, alpha = 1): string =>
  `rgba(${color >> 16}, ${(color >> 8) & 255}, ${color & 255}, ${alpha})`;

export function mix(from: Rgb, to: Rgb, amount: number): Rgb {
  const channel = (shift: number) => {
    const a = (from >> shift) & 255;
    return Math.round(a + (((to >> shift) & 255) - a) * amount) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

export function luminance(color: Rgb): number {
  const linear = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(color >> 16) + 0.7152 * linear((color >> 8) & 255) + 0.0722 * linear(color & 255);
}

export function contrast(a: Rgb, b: Rgb): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** `color`, moved toward the foreground until it reads on `bg`. */
export function legible(color: Rgb, bg: Rgb, target = 4.5): Rgb {
  const toward = luminance(bg) < 0.18 ? 0xffffff : 0x000000;
  let result = color;
  for (let step = 1; step <= 10 && contrast(result, bg) < target; step++) result = mix(color, toward, step / 10);
  return result;
}

// --- themes ----------------------------------------------------------------

/** A bakery at night: aubergine dark, butter and flour for text, fruit for sound. */
const poppySeed: ThemeData = {
  settings: {
    background: "#1b1322",
    foreground: "#f4e8d8",
    muted: "#94829b",
    caret: "#ffc94d",
    selection: "#4b3358",
    lineHighlight: "#251a2e",
    gutterForeground: "#6d5a76",
  },
  styles: [
    { tags: ["comment"], color: "#94829b", fontStyle: "italic" },
    { tags: ["string", "special(string)"], color: "#ffd98a" },
    { tags: ["number", "bool", "atom"], color: "#ff9d6b" },
    { tags: ["labelName"], color: "#ff5f7e" },
    { tags: ["keyword", "operator"], color: "#ff7f96" },
    { tags: ["propertyName", "function(propertyName)"], color: "#b7d98b" },
    { tags: ["variableName", "function(variableName)", "definition(variableName)"], color: "#9fc3ff" },
    { tags: ["punctuation", "bracket"], color: "#a08ea8" },
    { tags: ["invalid"], color: "#ff4d6a" },
  ],
  fillings: ["#ffc94d", "#ff5f7e", "#8fcf6b", "#7d8cff", "#ff9348", "#5fd0c5", "#d07bea"],
};

const hex = (color: Rgb): string => `#${color.toString(16).padStart(6, "0")}`;

function bake({ background, foreground, caret, fillings }: Recipe): ThemeData {
  const [bg, fg] = [background, foreground].map((color) => parseColor(color).rgb);
  const readable = (index: number) => hex(legible(parseColor(fillings[index % fillings.length]).rgb, bg));
  const muted = hex(legible(mix(bg, fg, 0.5), bg));
  return {
    settings: {
      background,
      foreground,
      muted,
      caret,
      selection: hex(mix(bg, fg, 0.24)),
      lineHighlight: hex(mix(bg, fg, 0.07)),
      gutterForeground: hex(mix(bg, fg, 0.42)),
    },
    styles: [
      { tags: ["comment"], color: muted, fontStyle: "italic" },
      { tags: ["string", "special(string)"], color: readable(0) },
      { tags: ["labelName", "keyword", "operator"], color: readable(1) },
      { tags: ["propertyName", "function(propertyName)"], color: readable(2) },
      { tags: ["variableName", "function(variableName)", "definition(variableName)"], color: readable(3) },
      { tags: ["number", "bool", "atom"], color: readable(4) },
      { tags: ["punctuation", "bracket"], color: hex(mix(bg, fg, 0.62)) },
      { tags: ["invalid"], color: hex(legible(0xff4d6a, bg)) },
    ],
    fillings,
  };
}

const read = (name: string) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), "utf8"));
const data: Record<string, ThemeData> = {
  poppySeed,
  ...Object.fromEntries(Object.entries<Recipe>(read("bakery")).map(([name, recipe]) => [name, bake(recipe)])),
  ...read("themes"),
};

const themeFile = (name: string): string => join(themesDir, `${name}.json`);

/** Reads a theme of the player's own, and says what is wrong with it if it cannot. */
function readOwn(name: string): boolean {
  try {
    const { background, foreground, caret = foreground, fillings } = JSON.parse(readFileSync(themeFile(name), "utf8"));
    const isColor = (value: unknown) => typeof value === "string" && /^#[\da-f]{6}$/i.test(value);
    if (![background, foreground, caret].every(isColor)) throw new Error("background, foreground and caret have to be colors like #1b1322");
    if (!Array.isArray(fillings) || fillings.length < 2 || !fillings.every(isColor)) throw new Error("fillings has to be a list of two or more colors");
    data[name] = bake({ background, foreground, caret, fillings });
    loaded.delete(name);
    return true;
  } catch (error) {
    log(`[theme] ${name}: ${(error as Error).message}`, "error");
    return false;
  }
}

const loaded = new Map<string, Theme>();
const own = new Set<string>();
if (existsSync(themesDir)) {
  for (const file of readdirSync(themesDir)) {
    const name = file.replace(/\.json$/, "");
    // A built-in theme keeps its name: a file with the same one would hide it.
    if (name !== file && !data[name] && readOwn(name)) own.add(name);
  }
}

export const themeNames = (): string[] => [...own, ...Object.keys(data).filter((name) => !own.has(name))];
export const themeLabel = (name: string): string => (own.has(name) ? name : name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase());

/** The file behind a theme of the player's own. */
export const ownThemeFile = (name: string): string | undefined => (own.has(name) ? themeFile(name) : undefined);
export const rereadTheme = readOwn;

/** Writes a theme down as a file to change. */
export function copyTheme(from: Theme): string {
  let name = "my theme";
  for (let count = 2; data[name] || existsSync(themeFile(name)); count++) name = `my theme ${count}`;
  const recipe: Recipe = { background: hex(from.bg), foreground: hex(from.fg), caret: hex(from.accent), fillings: from.fillings.map(hex) };
  mkdirSync(themesDir, { recursive: true });
  writeFileSync(themeFile(name), `${JSON.stringify(recipe, null, 2)}\n`);
  readOwn(name);
  own.add(name);
  return name;
}

export function loadTheme(id: string): Theme {
  const name = data[id] ? id : "poppySeed";
  let theme = loaded.get(name);
  if (!theme) loaded.set(name, (theme = mixTheme(name)));
  return theme;
}

function mixTheme(name: string): Theme {
  const { settings, styles, fillings } = data[name];
  const bg = parseColor(settings.background).rgb;
  /** A theme color as it would look over the theme's own background. */
  const over = (value: string | undefined, fallback: Rgb): Rgb => {
    if (!value || value === "transparent") return fallback;
    const { rgb, alpha } = parseColor(value);
    return mix(bg, rgb, alpha);
  };
  const fg = over(settings.foreground, 0xffffff);
  const syntax = [...new Set(styles.flatMap((style) => (style.color ? [parseColor(style.color).rgb] : [])))].filter(
    (color) => contrast(color, bg) > 2.6 && color !== fg,
  );
  const caret = over(settings.caret, fg);
  return {
    id: name,
    light: luminance(bg) > 0.4,
    bg,
    fg,
    muted: legible(over(settings.gutterForeground ?? settings.muted, mix(bg, fg, 0.5)), bg, 3.6),
    caret,
    selection: over(settings.selection, mix(bg, fg, 0.25)),
    line: over(settings.lineHighlight, mix(bg, fg, 0.06)),
    accent: contrast(caret, bg) > 3 ? caret : fg,
    error: legible(0xff4d6a, bg),
    fillings: fillings ? fillings.map((color) => parseColor(color).rgb) : syntax.length > 1 ? syntax : [fg, mix(fg, caret, 0.5)],
    styles,
    css: { foreground: css(fg), background: css(bg), gutterForeground: css(mix(bg, fg, 0.35)) },
  };
}
