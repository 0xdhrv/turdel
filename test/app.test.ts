import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createTestApp } from "tui";

const home = mkdtempSync(join(tmpdir(), "turdel-"));
process.env.TURDEL_HOME = home;
const { createEngine } = await import("../src/engine.ts");
const { createApp } = await import("../src/app.ts");
const { captureConsole } = await import("../src/log.ts");
const { backdrops, changeSetting, pixelStyles, settings } = await import("../src/settings.ts");
const { createBackdrops, pitchOf } = await import("../src/backdrops.ts");
const { savePattern, toLink } = await import("../src/patterns.ts");

const restore = captureConsole();
const engine = await createEngine({ silent: true, bare: true });
await engine.ready;
after(async () => {
  restore();
  await engine.close();
  // The audio threads would otherwise keep the process around.
  setTimeout(() => process.exit(), 50);
});

type Page = import("../src/app.ts").Page;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function start(code: string, page: Partial<Page> = {}) {
  engine.stop();
  let quits = 0;
  const app = createApp({ engine, page: { name: "test", code, kind: "example", ...page }, quit: () => quits++ });
  const tui = createTestApp({ columns: 110, rows: 32, view: app.view, keys: app.keys, mouse: true, fps: 30 });
  tui.settle();
  return {
    app,
    tui,
    text: () => tui.screen().join("\n"),
    quits: () => quits,
    frames(count = 10) {
      for (let frame = 0; frame < count; frame++) tui.advance(33);
    },
  };
}

test("shows the code and plays it", async () => {
  const { tui, text, frames } = start('$: s("sine*4")');
  assert.match(text(), /1 {2}\$: s\("sine\*4"\)/);
  assert.match(text(), /Ctrl\+S play/);
  tui.press("ctrl+s");
  await wait(400);
  frames();
  assert.equal(engine.state.playing, true);
  assert.match(text(), /▶ +\d+\.\d\d +30 cpm/);
  const at = tui.find("sine")!;
  assert.notEqual(tui.cell(at.x, at.y).bg, tui.cell(at.x - 1, at.y).bg, "the playing word lights up");
  tui.press("ctrl+t");
  frames();
  assert.equal(engine.state.playing, false);
});

test("plays with Ctrl+Enter from a terminal that reports it", async () => {
  const { tui } = start('s("sine")');
  tui.input("\x1b[13;5u");
  await wait(100);
  assert.equal(engine.state.playing, true);
});

test("stops with every stop key, and leaves with Ctrl+C once stopped", async () => {
  const { app, tui, quits, text, frames } = start('$: s("sine*4")');
  // Ctrl+C, Ctrl+T, Ctrl+. as the kitty protocol reports it, Option+. on a Mac.
  for (const sent of ["\x03", "\x14", "\x1b[46;5u", "≥"]) {
    await app.evaluate();
    frames(2);
    assert.equal(engine.state.playing, true);
    assert.match(text(), /Ctrl\+T stop/);
    tui.input(sent);
    assert.equal(engine.state.playing, false, JSON.stringify(sent));
  }
  assert.equal(app.editor.code, '$: s("sine*4")');
  assert.equal(quits(), 0);
  tui.input("\x03");
  assert.equal(quits(), 1);
});

test("draws every backdrop in every pixel style", async () => {
  const { app, tui, frames } = start('$: s("sine*8").gain(.8)\n$: s("square*3").gain(.2)');
  const picture = () => {
    const cells = [];
    for (let y = 8; y < 31; y++) for (let x = 40; x < 108; x++) cells.push(tui.cell(x, y).text);
    return cells.join("");
  };
  for (const playing of [false, true]) {
    if (playing) await app.evaluate();
    for (const backdrop of backdrops) {
      changeSetting("backdrop", backdrop);
      for (const pixels of pixelStyles) {
        changeSetting("pixels", pixels);
        for (let step = 0; step < 4; step++) {
          await wait(40);
          frames(4);
        }
        const drawn = picture().trim() !== "";
        if (backdrop === "none") assert.equal(drawn, false);
        // Sprinkles only fall while something plays.
        else if (playing || backdrop !== "sprinkles") assert.ok(drawn, `${backdrop} in ${pixels}, ${playing ? "playing" : "stopped"}`);
      }
      tui.resize(1, 1);
      frames(1);
      tui.resize(110, 32);
    }
  }
  changeSetting("backdrop", "roll");
  changeSetting("pixels", "quadrant");
});

