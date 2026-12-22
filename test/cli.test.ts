import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const home = mkdtempSync(join(tmpdir(), "turdel-cli-"));
const bin = fileURLToPath(new URL("../bin/turdel.js", import.meta.url));
const run = (args: string[], input = "") => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [bin, ...args], { input, encoding: "utf8", cwd: home, env: { ...process.env, TURDEL_HOME: home } });
  return { status, stdout, stderr };
};

test("renders a WAV file of the asked length", () => {
  const { status, stderr } = run(["render", "-", "--from", "1", "--to", "3", "--rate", "44100", "-o", "out.wav"], 'setcps(1)\nnote("c3 e3").s("sawtooth").lpf(900)');
  assert.equal(status, 0, stderr);
  const wav = readFileSync(join(home, "out.wav"));
  assert.equal(wav.toString("latin1", 0, 4), "RIFF");
  const samples = new Int16Array(new Uint8Array(wav.subarray(44)).buffer);
  assert.ok(Math.abs(samples.length / 2 - 2 * 44_100) < 600, `${samples.length / 2} frames`);
  assert.ok(samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0) > 1000, "not silent");
});

test("renders reverb", () => {
  const { status, stderr } = run(["render", "-", "--to", "2", "--rate", "44100", "-o", "wet.wav"], 'setcps(1)\ns("sine ~ ~ ~").mask("<1 0>").decay(.05).sustain(0).room(1)');
  assert.equal(status, 0, stderr);
  assert.doesNotMatch(stderr, /with errors/);
  const wav = readFileSync(join(home, "wet.wav"));
  const samples = new Int16Array(new Uint8Array(wav.subarray(44)).buffer);
  const late = samples.subarray(samples.length / 2);
  assert.ok(late.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0) > 30, "the note rings on into the next cycle");
});

test("fails with a plain message when the code is broken", () => {
  const { status, stderr } = run(["render", "-"], 's("sine"');
  assert.equal(status, 1);
  assert.match(stderr, /Unexpected token/);
  assert.doesNotMatch(stderr, /\n\s+at /);
});

test("imports strudel.cc exports and backs them up", () => {
  writeFileSync(join(home, "in.json"), JSON.stringify({ abc: { id: "abc", code: '// @title rye\ns("bd")', collection: "user" }, xyz: { id: "xyz", code: 's("hh")' } }));
  assert.match(run(["import", "in.json"]).stdout, /Imported 2 patterns/);
  assert.match(run(["list"]).stdout, /^rye$/m);
  assert.equal(run(["backup", "out.json"]).status, 0);
  assert.equal(JSON.parse(readFileSync(join(home, "out.json"), "utf8")).rye.code, '// @title rye\ns("bd")');
  assert.equal(run(["backup", "out.json"]).status, 1, "never overwrites a backup");
});

test("round-trips code through a link", () => {
  const { stdout } = run(["link", "-"], 's("sine") // ü');
  writeFileSync(join(home, "same.js"), 's("sine") // ü');
  assert.equal(run(["link", stdout.trim()]).stdout, stdout);
  assert.equal(run(["link", "same.js"]).stdout, stdout);
});
