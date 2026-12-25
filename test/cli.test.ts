import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const home = mkdtempSync(join(tmpdir(), "turdel-cli-"));
const bin = fileURLToPath(new URL("../bin/turdel.js", import.meta.url));
const run = (args: string[], input = "", flags: string[] = []) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [...flags, bin, ...args], { input, encoding: "utf8", cwd: home, env: { ...process.env, TURDEL_HOME: home } });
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

test("knows its radio stations", () => {
  const { status, stderr } = run(["radio", "polka", "--silent"]);
  assert.equal(status, 1);
  assert.match(stderr, /no station called polka\. There are all, jazz, .*patterns/);
});

test("completes stations in bash and prints a script for every shell", () => {
  for (const shell of ["zsh", "bash", "fish"]) assert.match(run(["completion", shell]).stdout, /jazz .*italodisco .*gmt/, shell);
  const { status, stderr } = run(["completion", "tcsh"]);
  assert.equal(status, 1);
  assert.match(stderr, /only for zsh, bash, fish/);
  const complete = (...words: string[]) => {
    const script = `${run(["completion", "bash"]).stdout}\nCOMP_WORDS=(turdel ${words.join(" ")}); COMP_CWORD=${words.length}; _turdel; echo "\${COMPREPLY[*]}"`;
    return spawnSync("bash", ["--norc", "-c", script], { encoding: "utf8" }).stdout.trim();
  };
  assert.equal(complete("radio", "ita"), "italodisco");
  assert.equal(complete("ra"), "radio");
  assert.equal(complete("play", "ita"), "", "a pattern is a file: bash's own completion does it");
});

test("says which library to install where Linux lacks one", () => {
  const broken = (library: string) => {
    const source = `throw new Error("${library}: cannot open shared object file: No such file or directory")`;
    const hook = `
      import { registerHooks } from "node:module";
      registerHooks({
        load: (url, context, next) =>
          url.includes("node-web-audio-api") ? { format: "module", shortCircuit: true, source: ${JSON.stringify(source)} } : next(url, context),
      });
      for (const stream of [process.stdin, process.stdout]) Object.defineProperty(stream, "isTTY", { value: true });`;
    return ["--import", `data:text/javascript,${encodeURIComponent(hook)}`];
  };
  for (const args of [["night bakery"], ["play", "night bakery"], ["render", "night bakery"]]) {
    const { status, stderr } = run(args, "", broken("libpipewire-0.3.so.0"));
    assert.equal(status, 1, args.join(" "));
    assert.match(stderr, /needs the audio library libpipewire-0\.3\.so\.0.*Install libpipewire-0\.3-0t64 on Ubuntu/, args.join(" "));
    assert.doesNotMatch(stderr, /\n\s+at /);
  }
  assert.match(run(["play", "night bakery"], "", broken("libdbus-1.so.3")).stderr, /needs the audio library libdbus-1\.so\.3, which this system does not have\.\n$/);
});