test("knows how high a note is, however the pattern names it", () => {
  const pitches = [{ note: 60 }, { note: "C4" }, { note: "eb3" }, { note: "f#2" }, { note: "Bb-1" }, { note: "c" }, { freq: 440 }].map((value) => pitchOf({ value }));
  assert.deepEqual(pitches, [60, 60, 51, 42, 10, 48, 69]);
  for (const value of [{ s: "bd" }, { note: "bd" }, "c3", undefined]) assert.equal(pitchOf({ value }), undefined);
});

test("throws sprinkles for low notes left and for high ones right, however they are named", () => {
  const theme: any = { bg: [0, 0, 0], fg: [255, 255, 255] };
  const roll: any = { layers: ["sound"], colorOf: () => theme.fg };
  /** Where the sprinkles of one note start, in a picture 100 wide. */
  const thrown = (value: object) => {
    const { sprinkles } = createBackdrops();
    const starts: number[] = [];
    let from = 0;
    const context = { beginPath() {}, stroke() {}, moveTo: (x: number) => (from = x), lineTo: (x: number) => starts.push((from + x) / 2) };
    const haps = [{ value: { s: "sound", ...value }, whole: { begin: 0.25, end: 0.5 }, endClipped: 0.5 }];
    const engine: any = { haps, time: 0, state: { playing: true } };
    for (engine.time of [0, 0.3]) sprinkles({ context, engine, theme, roll, width: 100, height: 100, clock: 0 });
    assert.ok(starts.length > 0);
    return Math.round(starts[0]);
  };
  const places = [{ note: "c2" }, { note: "c4" }, { note: "c6" }].map(thrown);
  assert.deepEqual(places, [{ note: 36 }, { note: 60 }, { note: 84 }].map(thrown));
  assert.ok(places[0] < places[1] && places[1] < places[2], String(places));
});

test("tries themes, and keeps one only on Enter", async () => {
  const { tui, text, frames } = start('s("sine")');
  const page = () => tui.cell(0, 0).bg;
  const before = page();
  tui.press("f7");
  frames(15);
  tui.type("willow");
  frames(1);
  assert.match(text(), /willow plate/);
  assert.notEqual(page(), before);
  tui.press("escape");
  await wait(30);
  frames(20);
  assert.equal(page(), before);
  assert.equal(settings.theme, "poppySeed");
  tui.press("f7");
  tui.type("flour");
  tui.press("enter");
  frames(20);
  assert.equal(settings.theme, "flour");
  assert.notEqual(page(), before);
});

test("makes a theme of your own that follows its file", async () => {
  const { tui, frames } = start('s("sine")');
  tui.press("ctrl+p");
  tui.type("theme of your own");
  tui.press("enter");
  assert.equal(settings.theme, "my theme");
  const file = join(home, "themes", "my theme.json");
  assert.ok(existsSync(file));
  const recipe = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify({ ...recipe, background: "#102030" }));
  await wait(700);
  frames(1);
  const page = tui.cell(0, 0).bg;
  assert.match(String(page), /^#1[0-8]2[0-8]3[0-9a]/);
  // A mistake in the file leaves the last good version up.
  writeFileSync(file, "{");
  await wait(700);
  frames(1);
  assert.equal(tui.cell(0, 0).bg, page);
  changeSetting("theme", "poppySeed");
});

test("shows what is wrong and where, and recovers", async () => {
  const { app, tui, text, frames } = start('s("sine"');
  await app.evaluate();
  frames();
  assert.match(text(), /Unexpected token|expected/i);
  tui.press("ctrl+end");
  tui.type(")");
  await app.evaluate();
  frames();
  assert.equal(engine.state.error, undefined);
  assert.doesNotMatch(text(), /Unexpected token/);
});

test("keeps an edited example as a pattern of its own", async () => {
  const { app, tui } = start('s("sine")', { name: "tart" });
  tui.press("ctrl+end");
  tui.type(".gain(.2)");
  await app.evaluate();
  assert.equal(readFileSync(join(home, "patterns", "tart.str"), "utf8"), 's("sine").gain(.2)');
  assert.equal(settings.lastPattern, "tart");
});

