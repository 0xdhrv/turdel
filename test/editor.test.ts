import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createKeyReader } from "tui";
import { createEditor } from "../src/editor.ts";
import { edit } from "../src/keys.ts";
import { settings } from "../src/settings.ts";
import { contrast, loadTheme, themeNames } from "../src/theme.ts";
import { createVim } from "../src/vim.ts";

settings.keybindings = "default";
settings.bracketClosing = true;

function harness(code: string, vim?: ReturnType<typeof createVim>) {
  const editor = createEditor(code);
  const context = { editor, copy: () => {}, vertical: () => {}, page: 20 };
  const reader = createKeyReader({ escapeDelay: 0 });
  const press = (input: string) => {
    for (const part of vim ? input.split(/(?=\x1b)|(?<=\x1b)/) : [input]) for (const key of reader.read(part)) vim ? vim.handle(key, context) : edit(key, context);
  };
  return { editor, press };
}

test("closes brackets and quotes, and types over them", () => {
  const { editor, press } = harness("");
  press('s("bd");');
  assert.equal(editor.code, 's("bd");');
});

test("undoes, comments and indents like strudel.cc", () => {
  const { editor, press } = harness('s("bd")');
  press("\x1f");
  assert.equal(editor.code, '// s("bd")');
  press("\x1a");
  assert.equal(editor.code, 's("bd")');
});

test("highlight locations follow the code while it is edited", () => {
  const { editor } = harness('s("bd hh")');
  editor.adopt({ code: editor.code, locations: [[3, 5], [6, 8]], widgets: [], sliders: [] });
  editor.replace(0, 0, "// hello\n");
  assert.deepEqual(editor.locations.map(({ from, id }) => [from, id]), [[12, "3:5"], [15, "6:8"]]);
});

test("a slider rewrites its number in place, to its step", () => {
  const { editor } = harness("gain(slider(0.5, 0, 1, .05))");
  editor.adopt({ code: editor.code, locations: [], widgets: [], sliders: [{ id: "slider_12", from: 12, to: 15, value: "0.5", min: 0, max: 1, step: 0.05 }] });
  assert.equal(editor.setSlider(editor.sliders[0], 0.7213), 0.7);
  assert.equal(editor.code, "gain(slider(0.7, 0, 1, .05))");
  editor.setSlider(editor.sliders[0], 0.25);
  assert.equal(editor.code, "gain(slider(0.25, 0, 1, .05))");
});

test("nudges a number in its own precision", () => {
  const { editor } = harness("lpf(.25)");
  editor.select(5);
  editor.nudge(1);
  assert.equal(editor.code, "lpf(.26)");
});

test("every theme loads and colors code", () => {
  const { editor } = harness('$: s("bd*2") // drums');
  for (const name of themeNames()) {
    const theme = loadTheme(name);
    assert.ok(new Set(editor.colors(theme).colors).size > 1 || /Text|bbedit|screen|algoboy|terminal|teletext/i.test(name), name);
  }
});

test("our own themes can be read, and their sounds told apart", () => {
  const names = Object.keys(JSON.parse(readFileSync(new URL("../data/bakery.json", import.meta.url), "utf8")));
  for (const name of names) {
    const { bg, fg, muted, accent, fillings } = loadTheme(name);
    assert.ok(contrast(fg, bg) >= 7, `${name}: text`);
    assert.ok(contrast(muted, bg) >= 3.5, `${name}: muted`);
    assert.ok(contrast(accent, bg) >= 3, `${name}: accent`);
    fillings.forEach((color, index) => {
      assert.ok(contrast(color, bg) >= 3, `${name}: filling ${index} on the page`);
      for (const other of fillings.slice(index + 1)) {
        const apart = [16, 8, 0].reduce((sum, shift) => sum + Math.abs(((color >> shift) & 255) - ((other >> shift) & 255)), 0);
        assert.ok(apart > 60, `${name}: filling ${index} is too close to another`);
      }
    });
  }
});

for (const [name, start, keys, expected] of [
  ["dw", "one two three", "dw", "two three"],
  ["d2w", "one two three", "d2w", "three"],
  ["ci quote", 's("bd hh")', 'fbci"cp\x1b', 's("cp")'],
  ["di paren", "gain(slider(1))", "fgfsdi(", "gain()"],
  ["dd and p", "a\nb\nc", "ddp", "b\na\nc"],
  ["yyP", "a\nb", "jyyP", "a\nb\nb"],
  ["cw", "one two", "cwsix\x1b", "six two"],
  ["dollar", "one two", "wD", "one "],
  ["visual", "abcdef", "lvld", "adef"],
  ["visual line", "a\nb\nc", "Vjd", "c"],
  ["comment", "a\nb", "gcc", "// a\nb"],
  ["o", "f(\n  a\n)", "job\x1b", "f(\n  a\n  b\n)"],
  ["undo", "abc", "xxu", "bc"],
  ["replace", "abc", "lrz", "azc"],
  ["count", "abcdef", "3x", "def"],
  ["zero", "abc", "$0x", "bc"],
  ["G", "a\nb\nc", "Gdd", "a\nb"],
] as const) {
  test(`vim ${name}`, () => {
    const { editor, press } = harness(start, createVim({ evaluate() {}, stop() {}, quit() {} }));
    press(keys);
    assert.equal(editor.code, expected);
  });
}
