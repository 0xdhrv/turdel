import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

process.env.TURDEL_HOME = mkdtempSync(join(tmpdir(), "turdel-soundfont-"));

/** A second of a 440 Hz tone. */
function tone(): Buffer {
  const rate = 8000;
  const wav = Buffer.alloc(44 + rate * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + rate * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(rate * 2, 40);
  for (let at = 0; at < rate; at++) wav.writeInt16LE(Math.round(Math.sin((at / rate) * 440 * 2 * Math.PI) * 20_000), 44 + at * 2);
  return wav;
}

// Every soundfont has a good zone and, above it, one that is not audio. Nothing else is online.
const zone = (keyRangeLow: number, keyRangeHigh: number, file: Buffer) => ({
  keyRangeLow,
  keyRangeHigh,
  originalPitch: 6900,
  coarseTune: 0,
  fineTune: 0,
  loopStart: 0,
  loopEnd: 0,
  sampleRate: 8000,
  file: file.toString("base64"),
});
const font = `var _tone={zones:${JSON.stringify([zone(0, 83, tone()), zone(84, 127, Buffer.from("ID3 but no audio"))])}};`;
globalThis.fetch = async (input) => {
  if (String(input).includes("webaudiofontdata")) return new Response(font);
  throw new Error("offline");
};

const { captureConsole, clearLog, entries } = await import("../src/log.ts");
const { createEngine } = await import("../src/engine.ts");
const { renderWav } = await import("../src/offline.ts");

const restore = captureConsole();
const engine = await createEngine({ silent: true });
await engine.ready;
after(() => {
  restore();
  // At once would lose the last result.
  setTimeout(() => process.exit(), 50);
});

// A note that is never answered would hold up a rendering for good.
const timeout = 20_000;
const errors = () => entries.filter((entry) => entry.kind === "error").map((entry) => entry.message);

async function play(ms: number): Promise<number> {
  let peak = 0;
  for (let at = 0; at < ms; at += 25) {
    await new Promise((done) => setTimeout(done, 25));
    for (const sample of engine.wave()) peak = Math.max(peak, Math.abs(sample));
  }
  return peak;
}

test("names a soundfont whose recording is damaged once, and plays its other notes", { timeout }, async () => {
  clearLog();
  await engine.evaluate('setcps(4)\nnote("90 69 95").s("gm_vibraphone")');
  assert.ok((await play(1500)) > 0.02, "the good note sounds");
  assert.ok(engine.state.playing);
  engine.stop();
  assert.deepEqual(errors().sort(), [
    "[getSchedule] error: gm_vibraphone cannot play note 90, its recording is damaged",
    "[getSchedule] error: gm_vibraphone cannot play note 95, its recording is damaged",
  ]);
});

// Ends live audio, so it comes last.
test("renders the other notes of a damaged soundfont", { timeout }, async () => {
  clearLog();
  await engine.evaluate('setcps(2)\nnote("90 69").s("gm_vibraphone")', false);
  const wav = await renderWav(engine, engine.state.pattern, 2, { start: 0, end: 2, sampleRate: 44_100, maxPolyphony: 32, multiChannelOrbits: false });
  const samples = new Int16Array(new Uint8Array(wav.subarray(44)).buffer);
  assert.ok(samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0) > 1000, "not silent");
  assert.deepEqual(errors(), ["[webaudio] error: gm_vibraphone cannot play note 90, its recording is damaged"]);
});