test("asks before leaving a changed file, and only then writes it", () => {
  const path = join(home, "mine.js");
  writeFileSync(path, 's("sine")');
  const { tui, text, quits, frames } = start('s("sine")', { name: "mine.js", path, kind: "file" });
  tui.type("//");
  tui.press("ctrl+q");
  frames(1);
  assert.match(text(), /Save changes to mine\.js/);
  tui.press("escape");
  assert.equal(quits(), 0);
  assert.equal(readFileSync(path, "utf8"), 's("sine")');
  tui.press("ctrl+q");
  tui.type("y");
  assert.equal(quits(), 1);
  assert.equal(readFileSync(path, "utf8"), '//s("sine")');
});

test("moves sliders with the mouse while playing", async () => {
  const { app, tui, frames } = start("s('sine').gain(slider(.2, 0, 1, .1))");
  await app.evaluate();
  frames();
  const knob = tui.find("●")!;
  tui.click(knob.x + 5, knob.y);
  frames(1);
  assert.match(app.editor.code, /slider\(0\.[78], 0, 1, \.1\)/);
  assert.equal(engine.state.playing, true);
});

test("suggests functions and sounds", () => {
  const { app, tui, text, frames } = start("");
  tui.type('s("sawt');
  frames(1);
  assert.match(text(), /sawtooth +synths/);
  tui.press("tab");
  assert.equal(app.editor.code, 's("sawtooth")');
  tui.press("end");
  tui.type(".lpf");
  tui.press("escape");
  assert.equal(app.editor.code, 's("sawtooth").lpf');
});

test("the radio plays on by itself until the code is touched", async () => {
  changeSetting("station", "patterns");
  const { app, tui, text, frames } = start('$: s("sine*4")');
  tui.press("alt+r");
  await wait(500);
  frames();
  assert.equal(app.radio.on, true);
  assert.equal(engine.state.playing, true);
  assert.match(text(), /\d cpm .*radio/, "the foot says so");
  assert.doesNotMatch(app.editor.code, /sine\*4/, "it put a pattern of its own on");
  const first = app.editor.code;

  tui.press("alt+j");
  for (let tries = 0; tries < 100 && !engine.fade; tries++) await wait(10);
  assert.notEqual(app.editor.code, first);
  assert.ok(engine.fade, "faded, not cut");
  assert.equal(app.radio.on, true);

  tui.type(" ");
  frames(2);
  assert.equal(app.radio.on, false);
  assert.equal(engine.state.playing, true, "the music does not stop with the radio");
  assert.match(text(), /yours now/);
  engine.stop();
});

test("a song of the radio's leaves nothing behind unless it is kept or changed", async () => {
  const { prepare } = engine;
  // These tests have no samples, and need none: nobody listens.
  engine.prepare = async () => true;
  changeSetting("station", "ambient");
  const patterns = () => (existsSync(join(home, "patterns")) ? readdirSync(join(home, "patterns")) : []);
  const before = patterns();
  const command = (name: string) => {
    tui.press("ctrl+p");
    frames(15);
    tui.type(name);
    tui.press("enter");
    frames(15);
  };
  const { app, tui, text, frames } = start('$: s("sine*4")');
  changeSetting("lastPattern", "before");
  try {
    tui.press("alt+r");
    for (let tries = 0; tries < 100 && app.radio.changing; tries++) await wait(10);
    frames();
    assert.match(app.editor.code, /^\/\/ @title .+\n\/\/ @by turdel radio\n\/\/ Ambient in /);
    assert.match(text(), /radio: Ambient/);
    assert.deepEqual(patterns(), before);
    assert.equal(settings.lastPattern, "before");

    command("keep this song");
    const kept = patterns().filter((name) => !before.includes(name));
    assert.equal(kept.length, 1);
    assert.equal(readFileSync(join(home, "patterns", kept[0]), "utf8").trim(), app.editor.code.trim());
    assert.equal(app.radio.on, true, "the radio goes on");

    command("station: Dub");
    for (let tries = 0; tries < 100 && !/Dub in/.test(app.editor.code); tries++) await wait(10);
    assert.match(app.editor.code, /\/\/ Dub in /);
    assert.equal(settings.station, "dub");
  } finally {
    engine.prepare = prepare;
    app.radio.stop();
    engine.stop();
    changeSetting("station", "all");
  }
});

