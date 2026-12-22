// Every version of a pattern that was played, so that no good one is lost by
// playing on. One file per pattern, one version per line.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { log } from "./log.ts";
import { versionsDir } from "./paths.ts";
import { safe } from "./patterns.ts";

export interface Version {
  time: number;
  code: string;
}

const MOST = 200;
const fileOf = (name: string) => join(versionsDir, `${safe(name)}.jsonl`);

/** The versions of a pattern, the newest first. */
export function versionsOf(name: string): Version[] {
  let text: string;
  try {
    text = readFileSync(fileOf(name), "utf8");
  } catch {
    return [];
  }
  return text
    .split("\n")
    .flatMap((line): Version[] => {
      try {
        const { time, code } = JSON.parse(line);
        return typeof time === "number" && typeof code === "string" ? [{ time, code }] : [];
      } catch {
        return [];
      }
    })
    .reverse();
}

/** Adds what was just played, unless it is the version that was played last. */
export function rememberVersion(name: string, code: string): void {
  const known = versionsOf(name);
  if (!code.trim() || known[0]?.code === code) return;
  const kept = [{ time: Date.now(), code }, ...known].slice(0, MOST).reverse();
  try {
    mkdirSync(versionsDir, { recursive: true });
    writeFileSync(fileOf(name), `${kept.map((version) => JSON.stringify(version)).join("\n")}\n`);
  } catch (error) {
    log(`[versions] ${(error as Error).message}`, "error");
  }
}

export function renameVersions(from: string, to: string): void {
  if (existsSync(fileOf(from)) && !existsSync(fileOf(to))) renameSync(fileOf(from), fileOf(to));
}

/** The first line a version has that the one before it did not, to tell versions apart by. */
export function whatChanged({ code }: Version, before: Version | undefined): string {
  if (!before) return "the first one";
  const old = new Set(before.code.split("\n").map((line) => line.trim()));
  const added = code.split("\n").find((line) => line.trim() && !old.has(line.trim()));
  if (added) return added.trim();
  const now = new Set(code.split("\n").map((line) => line.trim()));
  const gone = before.code.split("\n").find((line) => line.trim() && !now.has(line.trim()));
  return gone ? `without ${gone.trim()}` : "moved lines";
}
