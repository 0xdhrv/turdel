// Saved patterns are plain files, one each, so they can be edited, synced and
// versioned with whatever the player already uses.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { patternsDir, trashDir } from "./paths.ts";

export interface SavedPattern {
  name: string;
  path: string;
  code: string;
  modified: number;
  example: boolean;
}

const EXTENSION = ".str";
const examplesDir = fileURLToPath(new URL("../examples/", import.meta.url));

function readAll(directory: string, example: boolean): SavedPattern[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((file) => extname(file) === EXTENSION)
    .map((file) => {
      const path = join(directory, file);
      return { name: basename(file, EXTENSION), path, code: readFileSync(path, "utf8"), modified: statSync(path).mtimeMs, example };
    });
}

export const listPatterns = (): SavedPattern[] => readAll(patternsDir, false).sort((a, b) => b.modified - a.modified);
export const listExamples = (): SavedPattern[] => readAll(examplesDir, true).sort((a, b) => a.name.localeCompare(b.name));

/** Reads `// @title`, `@by` and the like from a pattern's comments, as strudel.cc does. */
export function metadata(code: string): Record<string, string> {
  const found: Record<string, string> = {};
  const comments = code.match(/\/\*[\s\S]*?\*\/|\/\/.*/g)?.join("\n") ?? "";
  for (const [, key, value] of comments.matchAll(/@(\w+)[ \t]+(.+?)(?=\s@\w|\s*\*\/|$)/gm)) found[key] ??= value.trim();
  const quoted = comments.match(/^\/[/*]\s*"([^"]+)"(?:\s+@by\s+(.+))?/m);
  if (quoted) found.title ??= quoted[1];
  return found;
}

export const safe = (name: string) => name.replace(/[/\\:*?"<>|\0-\x1f]/g, "-").replace(/^\.+/, "").trim().slice(0, 80) || "untitled";

export function freeName(name: string): string {
  const base = safe(name);
  let candidate = base;
  for (let copy = 2; existsSync(join(patternsDir, candidate + EXTENSION)); copy++) candidate = `${base} ${copy}`;
  return candidate;
}

export function savePattern(name: string, code: string): string {
  mkdirSync(patternsDir, { recursive: true });
  const path = join(patternsDir, safe(name) + EXTENSION);
  writeFileSync(path, code);
  return path;
}

export function renamePattern(pattern: SavedPattern, name: string): string {
  const next = freeName(name);
  renameSync(pattern.path, join(patternsDir, next + EXTENSION));
  return next;
}

/** Moves a pattern to the trash folder; nothing is ever erased. */
export function trashPattern(pattern: SavedPattern): void {
  mkdirSync(trashDir, { recursive: true });
  renameSync(pattern.path, join(trashDir, `${pattern.name}.${Date.now()}${EXTENSION}`));
}

// --- strudel.cc links ------------------------------------------------------

/** A link that opens this code on strudel.cc. The code lives in the link; nothing is uploaded. */
export function toLink(code: string): string {
  return `https://strudel.cc/#${encodeURIComponent(Buffer.from(code, "utf8").toString("base64"))}`;
}

/** The code inside a strudel.cc link, or null when it is only a reference to one stored online. */
export function fromLink(link: string): string | null {
  const hash = link.match(/^https?:\/\/(?:www\.)?strudel\.(?:cc|tidalcycles\.org)\/[^#]*#(.+)$/)?.[1];
  if (!hash) return null;
  const code = Buffer.from(decodeURIComponent(hash), "base64").toString("utf8");
  return code.includes("\uFFFD") ? null : code;
}