test("what everyone hears is joined by the clock and cannot be skipped", async () => {
  const { app, tui, text, frames } = start('$: s("sine*4")');
  changeSetting("station", "gmt");
  try {
    tui.press("alt+r");
    for (let tries = 0; tries < 200 && (!app.radio.on || app.radio.changing); tries++) await wait(10);
    frames();
    const { airs, name } = app.radio.playing!;
    assert.equal(airs! % 180_000, 0);
    assert.match(app.editor.code, /on the air at \d\d:\d\d GMT/);
    assert.match(text(), /radio: GMT/);
    const due = ((Date.now() - airs!) / 1000) * engine.cps;
    assert.ok(Math.abs(engine.position - due) < 0.5, `${engine.position} instead of ${due}`);

    tui.press("alt+j");
    frames(2);
    assert.match(text(), /Same for everyone, next at \d\d:\d\d GMT/);
    assert.equal(app.radio.playing!.name, name);

    tui.press("alt+r");
    frames(2);
    assert.equal(app.radio.on, false);
    assert.equal(engine.state.playing, true);

    engine.stop();
    const alone = createApp({ engine, page: { name: "radio", code: "", kind: "song" }, quit: () => {}, tuned: "gmt" });
    const screen = createTestApp({ columns: 110, rows: 32, view: alone.view, keys: alone.keys, mouse: true, fps: 30 });
    for (let tries = 0; tries < 200 && (!alone.radio.on || alone.radio.changing); tries++) await wait(10);
    screen.advance(33);
    assert.match(screen.screen().at(-1)!, /\d\d:\d\d:\d\d GMT  \S.* in \d\/\d .*Next at \d\d:\d\d   k keep/);
    alone.radio.stop();
  } finally {
    app.radio.stop();
    engine.stop();
    changeSetting("station", "all");
  }
});

test("begins as a radio, with the picture and the name of the song", async () => {
  const { prepare } = engine;
  const sounds = engine.webaudio.soundMap.get();
  // Whatever a song asks for is a triangle here, as these tests have no samples.
  engine.prepare = async (needs) => {
    const { soundMap } = engine.webaudio;
    for (const { s } of needs) soundMap.setKey(s.toLowerCase(), soundMap.get().triangle);
    return true;
  };
  engine.stop();
  let quits = 0;
  const app = createApp({ engine, page: { name: "radio", code: "", kind: "song" }, quit: () => quits++, tuned: "house" });
  const tui = createTestApp({ columns: 110, rows: 32, view: app.view, keys: app.keys, mouse: true, fps: 30 });
  const last = () => tui.screen().at(-1)!;
  const settle = async (done: () => unknown) => {
    for (let tries = 0; tries < 100 && !done(); tries++) {
      await wait(10);
      tui.advance(33);
    }
  };
  try {
    tui.settle();
    assert.match(last(), /Tuning in/);
    await settle(() => engine.state.playing && !app.radio.changing);
    await wait(200);
    tui.advance(33);
    const first = app.editor.code.match(/@title (.+)/)![1];
    assert.ok(last().includes(`▶ ${first}  Deep house`), last());
    assert.match(last(), /n next +k keep/);
    assert.ok(!tui.screen().join("").includes("setcpm"), "the code is hidden");
    assert.ok(tui.screen().slice(0, -1).join("").trim().length > 50, "the picture is there");
    assert.equal(settings.station, "all", "a station from the command line is for this once");

    tui.press("n");
    await settle(() => !app.editor.code.includes(first) && !app.radio.changing);
    tui.advance(33);
    assert.ok(!last().includes(first));
    assert.match(last(), /Deep house/);

    const slide = () => {
      for (let frame = 0; frame < 20; frame++) tui.advance(33);
    };
    tui.press("ctrl+k");
    slide();
    assert.match(tui.screen().join("\n"), /Radio stations/);
    assert.match(tui.screen().join("\n"), /Deep house +on/, "it begins at the one that plays");
    assert.ok(!tui.screen().join("").includes("setcpm"), "the code stays hidden");
    tui.type("dance");
    tui.advance(33);
    assert.match(tui.screen().join("\n"), /▌ Dance$/m, "the whole name comes before Dancehall");
    tui.press("enter");
    await settle(() => app.radio.playing?.style === "dance" && !app.radio.changing);
    slide();
    assert.equal(app.radio.playing?.style, "dance");
    assert.equal(settings.station, "dance");
    assert.doesNotMatch(tui.screen().join("\n"), /Radio stations|setcpm/, "back to the picture alone");
    tui.press("ctrl+k");
    slide();
    tui.press("escape");
    await wait(30);
    slide();
    assert.doesNotMatch(tui.screen().join("\n"), /Radio stations|setcpm/, "Escape closes it, not the picture");

    tui.press("x");
    tui.advance(33);
    assert.match(tui.screen().join("\n"), /@by turdel radio/, "any other key shows the code");
    assert.equal(app.radio.on, true, "and is not typed into it");
    tui.press("f12");
    tui.press("ctrl+c");
    assert.equal(quits, 1, "Ctrl+C leaves at once");
  } finally {
    engine.prepare = prepare;
    engine.webaudio.soundMap.set(sounds);
    app.radio.stop();
    engine.stop();
    changeSetting("station", "all");
  }
});

