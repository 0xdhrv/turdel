import assert from "node:assert/strict";
import { test } from "node:test";
import { type Song, styleNames } from "../src/composer.ts";
import { createChance } from "../src/theory.ts";
import { FADE, type Track, asStation, createBag, createProgram, createRadio, stationName, stations } from "../src/radio.ts";

const tracks = ["a", "b", "c", "d", "e"].map((name) => ({ name, code: name }));

test("deals every track once before any comes again, and never the one that plays", () => {
  const deal = createBag(() => tracks);
  let playing: string | undefined;
  for (let round = 0; round < 20; round++) {
    const dealt = new Set<string>();
    // The one that plays is left out of its own round, so a round is one short after the first.
    for (let turn = 0; turn < (round ? tracks.length - 1 : tracks.length); turn++) {
      const pick = deal(playing)!;
      assert.notEqual(pick.name, playing);
      assert.ok(!dealt.has(pick.name), `${pick.name} came twice in round ${round}`);
      dealt.add(pick.name);
      playing = pick.name;
    }
  }
  assert.equal(createBag(() => [])(), undefined);
  assert.equal(createBag(() => [tracks[0]])("a"), undefined);
});

test("everything goes round the styles and keeps the tempo near", () => {
  const next = createProgram(() => [], createChance(1).next);
  const songs: Song[] = [];
  for (let turn = 0; turn < 200; turn++) songs.push(next("all", songs.at(-1)) as Song);
  songs.forEach((song, at) => {
    const before = songs.slice(Math.max(0, at - 2), at);
    assert.ok(!before.some((each) => each.style === song.style), `${song.style} came back too soon`);
    if (at) assert.ok(Math.max(song.bpm / songs[at - 1].bpm, songs[at - 1].bpm / song.bpm) < 1.8);
  });
  assert.equal(new Set(songs.map((song) => song.code)).size, songs.length, "no song comes twice");
  assert.equal(new Set(songs.map((song) => song.style)).size, styleNames.length, "every style has its turn");
});

test("a station plays only what it says", () => {
  const next = createProgram(() => tracks);
  for (const station of styleNames) assert.equal(next(station)?.style, station);
  assert.ok(tracks.includes(next("patterns") as Track));
  assert.equal(asStation("lofi"), "lofi");
  assert.equal(asStation("polka"), undefined);
  for (const station of stations) assert.ok(stationName(station));
});

const names = tracks.map((track) => track.name);

function station({ broken = [], missing = [], order = names }: { broken?: string[]; missing?: string[]; order?: string[] } = {}) {
  const played: { name: string; fade: number }[] = [];
  const asked: string[] = [];
  const at = { cycle: 0 };
  let turn = 0;
  const radio = createRadio<Track>({
    next: () => {
      const name = order[turn++ % order.length];
      return { name, code: name, cycles: 40, fade: name === "b" ? 8 : undefined };
    },
    async prepare(track) {
      asked.push(track.name);
      return !missing.includes(track.name);
    },
    position: () => at.cycle,
    cps: () => 0.5,
    async play(track, fade) {
      if (broken.includes(track.name)) return false;
      played.push({ name: track.name, fade });
      at.cycle = 0;
      return true;
    },
  });
  return { radio, played, asked, at };
}
const list = (played: { name: string }[]) => played.map((each) => each.name).join("");

test("a song gives way in its last bars, to one that was loaded long before", async () => {
  const { radio, played, asked, at } = station();
  assert.equal(await radio.start({ name: "mine", code: "", fade: 2 }), true);
  assert.deepEqual(played, [{ name: "a", fade: 2 }]);
  await new Promise(setImmediate);
  assert.deepEqual(asked, ["a", "b"], "the next one is loaded while this one begins");

  at.cycle = 40 - FADE - 1;
  await radio.tick();
  assert.equal(list(played), "a", "too early");
  at.cycle += 0.1;
  await radio.tick();
  assert.deepEqual(played.at(-1), { name: "b", fade: FADE }, "asked for in the bar before, as a fade begins with a bar");
  at.cycle = 40 - 8 - 0.9;
  await radio.tick();
  assert.deepEqual(played.at(-1), { name: "c", fade: 8 }, "a song says itself how long its end is");

  radio.stop();
  at.cycle = 1000;
  await radio.tick();
  assert.equal(await radio.skip(), false);
  assert.equal(list(played), "abc", "off is off");
});

test("goes on to the next song when asked, and to another station at once", async () => {
  const { radio, played, asked } = station();
  await radio.start();
  assert.equal(await radio.skip(), true);
  assert.equal(list(played), "ab");
  radio.reconsider();
  await radio.skip();
  assert.equal(list(played), "abd", "what had been chosen for the old station is not played");
  assert.ok(asked.includes("c"));
});

test("a station picked while a song is being put on follows at once", async () => {
  const played: string[] = [];
  let wanted = "a";
  const radio = createRadio({
    next: () => ({ name: wanted, code: "" }),
    position: () => 0,
    cps: () => 0.5,
    async play({ name }) {
      played.push(name);
      if (wanted === "a") {
        wanted = "b";
        radio.reconsider();
      }
      return true;
    },
  });
  assert.equal(await radio.start(), true);
  assert.deepEqual(played, ["a", "b"]);
  assert.equal(radio.playing?.name, "b");
  radio.stop();
});

test("passes over songs that cannot be loaded or played, and gives up when none can", async () => {
  const some = station({ broken: ["b"], missing: ["a", "c", "d"] });
  assert.equal(await some.radio.start(), true);
  assert.equal(list(some.played), "e");

  const none = station({ missing: names });
  assert.equal(await none.radio.start(), false);
  assert.equal(none.radio.on, false);
});

test("without a next song the one that plays goes round, until there is one", async () => {
  const missing: string[] = [];
  const { radio, played, at } = station({ missing });
  await radio.start();
  missing.push(...names);
  radio.reconsider();
  at.cycle = 36;
  await radio.tick();
  assert.equal(list(played), "a");
  assert.equal(radio.on, true);
  missing.length = 0;
  await radio.tick();
  assert.equal(list(played), "a", "not asked for again at every tick");
  at.cycle = 60;
  await radio.tick();
  assert.equal(played.length, 2);
});
