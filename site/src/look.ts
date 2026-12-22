// Dresses the page in one of turdel's themes.
import { type Rgb, type Theme, css, legible, loadTheme, mix, parseColor } from "../../src/theme.ts";

/** Which of a theme's own names for a kind of word to try, in order. */
const SYNTAX: Record<string, string[]> = {
  comment: ["comment", "lineComment"],
  string: ["string", "special(string)"],
  number: ["number", "atom", "bool"],
  label: ["labelName", "keyword"],
  keyword: ["keyword", "operator"],
  property: ["propertyName", "function(propertyName)"],
  variable: ["variableName", "function(variableName)"],
  punctuation: ["punctuation", "bracket"],
};

const sheet = document.head.appendChild(document.createElement("style"));

export function wear(name: string): Theme {
  const theme = loadTheme(name);
  const { bg } = theme;
  // Text also stands on the pads and buttons, which are nearer to it than the page is.
  const surface = mix(bg, theme.fg, 0.06);
  // A few of Strudel's themes are too faint for a page of prose.
  const fg = legible(theme.fg, surface, 6);
  const root = document.documentElement;
  const set = (key: string, color: Rgb) => root.style.setProperty(`--${key}`, css(color));
  set("bg", bg);
  set("fg", fg);
  set("text", legible(mix(bg, fg, 0.72), surface, 5));
  set("dim", legible(mix(bg, fg, 0.5), surface, 4.7));
  set("surface", surface);
  set("raised", mix(bg, fg, 0.12));
  set("border", mix(bg, fg, 0.14));
  set("accent", legible(theme.accent, surface, 4.5));
  set("on-accent", bg);
  set("selection", theme.selection);
  for (const [kind, tags] of Object.entries(SYNTAX)) {
    const color = tags.map((tag) => theme.styles.find((style) => style.color && style.tags.includes(tag))?.color).find(Boolean);
    root.style.setProperty(`--${kind}`, color ? css(legible(parseColor(color).rgb, bg)) : css(fg));
  }
  root.style.colorScheme = theme.light ? "light" : "dark";
  document.querySelector('meta[name="theme-color"]')!.setAttribute("content", css(bg));
  // A word that sounds stands on the color of its filling.
  sheet.textContent = theme.fillings
    .map((color, index) => `::highlight(filling-${index}) { background-color: ${css(color)}; color: ${css(legible(bg, color))}; }`)
    .join("\n");
  return theme;
}