test("opens every drawer and closes it with Escape", async () => {
  const { tui, text, frames } = start('s("sine")');
  for (const [key, title, content] of [
    ["ctrl+p", "Commands", /Radio: play on by itself +Alt\+R/],
    ["ctrl+o", "Patterns", /night bakery/],
    ["ctrl+b", "Sounds", /sawtooth/],
    ["ctrl+g", "Reference", /Search \d+ functions/],
    ["f4", "Console", /Esc close/],
    ["ctrl+e", "Export", /To cycle +8/],
    ["f6", "Settings", /Theme/],
  ] as const) {
    tui.press(key);
    frames(15);
    assert.match(text(), new RegExp(title));
    assert.match(text(), content, title);
    tui.press("escape");
    await wait(30);
    frames(20);
    assert.doesNotMatch(text(), /Esc close/, `${title} closes`);
  }
});

test("renames, copies and trashes patterns", () => {
  const { tui, text, frames } = start('s("sine")');
  const names = () => readdirSync(join(home, "patterns")).sort();
  for (const name of names()) renameSync(join(home, "patterns", name), join(home, name));
  savePattern("tart", 's("sine")');
  tui.press("ctrl+o");
  frames(15);
  tui.type("r");
  for (let left = 0; left < 4; left++) tui.press("backspace");
  tui.type("pie");
  tui.press("enter");
  assert.deepEqual(names(), ["pie.str"]);
  tui.type("d");
  assert.deepEqual(names(), ["pie 2.str", "pie.str"]);
  tui.type("x");
  frames(1);
  assert.match(text(), /to the trash\? y \/ n/);
  tui.type("y");
  assert.equal(names().length, 1);
  assert.equal(readdirSync(join(home, "trash")).length, 1);
});

test("changes theme and explains functions", () => {
  const { tui, text, frames } = start('s("sine").lpf(300)');
  const before = tui.cell(0, 0).bg;
  tui.press("f6");
  tui.press("right");
  frames(1);
  assert.notEqual(settings.theme, "poppySeed");
  assert.notEqual(tui.cell(0, 0).bg, before);
  tui.press("left");
  tui.press("escape");
  frames(20);
  for (let right = 0; right < 11; right++) tui.press("right");
  tui.press("ctrl+k");
  frames(1);
  assert.match(text(), /low-pass/);
});

test("opens a pasted strudel.cc link and copies one", () => {
  const { app, tui, frames } = start("");
  const code = '// @title été\ns("sine")';
  tui.input(`\x1b[200~${toLink(code)}\x1b[201~`);
  assert.equal(app.editor.code, code);
  tui.press("ctrl+p");
  tui.type("copy link");
  tui.press("enter");
  frames(1);
  assert.deepEqual(tui.copied(), [toLink(code)]);
});

test("draws inline visuals under their line", async () => {
  const { app, tui, frames } = start('$: note("c e").s("sine")._pianoroll()\n$: s("sine")._scope()\n// end');
  await app.evaluate();
  frames();
  assert.ok(tui.find("// end")!.y > 6, "the visuals take rows between the lines");
});

test("fits a tiny terminal", () => {
  const { tui, frames } = start('$: s("sine*4").lpf(300).room(.5).delay(.25).gain(.5)');
  for (const [columns, rows] of [
    [40, 10],
    [12, 4],
    [1, 1],
    [220, 60],
  ]) {
    tui.resize(columns, rows);
    frames(2);
    tui.press("ctrl+p");
    frames(8);
    tui.press("escape");
    frames(8);
  }
});
