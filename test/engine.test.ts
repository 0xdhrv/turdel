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
