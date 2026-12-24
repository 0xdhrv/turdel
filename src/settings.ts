import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { home, settingsFile } from "./paths.ts";

export type Keybindings = "default" | "vim" | "emacs";
export const backdrops = ["roll", "layers", "sprinkles", "oven", "biscuits", "belt", "dough", "sugar", "pretzel", "pie", "waffle", "coffee", "candles", "whisk", "honeycomb", "donuts", "macarons", "gingerbread", "bundt", "scope", "none"] as const;
export type Backdrop = (typeof backdrops)[number];
export const pixelStyles = ["quadrant", "half", "dots", "shades"] as const;
export type Pixels = (typeof pixelStyles)[number];

export interface Settings {
  theme: string;
  backdrop: Backdrop;
  pixels: Pixels;
  fps: number;
  /** The backdrop is by far the most there is to send, so it has a pace of its own. */
  pictureFps: number;
  splash: boolean;
  smoothScrolling: boolean;
  scrollSpeed: number;
  keybindings: Keybindings;
  lineNumbers: boolean;
  lineWrapping: boolean;
  activeLine: boolean;
  bracketMatching: boolean;
  bracketClosing: boolean;
  tabIndentation: boolean;
  multiCursor: boolean;
  autocompletion: boolean;
  tooltips: boolean;
  patternHighlighting: boolean;
  flash: boolean;
  audioDevice: string;
  maxPolyphony: number;
  multiChannelOrbits: boolean;
  /** What the radio plays: see `stations`. */
  station: string;
  /** The pattern open when the app last closed. */
  lastPattern: string;
}

export const defaults: Settings = {
  theme: "poppySeed",
  backdrop: "roll",
  pixels: "quadrant",
  fps: 60,
  pictureFps: 30,
  splash: true,
  smoothScrolling: true,
  scrollSpeed: 1,
  keybindings: "default",
  lineNumbers: true,
  lineWrapping: true,
  activeLine: false,
  bracketMatching: true,
  bracketClosing: true,
  tabIndentation: true,
  multiCursor: true,
  autocompletion: true,
  tooltips: true,
  patternHighlighting: true,
  flash: true,
  audioDevice: "",
  maxPolyphony: 128,
  multiChannelOrbits: false,
  station: "all",
  lastPattern: "",
};

function load(): Settings {
  try {
    const saved = JSON.parse(readFileSync(settingsFile, "utf8"));
    const merged: Record<string, unknown> = { ...defaults };
    for (const [key, value] of Object.entries(defaults)) {
      if (typeof saved[key] === typeof value) merged[key] = saved[key];
    }
    return merged as unknown as Settings;
  } catch {
    return { ...defaults };
  }
}

export const settings = load();

export function changeSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  settings[key] = value;
  mkdirSync(home, { recursive: true });
  writeFileSync(settingsFile, `${JSON.stringify(settings, null, 2)}\n`);
}
