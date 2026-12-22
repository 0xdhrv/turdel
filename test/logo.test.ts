import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createTestApp } from "tui";

process.env.TURDEL_HOME = mkdtempSync(join(tmpdir(), "turdel-"));
const { createEngine } = await import("../src/engine.ts");
const { createApp } = await import("../src/app.ts");
const { captureConsole } = await import("../src/log.ts");
const { changeSetting } = await import("../src/settings.ts");
const { GONE, SEEN, logoUnit, printLogo } = await import("../src/logo.ts");

const restore = captureConsole();
const engine = await createEngine({ silent: true, bare: true });
await engine.ready;
changeSetting("backdrop", "none");
changeSetting("pixels", "half");
after(async () => {
  restore();
  await engine.close();
  setTimeout(() => process.exit(), 50);
});

function start(columns = 100, rows = 30) {
  const app = createApp({ engine, page: { name: "test", code: "// some code", kind: "example" }, quit: () => {}, splash: true });
  const tui = createTestApp({ columns, rows, view: app.view, keys: app.keys, mouse: true, fps: 60 });
  const pass = (milliseconds: number) => {
    for (let passed = 0; passed < milliseconds; passed += 16) tui.advance(16);
  };
  return { app, tui, pass, text: () => tui.screen().join("\n") };
}
const hasLogo = (text: string) => /[▀▄█]/.test(text);
const hasCode = (text: string) => text.includes("// some code");

test("begins with the logo and gives way to the code from the left", () => {
  const { app, tui, pass, text } = start();
  pass(SEEN - 200);
  assert.ok(hasLogo(text()) && !hasCode(text()));
  assert.equal(app.moving(), true);
  pass(200 + (GONE - SEEN) * 0.6);
  assert.ok(hasLogo(text()) && hasCode(text()), "both, on either side of the line");
  pass(GONE);
  assert.ok(!hasLogo(text()) && hasCode(text()));
  assert.equal(app.moving(), false);
  tui.press("ctrl+p");
  tui.type("show the logo");
  tui.press("enter");
  pass(600);
  assert.ok(hasLogo(text()) && !hasCode(text()));
});

test("is skipped by any key, and loses nothing that was typed", () => {
  for (const [press, code] of [["escape", "// some code"], ["enter", "// some code"], [" ", "// some code"], ["x", "x// some code"]]) {
    const { app, tui, pass, text } = start();
    pass(500);
    if (press.length === 1) tui.type(press);
    else tui.press(press);
    pass(32);
    assert.ok(hasCode(text()) && !hasLogo(text()), press);
    assert.equal(app.editor.code, code);
  }
  const { app, tui, pass, text } = start();
  pass(500);
  tui.input("\x1b[<35;20;5M");
  pass(32);
  assert.ok(!hasCode(text()), "moving the mouse is not a click");
  tui.input("\x1b[<0;20;5M");
  pass(32);
  assert.ok(hasCode(text()));
  assert.equal(app.editor.selected(), "");
});

test("fits the terminal, or stays away", () => {
  for (const [columns, rows] of [[39, 6], [60, 20], [78, 11], [200, 60], [320, 90]]) {
    const unit = logoUnit(columns, rows)!;
    assert.ok(unit >= 2 && unit * 39 <= columns * 2 && unit * 9 <= rows * 4, `${columns}x${rows}: ${unit}`);
  }
  assert.equal(logoUnit(38, 40), undefined);
  assert.equal(logoUnit(100, 4), undefined);
  const { pass, text } = start(30, 12);
  pass(16);
  assert.ok(hasCode(text()));
});

test("is text of the same shape with colors and without", () => {
  const plain = printLogo([0xff0000, 0x00ff00], null);
  assert.doesNotMatch(plain, /\x1b/);
  const lines = plain.trimEnd().split("\n");
  assert.equal(lines.length, 4);
  assert.ok(lines.every((line) => line.length <= 39));
  assert.match(lines[0], /^ ▄ {8,}█ +█/, "only the long letters reach the top");
  const painted = printLogo([0xff0000, 0x00ff00], (color) => `2;${color >> 16};${(color >> 8) & 255};${color & 255}`);
  assert.match(painted, /38;2;255;0;0/);
  for (const line of painted.split("\n")) assert.ok(!line.includes("\x1b") || line.endsWith("\x1b[0m") || /\x1b\[0m[^\x1b]*$/.test(line), "leaves no color behind");
  const letters = (text: string) => text.replace(/\x1b\[[\d;]*m/g, "").split("\n").map((line) => line.slice(0, 28));
  assert.deepEqual(letters(painted), letters(plain));
});
