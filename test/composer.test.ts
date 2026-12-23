import assert from "node:assert/strict";
import { after, test } from "node:test";
import { type Song, compose, styleNames } from "../src/composer.ts";
import { captureConsole } from "../src/log.ts";
import { createEngine } from "../src/engine.ts";

const restore = captureConsole();
const engine = await createEngine({ silent: true, bare: true });
await engine.ready;
after(async () => {
  await engine.close();
  restore();
  process.exit();
});

type Event = { value: Record<string, any>; whole: { begin: number; end: number } };

const known = new Map<Song, Event[]>();

/** Everything a song plays, from beginning to end. */
async function events(song: Song): Promise<Event[]> {
  if (known.has(song)) return known.get(song)!;
  assert.equal(await engine.evaluate(song.code, false), true, `${song.name}: ${engine.state.error?.message}`);
  const all = engine.state.pattern.queryArc(0, song.cycles).filter((hap: any) => hap.hasOnset());
  known.set(song, all);
  return all;
}

const seeds = [1, 2, 3];
const songs = styleNames.flatMap((style) => seeds.map((seed) => compose({ seed, style })));

test("the same seed makes the same song, and another one another", () => {
  for (const style of styleNames) {
    assert.deepEqual(compose({ seed: 5, style }), compose({ seed: 5, style }));
    const many = Array.from({ length: 40 }, (_, seed) => compose({ seed, style }));
    assert.equal(new Set(many.map((song) => song.code)).size, 40, style);
    assert.ok(new Set(many.map((song) => song.bpm)).size > 3, `${style} has more than one tempo`);
  }
});

test("every song can be played, all of it, with sounds that are loaded before", async () => {
  const synths = new Set(engine.sounds().filter((sound) => sound.group === "synths").map((sound) => sound.name));
  for (const song of songs) {
    const needs = new Set(song.needs.map((need) => need.s));
    const about = `${song.style}: ${song.name}`;
    const seconds = (song.cycles * 240) / song.bpm;
    assert.ok(seconds > 100 && seconds < 300, `${about} takes ${seconds} seconds`);
    const all = await events(song);
    for (const { value } of all) {
      for (const [key, each] of Object.entries(value)) assert.ok(typeof each !== "number" || Number.isFinite(each), `${about}: ${key} is ${each}`);
      const { s = "triangle", bank } = value;
      const synth = synths.has(s);
      assert.ok(synth || needs.has(s) || needs.has(`${bank}_${s}`), `${about}: ${s} is not loaded before`);
    }
    // Nobody should think that the radio has stopped.
    const sounding = new Set(all.flatMap(({ whole }) => [Math.floor(Number(whole.begin)), Math.floor(Number(whole.end) - 1e-6)]));
    for (let cycle = 1; cycle < song.cycles - song.fade; cycle++) assert.ok(sounding.has(cycle), `${about} is silent in bar ${cycle}`);
  }
});

test("an orbit has one reverb and one delay, and is there before it is ducked", async () => {
  for (const song of songs) {
    const about = `${song.style}: ${song.name}`;
    const rooms = new Map<string, unknown>();
    const open = new Set<number>();
    const sorted = (await events(song)).sort((a, b) => Number(a.whole.begin) - Number(b.whole.begin));
    for (const { value } of sorted) {
      const { orbit = 1, duckorbit } = value;
      open.add(Number(orbit));
      for (const [send, ...settings] of [
        ["room", "roomsize", "roomfade", "roomlp", "roomdim"],
        ["delay", "delaytime", "delaysync", "delayfeedback"],
      ]) {
        if (!value[send]) continue;
        const now = JSON.stringify(settings.map((key) => value[key]));
        const key = `${orbit} ${send}`;
        assert.equal(rooms.get(key) ?? now, now, `${about}: the ${send} of orbit ${orbit} changes`);
        rooms.set(key, now);
      }
      for (const target of [duckorbit ?? []].flat()) assert.ok(open.has(Number(target)), `${about}: orbit ${target} is ducked before it sounds`);
    }
  }
});

test("a song follows the one before in a key close to its own", () => {
  const first = compose({ seed: 1, style: "lofi" });
  for (let seed = 0; seed < 30; seed++) {
    const { key } = compose({ seed, style: "house", after: first });
    // Steps on the circle of fifths between the scales, where a minor key shares its major's.
    const fifths = (each: Song["key"]) => ((each.tonic + (each.minor ? 3 : 0)) * 7) % 12;
    const apart = Math.abs(fifths(key) - fifths(first.key));
    assert.ok(Math.min(apart, 12 - apart) <= 1, `${JSON.stringify(first.key)} to ${JSON.stringify(key)}`);
  }
});
