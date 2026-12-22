// Installs the package as npm would, in an empty folder, and tries it there.
// What works in a checkout can still fail inside node_modules.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const folder = mkdtempSync(join(tmpdir(), "turdel-package-"));
const env = { ...process.env, TURDEL_HOME: join(folder, "home") };
const npm = (args, cwd) => execFileSync("npm", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

try {
  const [{ filename, size, entryCount }] = JSON.parse(npm(["pack", "--json", "--ignore-scripts", "--pack-destination", folder], root));
  console.log(`${filename}: ${entryCount} files, ${Math.round(size / 1000)} kB`);
  writeFileSync(join(folder, "package.json"), '{ "private": true }');
  npm(["install", "--no-audit", "--no-fund", join(folder, filename)], folder);

  const turdel = (...args) => execFileSync(join(folder, "node_modules/.bin/turdel"), args, { cwd: folder, env, encoding: "utf8" });
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  if (!turdel("--version").includes(version)) throw new Error("--version names another version");
  if (!turdel("list").includes("night bakery")) throw new Error("the examples are missing");
  // Goes through the engine, a second process and the soundfont shim, but needs no downloads.
  writeFileSync(join(folder, "tone.str"), 'note("c3 e3 g3").s("triangle")');
  turdel("render", "tone.str", "-o", "tone.wav", "--to", "1");
  if (statSync(join(folder, "tone.wav")).size < 10_000) throw new Error("the WAV file is empty");
  console.log("Installed, listed the examples and rendered a WAV file.");
} finally {
  rmSync(folder, { recursive: true, force: true });
}
