import assert from "node:assert/strict";
import { after, test } from "node:test";
import { captureConsole } from "../src/log.ts";
import { createEngine } from "../src/engine.ts";
import { runFrames } from "../src/shim.ts";

const restore = captureConsole();
const engine = await createEngine({ silent: true, bare: true });
await engine.ready;
after(async () => {
  await engine.close();
  restore();
  process.exit();
});

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
async function play(ms: number) {
  let peak = 0;
  for (let at = 0; at < ms; at += 25) {
    await sleep(25);
    runFrames(performance.now());
    for (const sample of engine.wave()) peak = Math.max(peak, Math.abs(sample));
  }
  return peak;
}

test("plays, reports active events with code locations, and stops", async () => {
  assert.equal(await engine.evaluate('$: note("c3 e3 g3*2").s("sawtooth").lpf(900)'), true);
  assert.ok((await play(700)) > 0.02, "makes sound");
  assert.ok(engine.state.playing);
  assert.ok(engine.time > 0.1);
  const active = engine.haps.filter((hap) => hap.isActive(engine.time));
  assert.equal(active.length, 1);
  assert.ok(active[0].context.locations.length > 0);
  assert.equal(engine.state.evaluation!.locations.length, 5);
  engine.stop();
  assert.equal(engine.state.playing, false);
});

test("keeps playing the last good pattern when the code has an error", async () => {
  await engine.evaluate('s("white*8").decay(.05)');
  assert.equal(await engine.evaluate('s("bd'), false);
  assert.match(engine.state.error!.message, /Unterminated/);
  assert.ok(engine.state.playing);
  engine.stop();
});

test("moves a value through an inline slider without evaluating again", async () => {
  await engine.evaluate('note("c3").s("sine").gain(slider(.5, 0, 1))');
  const [slider] = engine.state.evaluation!.sliders;
  assert.deepEqual([slider.value, slider.min, slider.max], [".5", 0, 1]);
  const gain = () => engine.state.pattern.queryArc(0, 1)[0].value.gain;
  assert.equal(gain(), 0.5);
  engine.setSlider(slider.id, 0.25);
  assert.equal(gain(), 0.25);
  engine.stop();
});

test("draws every inline widget with Strudel's own painters", async () => {
  const { WIDGETS } = await import("../src/engine.ts");
  const code = WIDGETS.map((widget) => `$: note("c3 e3 g3 b3").s("triangle").${widget}()`).join("\n");
  await engine.evaluate(code);
  await play(500);
  const widgets = engine.state.evaluation!.widgets;
  assert.equal(widgets.length, WIDGETS.length);
  for (const widget of widgets) {
    const element: any = document.getElementById(widget.id);
    if (widget.type === "_print") assert.ok(element.children.length > 0, "prints events");
    else assert.ok(element.draws > 5, `${widget.type} drew ${element.draws} times`);
  }
  engine.stop();
});

test("crossfades into the next pattern at equal power and glides to its tempo", async () => {
  const { scheduler } = engine.repl;
  const levels = (cycle: number) => Object.fromEntries(scheduler.pattern.queryArc(cycle, cycle + 0.01).map((hap: any) => [hap.value.s, hap.value.postgain ?? 1]));
  await engine.evaluate('setcps(4)\ns("sine*4")');
  await sleep(150);
  assert.equal(await engine.evaluate('setcps(8)\ns("square*4")', true, 2), true);
  const { from, to } = engine.fade!;
  assert.equal(to - from, 2);
  assert.ok(Number.isInteger(from) && from >= scheduler.now(), "begins with a whole cycle that is still to come");
  assert.ok(engine.cps < 8, "the tempo does not jump");
  assert.deepEqual(levels(from - 0.25), { sine: 1 });
  const { sine, square } = levels(from + 1);
  assert.ok(Math.abs(sine ** 2 + square ** 2 - 1) < 1e-9 && Math.abs(sine - square) < 1e-9, `${sine} and ${square}`);
  assert.ok(levels(from + 1.5).square > levels(from + 0.5).square, "the new one keeps getting louder");
  assert.deepEqual(levels(to), { square: 1 });

  while (engine.fade) await sleep(20);
  assert.equal(engine.cps, 8);
  assert.equal(scheduler.pattern, engine.state.pattern);
  assert.deepEqual(levels(to + 5), { square: 1 });
  assert.equal(engine.state.pattern.queryArc(0, 1)[0].value.postgain, undefined, "nothing of the fade is left");

  // A pattern that names no tempo gets Strudel's own, not the one before it.
  await engine.evaluate('s("sine")', true, 1);
  while (engine.fade) await sleep(20);
  assert.equal(engine.cps, 0.5);
  engine.stop();
});

test("an error during a fade leaves the old pattern as it was", async () => {
  await engine.evaluate('setcps(4)\ns("sine*4")');
  assert.equal(await engine.evaluate('s("bd', true, 2), false);
  assert.equal(engine.fade, undefined);
  assert.equal(engine.cps, 4);
  assert.equal(await engine.evaluate('s("square")'), true);
  assert.equal(engine.fade, undefined, "and the next change is not faded by mistake");
  engine.stop();
});
