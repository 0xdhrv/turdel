import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createTestApp } from "tui";

const home = mkdtempSync(join(tmpdir(), "turdel-"));
process.env.TURDEL_HOME = home;
const { createEngine } = await import("../src/engine.ts");
const { createApp } = await import("../src/app.ts");
const { captureConsole } = await import("../src/log.ts");
const { changeSetting } = await import("../src/settings.ts");
const { outlineOf, sliderName, sliderNames } = await import("../src/playing.ts");
const { createTap, tempoChange } = await import("../src/tempo.ts");
const { versionsOf } = await import("../src/versions.ts");

const restore = captureConsole();
const engine = await createEngine({ silent: true, bare: true });
await engine.ready;
changeSetting("backdrop", "none");
after(async () => {
  restore();
  await engine.close();
  setTimeout(() => process.exit(), 50);
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function start(code: string, page = {}) {
  engine.stop();
  const app = createApp({ engine, page: { name: "test", code, kind: "example", ...page }, quit: () => {} });
  const tui = createTestApp({ columns: 110, rows: 30, view: app.view, keys: app.keys, mouse: true, fps: 60 });
  const frames = (count = 60) => {
    for (let frame = 0; frame < count; frame++) tui.advance(16);
  };
  const wheel = (code: number, x = 20, y = 10) => tui.input(`\x1b[<${code};${x};${y}M`);
  const firstLine = () => Number(tui.screen()[1].match(/^\W*(\d+)/)?.[1]);
  frames(2);
  return { app, tui, frames, wheel, firstLine, text: () => tui.screen().join("\n") };
}
const long = Array.from({ length: 200 }, (_, line) => `// line ${line + 1}`).join("\n");

test("scrolls one row after another, never back, and arrives", (t) => {
  // Turns of the wheel count for more the further apart they are, which a slow machine would decide.
  t.mock.method(performance, "now", () => 0);
  const { frames, wheel, firstLine, app } = start(long);
  wheel(65);
  const seen = [firstLine()];
  for (let frame = 0; frame < 30; frame++) {
    frames(1);
    seen.push(firstLine());
    assert.ok(seen.at(-1)! - seen.at(-2)! >= 0 && seen.at(-1)! - seen.at(-2)! <= 1, seen.join());
  }
  assert.equal(firstLine(), 4, "a single notch is three rows");
  assert.equal(app.moving(), false, "comes to rest");
  // A trackpad reports many small turns, which are one long move and not many big ones.
  for (let turn = 0; turn < 20; turn++) wheel(65);
  frames();
  assert.equal(firstLine(), 24);
  for (let turn = 0; turn < 200; turn++) wheel(64);
  frames();
  assert.equal(firstLine(), 1);
});

test("scrolls beside the code too, and at once when told to", () => {
  const { frames, wheel, firstLine } = start(long);
  changeSetting("smoothScrolling", false);
  wheel(65, 108, 5);
  frames(1);
  assert.equal(firstLine(), 4);
  changeSetting("smoothScrolling", true);
});

test("drags the scrollbar, and drags a selection past the edge", () => {
  const { app, tui, frames, firstLine } = start(long);
  tui.input("\x1b[<0;1;2M");
  tui.input("\x1b[<32;1;15M");
  frames(1);
  assert.ok(firstLine() > 70 && firstLine() < 130, String(firstLine()));
  tui.input("\x1b[<0;1;15m");
  tui.press("ctrl+home");
  frames();
  assert.equal(firstLine(), 1);
  tui.input("\x1b[<0;20;5M");
  tui.input("\x1b[<32;20;30M");
  frames(60);
  assert.ok(firstLine() > 10);
  assert.ok(app.editor.selected().split("\n").length > 30);
  tui.input("\x1b[<0;20;30m");
  frames(5);
  const rested = firstLine();
  frames(20);
  assert.equal(firstLine(), rested);
});

test("stays with what is being read when visuals appear above it", async () => {
  const { app, frames, wheel, tui } = start(`$: s("sine*4")._pianoroll()\n${long}`);
  for (let turn = 0; turn < 12; turn++) wheel(65);
  frames();
  const before = tui.screen()[1].slice(0, 20);
  assert.match(before, /line/);
  await app.evaluate();
  frames(20);
  assert.equal(tui.screen()[1].slice(0, 20), before);
});

test("moves every slider from one place, with keys and mouse", async () => {
  const { app, tui, text, frames } = start('const loud = slider(.5, 0, 1, .1)\n$: s("sine*4").gain(loud).lpf(slider(500, 0, 1000, 10))');
  await app.evaluate();
  tui.press("f10");
  frames(30);
  assert.match(text(), /loud +━+●━+ +0?\.5/);
  assert.match(text(), /lpf +━+●━+ +500/);
  tui.press("right");
  assert.match(app.editor.code, /slider\(0\.6, 0/);
  tui.press("down");
  tui.press("shift+left");
  assert.match(app.editor.code, /slider\(400, 0/);
  tui.type("0");
  assert.match(app.editor.code, /slider\(500, 0/);
  frames(1);
  const at = tui.screen().findIndex((line) => /lpf +━/.test(line));
  const from = tui.screen()[at].lastIndexOf("━");
  tui.input(`\x1b[<0;${from + 1};${at + 1}M`);
  assert.match(app.editor.code, /slider\((9[5-9]0|1000), 0/);
  tui.input(`\x1b[<32;${from - 60};${at + 1}M`);
  assert.match(app.editor.code, /slider\(0, 0, 1000/);
  assert.equal(engine.state.playing, true);
});

test("names sliders after what they do", () => {
  const name = (code: string) => sliderName(code, code.indexOf("slider(") + 7);
  assert.equal(name("const bassVol = slider(1, 0, 2)"), "bassVol");
  assert.equal(name("const bass = low\n  .lpf(slider(1, 0, 2))"), "bass lpf");
  assert.equal(name('$: s("bd")\n  .gain(slider(1, 0, 2))'), "gain");
  assert.equal(name("hats: note(add(1, 2)).room(slider(1))"), "hats room");
  const beat = 'const beat = stack(\n  s("bd*4")\n    .gain(slider(1, 0, 1)),\n  s("~ cp")\n    .gain(slider(1, 0, 1)))';
  assert.deepEqual(sliderNames(beat, [...beat.matchAll(/slider\(/g)].map((match) => match.index + 7)), ["bd gain", "cp gain"]);
});

test("mutes and solos tracks in the code, as Strudel does", async () => {
  const { app, tui, text, frames } = start('$: s("sine*4")\nbass: s("square")\nhats: s("triangle")');
  await app.evaluate();
  const playing = () => new Set(engine.state.pattern.queryArc(0, 1).map((hap: any) => hap.value.s));
  const settle = () => wait(120);
  tui.press("alt+t");
  frames(30);
  assert.match(text(), /1 +s\("sine\*4"\)/);
  tui.type("2");
  await settle();
  assert.match(app.editor.code, /^_bass:/m);
  assert.deepEqual(playing(), new Set(["sine", "triangle"]));
  frames(1);
  assert.match(text(), /muted/);
  tui.press("end");
  tui.type("s");
  await settle();
  assert.match(app.editor.code, /^Shats:/m);
  assert.deepEqual(playing(), new Set(["triangle"]));
  tui.type("a");
  await settle();
  assert.equal(app.editor.code, '$: s("sine*4")\nbass: s("square")\nhats: s("triangle")');
  assert.equal(playing().size, 3);
});

test("lists the parts of the code, shows them, and goes back on Escape", async () => {
  const code = `// ─── BASS ───────\nconst low = 1\n${long}\n// --- drums ---\nhats: s("sine")\n// just a remark, not a heading`;
  assert.deepEqual(
    outlineOf(code).map(({ name, heading }) => [name, heading]),
    [["BASS", true], ["low", false], ["drums", true], ["hats", false]],
  );
  const { app, tui, text, frames, firstLine } = start(code);
  tui.press("alt+g");
  frames(30);
  assert.match(text(), /Go to/);
  tui.press("end");
  frames();
  assert.match(text(), /hats: s/);
  assert.ok(firstLine() > 100);
  tui.press("escape");
  await wait(30);
  frames();
  assert.equal(firstLine(), 1);
  tui.press("alt+g");
  tui.type("drums");
  tui.press("enter");
  frames();
  assert.equal(app.editor.state.sliceDoc(app.editor.state.selection.main.head).slice(0, 13), "// --- drums ");
});

test("keeps every version that was played, and goes back to one", async () => {
  const { app, tui, text, frames } = start('s("sine")', { name: "pie", kind: "scratch" });
  await app.evaluate();
  tui.press("ctrl+end");
  tui.type(".gain(.5)");
  await app.evaluate();
  await app.evaluate();
  assert.deepEqual(versionsOf("pie").map((version) => version.code), ['s("sine").gain(.5)', 's("sine")']);
  tui.press("alt+v");
  frames(30);
  assert.match(text(), /the first one/);
  tui.press("down");
  tui.press("enter");
  await wait(120);
  assert.equal(app.editor.code, 's("sine")');
  tui.press("escape");
  await wait(30);
  tui.press("ctrl+z");
  assert.equal(app.editor.code, 's("sine").gain(.5)');
  assert.ok(readFileSync(join(home, "versions", "pie.jsonl"), "utf8").includes("gain"));
});

test("finds the tempo in a few taps and writes it down", () => {
  const tap = createTap();
  for (const now of [0, 500, 1010, 1500, 2300, 2500]) tap.tap(now);
  assert.equal(tap.tempo, 120);
  tap.tap(9000);
  assert.equal(tap.tempo, undefined, "a pause starts over");
  const write = (code: string) => {
    const { from, to, text } = tempoChange(code, 128);
    return code.slice(0, from) + text + code.slice(to);
  };
  assert.equal(write('s("bd")'), 'setcpm(128/4)\ns("bd")');
  assert.equal(write("// setcpm(1)\nsetcpm(120/3)\nx"), "// setcpm(1)\nsetcpm(128/3)\nx");
  assert.equal(write("setcps(120/60/4)"), "setcpm(128/4)");
});

test("taps a tempo from the command list", async () => {
  const { app, tui, text, frames } = start('s("sine")');
  tui.press("ctrl+p");
  tui.type("tap the");
  tui.press("enter");
  for (let beat = 0; beat < 5; beat++) {
    tui.type(" ");
    await wait(100);
  }
  frames(1);
  assert.match(text(), /Tap Space to the beat +\d{3} bpm/);
  tui.press("enter");
  assert.match(app.editor.code, /^setcpm\(\d{3}\/4\)\ns\("sine"\)$/);
});

test("hides the code until a key is pressed", async () => {
  const { app, tui, text, frames } = start('s("sine")');
  await app.evaluate();
  tui.press("f12");
  await wait(60);
  frames(5);
  assert.doesNotMatch(text(), /s\("sine"\)/);
  assert.match(text(), /[▀▄▌▐▖▗▘▝]/, "there is a picture, even with the backdrop off");
  tui.type("x");
  frames(1);
  assert.match(text(), /s\("sine"\)/);
  assert.equal(app.editor.code, 's("sine")', "that key only brings it back");
});
