import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, test } from "node:test";
import { METERS, SLOT, TAIL, broadcast, gmt, isDue, onAir } from "../src/broadcast.ts";
import { createEngine } from "../src/engine.ts";
import { captureConsole } from "../src/log.ts";
import { type Program, createProgram, createRadio } from "../src/radio.ts";

const restore = captureConsole();
const engine = await createEngine({ silent: true, bare: true });
await engine.ready;
const { now: realNow } = Date;
after(async () => {
  Date.now = realNow;
  await engine.close();
  restore();
  process.exit();
});
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const noon = Date.UTC(2027, 0, 1, 12);
const first = noon / 1000 / SLOT;

test("the program is the one that everybody else has", () => {
  // A change here means that listeners with this version no longer hear what those with an older one do. Say so in the changelog.
  const program = Array.from({ length: 40 }, (_, index) => broadcast(first + index).code).join("");
  assert.equal(createHash("sha256").update(program).digest("hex").slice(0, 16), "ba22fb2e63703b72");
});

test("a song begins at every full hour, and the clock tells the time signature", () => {
  assert.equal(broadcast(first).airs, noon);
  assert.deepEqual(
    Array.from({ length: 6 }, (_, index) => broadcast(first + index)).map(({ airs, meter }) => `${gmt(airs!)} ${meter}`),
    ["12:00 4/4", "12:03 3/4", "12:06 6/8", "12:09 5/4", "12:12 7/8", "12:15 4/4"],
  );
  assert.equal(broadcast(first + 3600 / SLOT).meter, "4/4");
  for (const meter of METERS) for (const grids of [meter.kick, meter.snare, meter.hat, meter.chords, meter.arp, meter.tune]) for (const grid of grids) assert.equal(grid.length, meter.steps, `${meter.name}: ${grid}`);
  for (const meter of METERS) for (const figure of meter.bass) assert.equal(figure.split(" ").reduce((all, note) => all + Number(note.split("@")[1]), 0), meter.steps, `${meter.name}: ${figure}`);
});

test("whoever asks gets the song of that moment, and the one after it when that plays already", () => {
  const song = onAir(noon + 60_000);
  assert.equal(song.airs, noon);
  assert.deepEqual(onAir(noon + 170_000), song);
  assert.equal(onAir(noon + 60_000, song).airs, noon + SLOT * 1000);
  assert.equal(onAir(noon + (SLOT - TAIL) * 1000).airs, noon + SLOT * 1000, "while the last notes ring out it is the next");
  assert.equal(onAir(noon + 7_200_000, song).airs, noon + 7_200_000, "after a sleep it is not simply the next");
  assert.ok(isDue(noon, noon - TAIL * 1000) && isDue(noon, noon + 100_000));
  assert.ok(!isDue(noon, noon - 60_000) && !isDue(noon, noon + (SLOT - TAIL) * 1000));
});

test("every song fills its slot with synths alone, and never falls silent", async () => {
  const synths = new Set(engine.sounds().filter((sound) => sound.group === "synths").map((sound) => sound.name));
  for (let slot = first; slot < first + 20; slot++) {
    const song = broadcast(slot);
    const about = `${song.meter}: ${song.name}`;
    assert.equal(await engine.evaluate(song.code, false), true, `${about}: ${engine.state.error?.message}`);
    assert.ok(Math.abs(song.cycles / engine.cps - (SLOT - TAIL)) < 1e-9, about);
    assert.ok(song.bpm > 75 && song.bpm < 135, `${about} has ${song.bpm} beats per minute`);
    const all = engine.state.pattern.queryArc(0, song.cycles).filter((hap: any) => hap.hasOnset());
    const sounding = new Set<number>();
    for (const { value, whole } of all) {
      assert.ok(synths.has(value.s) && value.bank === undefined, `${about}: ${value.s} would have to be downloaded`);
      for (const [key, each] of Object.entries(value)) assert.ok(typeof each !== "number" || Number.isFinite(each), `${about}: ${key} is ${each}`);
      sounding.add(Math.floor(Number(whole.begin)));
    }
    for (let bar = 0; bar < song.cycles; bar++) assert.ok(sounding.has(bar), `${about} is silent in bar ${bar}`);
  }
});

const TEN = 'setcps(2)\nnote("<c d e f g a b c5>").s("sine")';
/** How many seconds what is scheduled is away from what is due. */
function error(airs: number): number {
  const { scheduler } = engine.repl;
  const phase = scheduler.clock.getPhase();
  const heard = Date.now() / 1000 + (phase - engine.context.currentTime) + scheduler.latency + (engine.context.outputLatency || 0);
  return (scheduler.lastEnd - 8) / 2 - (heard - airs / 1000);
}
/** The middle one of many, as the sound card's time moves on in steps. */
async function off(airs: number): Promise<number> {
  const errors: number[] = [];
  for (let look = 0; look < 21; look++) {
    errors.push(error(airs));
    await sleep(7);
  }
  return errors.sort((a, b) => a - b)[10];
}

test("is joined where it is by the clock, and stays there when the clock is set", async () => {
  const airs = Date.now() - 30_000;
  assert.equal(await engine.evaluate(TEN, true, 0, { airs, cycles: 1000 }), true);
  await sleep(1500);
  assert.ok(Math.abs(engine.position - 63) < 1, `${engine.position}`);
  const joined = await off(airs);
  assert.ok(Math.abs(joined) < 0.04, `${joined} seconds off`);

  Date.now = () => realNow() + 5000;
  await sleep(2200);
  const jumped = await off(airs);
  assert.ok(Math.abs(jumped) < 0.04, `${jumped} seconds off after the clock was set`);
  Date.now = realNow;

  engine.release();
  assert.equal(engine.cps, 2);
  engine.stop();
});

test("is silent before it begins and after it ends, and goes round once it is let go", async () => {
  await engine.evaluate(TEN, true, 0, { airs: Date.now() + 1000, cycles: 4 });
  const notes = (cycle: number) => engine.repl.scheduler.pattern.queryArc(8 + cycle, 8 + cycle + 0.1).map((hap: any) => hap.value.note);
  assert.ok(engine.position < 0);
  assert.deepEqual([-1, 0, 3, 4].map(notes), [[], ["c"], ["f"], []]);
  engine.release();
  assert.deepEqual(notes(4), ["g"]);
  engine.stop();
});

test("the radio puts the next song on when this one is over, and finds back after a sleep", async () => {
  let now = noon + 60_000;
  let position = 0;
  const played: string[] = [];
  const program = createProgram(() => [], Math.random, () => now);
  const radio = createRadio<Program>({
    next: (playing) => program("gmt", playing),
    position: () => position,
    cps: () => 0.5,
    async play(track) {
      if (!isDue(track.airs!, now)) return false;
      played.push(gmt(track.airs!));
      return true;
    },
  });
  await radio.start();
  const { cycles } = radio.playing!;
  position = cycles! - 0.5;
  await radio.tick();
  assert.deepEqual(played, ["12:00"], "its last bar is heard to the end");
  position = cycles! + 0.1;
  now = noon + (SLOT - TAIL) * 1000 - 50;
  await radio.tick();
  assert.deepEqual(played, ["12:00", "12:03"], "put on in the silence, even a little early");

  position = 9999;
  now = noon + 7_300_000;
  await radio.tick();
  assert.equal(played.at(-1), "14:00");
  position = -5000;
  now = noon + 60_000;
  await radio.tick();
  assert.equal(played.at(-1), "12:00", "the clock was set back");
});
