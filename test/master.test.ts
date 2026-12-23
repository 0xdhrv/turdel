import assert from "node:assert/strict";
import { test } from "node:test";
import { compose, styleNames } from "../src/composer.ts";
import { insertMaster, softClip, wantsMaster } from "../src/master.ts";
import "../src/shim.ts";

const RATE = 44_100;
const { OfflineAudioContext } = globalThis as any;

/** Two seconds of a tone in one ear or both, through the mastering or around it. */
async function run(on: boolean, frequency: number, level: number, ears = [1, 1]): Promise<Float32Array[]> {
  const context = new OfflineAudioContext(2, 2 * RATE, RATE);
  const buffer = context.createBuffer(2, 2 * RATE, RATE);
  ears.forEach((ear, side) => buffer.copyToChannel(Float32Array.from({ length: 2 * RATE }, (_, at) => ear * level * Math.sin((2 * Math.PI * frequency * at) / RATE)), side));
  const source = context.createBufferSource();
  source.buffer = buffer;
  insertMaster(context, source, context.destination)(on);
  source.start();
  const rendered = await context.startRendering();
  return [rendered.getChannelData(0), rendered.getChannelData(1), buffer.getChannelData(0)];
}
const peak = (samples: Float32Array) => samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
/** Without the first half second, in which the compressors settle. */
const level = (samples: Float32Array) => Math.sqrt(samples.subarray(RATE / 2).reduce((sum, sample) => sum + sample ** 2, 0) / (1.5 * RATE));

test("the radio's songs ask for mastering, and nothing else does by accident", () => {
  for (const style of styleNames) assert.ok(wantsMaster(compose({ seed: 1, style }).code), style);
  assert.ok(!wantsMaster('// @title mastered\ns("bd")'));
  assert.ok(!wantsMaster('s("// bd @mastered")'));
});

test("a pattern that does not ask for it is not touched", async () => {
  const [left, right, given] = await run(false, 440, 0.4);
  for (let at = 0; at < given.length; at += 97) {
    assert.ok(Math.abs(left[at] - given[at]) < 1e-6 && Math.abs(right[at] - given[at]) < 1e-6);
  }
});

test("music comes out louder, and never clips however loud it goes in", async () => {
  const [quiet, , given] = await run(true, 1000, 0.05);
  assert.ok(level(quiet) > 1.4 * level(given), `${level(quiet)} from ${level(given)}`);
  for (const frequency of [50, 1000, 6000]) {
    for (const side of (await run(true, frequency, 4)).slice(0, 2)) assert.ok(peak(side) <= 0.891, `${frequency} Hz reaches ${peak(side)}`);
  }
});

test("what is in the middle is spread to both sides, but not the bass", async () => {
  const apart = async (frequency: number) => {
    const [left, right] = await run(true, frequency, 0.05);
    return level(left.map((sample, at) => sample - right[at])) / level(left);
  };
  assert.ok((await apart(1500)) > 0.2);
  assert.ok((await apart(60)) < 0.03);
});

test("the soft clipper is straight where music is, and bends towards 1", () => {
  assert.equal(softClip(0.5), 0.5);
  assert.equal(softClip(-0.5), -0.5);
  assert.ok(softClip(0.9) < 0.9 && softClip(0.9) > softClip(0.8));
  assert.ok(softClip(50) <= 1);
});
