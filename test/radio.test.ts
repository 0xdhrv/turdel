import assert from "node:assert/strict";
import { test } from "node:test";
import { FADE, PHRASE, createBag, createRadio } from "../src/radio.ts";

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

function station(broken: string[] = []) {
  const played: { name: string; fade: number }[] = [];
  const clock = { ms: 0, cycle: 0 };
  const radio = createRadio({
    tracks: () => tracks,
    cycle: () => clock.cycle,
    now: () => clock.ms,
    stay: 1000,
    async play(track, fade) {
      if (broken.includes(track.name)) return false;
      played.push({ name: track.name, fade });
      return true;
    },
  });
  return { radio, played, clock };
}

test("changes the track only after its time, and only into a new phrase", async () => {
  const { radio, played, clock } = station();
  assert.equal(await radio.start("a"), true);
  assert.equal(played.length, 1);
  assert.notEqual(played[0].name, "a");
  assert.equal(played[0].fade, FADE);

  clock.cycle = PHRASE - 0.5;
  await radio.tick();
  assert.equal(played.length, 1, "too early");
  clock.ms = 1000;
  clock.cycle = PHRASE + 1.5;
  await radio.tick();
  assert.equal(played.length, 1, "in the middle of a phrase");
  clock.cycle = 2 * PHRASE - 0.5;
  await radio.tick();
  assert.equal(played.length, 2);
  assert.notEqual(played[1].name, played[0].name);
  await radio.tick();
  assert.equal(played.length, 2, "the new one has its time too");

  radio.stop();
  clock.ms = 5000;
  await radio.tick();
  assert.equal(played.length, 2, "off is off");
});

test("passes over tracks that cannot be played, and gives up when none can", async () => {
  const some = station(["b", "c", "d"]);
  assert.equal(await some.radio.start("a"), true);
  assert.deepEqual(some.played.map((each) => each.name), ["e"]);

  const none = station(["a", "b", "c", "d", "e"]);
  assert.equal(await none.radio.start(), false);
  assert.equal(none.radio.on, false);
});
