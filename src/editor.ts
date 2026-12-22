// The text being edited. The model is CodeMirror's, the editor strudel.cc uses,
// running without a browser: history, indentation, brackets, comments and the
// way highlights follow the code while it is edited all behave the same.
import { closeBrackets, deleteBracketPair, insertBracket } from "@codemirror/autocomplete";
import * as commands from "@codemirror/commands";
import { javascript, javascriptLanguage } from "@codemirror/lang-javascript";
import { ensureSyntaxTree, indentUnit, matchBrackets } from "@codemirror/language";
import { SearchCursor, selectNextOccurrence } from "@codemirror/search";
import { EditorSelection, EditorState, type SelectionRange, type Transaction, type TransactionSpec, findClusterBreak } from "@codemirror/state";
import { type Tag, highlightTree, tagHighlighter, tags } from "@lezer/highlight";
import type { Evaluation, SliderSpec, WidgetSpec } from "./engine.ts";
import type { Theme } from "./theme.ts";
import { mix, parseColor } from "./theme.ts";

export interface Location {
  from: number;
  to: number;
  /** Where it was when evaluated, which is how events name it. */
  id: string;
}

type StateCommand = (target: { state: EditorState; dispatch: (tr: Transaction) => void }) => boolean;
type Move = (head: number, range: SelectionRange) => number;

export type Editor = ReturnType<typeof createEditor>;

const BRACKETS = ["(", "[", "{", "'", '"', "<"];
const extensions = [
  commands.history(),
  javascript(),
  javascriptLanguage.data.of({ closeBrackets: { brackets: BRACKETS } }),
  closeBrackets(),
  indentUnit.of("  "),
  EditorState.allowMultipleSelections.of(true),
];

export function createEditor(initial = "") {
  let state = EditorState.create({ doc: initial, extensions });
  let locations: Location[] = [];
  let sliders: SliderSpec[] = [];
  let widgets: WidgetSpec[] = [];
  let register = "";
  let revision = 0;
  /** Set when the cursor moved, so the view goes to it once: at once after typing, gliding otherwise. */
  let reveal: "jump" | "glide" | undefined = "jump";
  let text: string | undefined;

  function dispatch(change: Transaction | TransactionSpec): void {
    const tr = "startState" in change ? (change as Transaction) : state.update(change as TransactionSpec);
    if (tr.docChanged) {
      const { changes } = tr;
      const follow = <T extends { from: number; to: number }>(item: T): T => ({ ...item, from: changes.mapPos(item.from, 1), to: changes.mapPos(item.to, -1) });
      locations = locations.map(follow).filter((item) => item.to > item.from);
      sliders = sliders.map((item) => ({ ...item, from: changes.mapPos(item.from, -1), to: changes.mapPos(item.to, 1) })).filter((item) => item.to > item.from);
      widgets = widgets.map((item) => ({ ...item, to: changes.mapPos(item.to, -1) }));
      revision++;
      text = undefined;
    }
    state = tr.state;
    reveal = tr.docChanged ? "jump" : (reveal ?? "glide");
  }

  /** Changes code that the cursor has nothing to do with, so the view stays where it is. */
  function amend(from: number, to: number, insert: string, userEvent = "input"): void {
    const before = reveal;
    dispatch({ changes: { from, to, insert }, userEvent });
    reveal = before;
  }

  const run = (command: StateCommand | ((view: any) => boolean)): boolean => command({ state, dispatch } as any);

  // --- motion ----------------------------------------------------------------

  const lineAt = (at: number) => state.doc.lineAt(at);
  const kind = (char: string) => (/\s/.test(char) ? 0 : /[\w$]/.test(char) ? 1 : 2);

  const left: Move = (head) => {
    const line = lineAt(head);
    return head === line.from ? Math.max(0, head - 1) : line.from + findClusterBreak(line.text, head - line.from, false);
  };
  const right: Move = (head) => {
    const line = lineAt(head);
    return head === line.to ? Math.min(state.doc.length, head + 1) : line.from + findClusterBreak(line.text, head - line.from, true);
  };
  const wordLeft: Move = (head) => {
    const text = state.doc.sliceString(0, head);
    let at = head;
    while (at > 0 && kind(text[at - 1]) === 0) at--;
    const group = at > 0 ? kind(text[at - 1]) : 0;
    while (at > 0 && kind(text[at - 1]) === group && group) at--;
    return at;
  };
  const wordRight: Move = (head) => {
    const text = state.doc.sliceString(head);
    let at = 0;
    while (at < text.length && kind(text[at]) === 0) at++;
    const group = at < text.length ? kind(text[at]) : 0;
    while (at < text.length && kind(text[at]) === group && group) at++;
    return head + at;
  };
  /** The first character of the line, or its very start when already there. */
  const lineStart: Move = (head) => {
    const line = lineAt(head);
    const text = line.from + (line.text.match(/^\s*/)?.[0].length ?? 0);
    return head === text ? line.from : text;
  };
  const lineEnd: Move = (head) => lineAt(head).to;

  function move(by: Move, extend = false): void {
    const ranges = state.selection.ranges.map((range) => {
      if (!extend && !range.empty && (by === left || by === right)) return EditorSelection.cursor(by === left ? range.from : range.to);
      const head = by(range.head, range);
      return extend ? EditorSelection.range(range.anchor, head) : EditorSelection.cursor(head);
    });
    dispatch({ selection: EditorSelection.create(ranges, state.selection.mainIndex) });
  }

  function select(anchor: number, head = anchor): void {
    const clamp = (at: number) => Math.max(0, Math.min(state.doc.length, at));
    dispatch({ selection: EditorSelection.single(clamp(anchor), clamp(head)) });
  }

  const addCursor = (at: number) => dispatch({ selection: state.selection.addRange(EditorSelection.cursor(at)) });

  // --- editing ---------------------------------------------------------------

  function insert(text: string): void {
    dispatch(state.update(state.replaceSelection(text), { userEvent: "input" }));
  }

  /** Types a character, closing brackets and quotes when asked to. */
  function type(text: string, close: boolean): void {
    const tr = close ? insertBracket(state, text) : null;
    if (tr) dispatch(tr);
    // Joined so that undo takes back a run of typing, not one letter.
    else dispatch(state.update(state.replaceSelection(text), { userEvent: "input.type" }));
  }

  function replace(from: number, to: number, text: string, cursor = from + text.length): void {
    dispatch({ changes: { from, to, insert: text }, selection: { anchor: cursor }, userEvent: "input" });
  }

  const selected = () =>
    state.selection.ranges
      .filter((range) => !range.empty)
      .map((range) => state.sliceDoc(range.from, range.to))
      .join("\n");

  function removeLines(): void {
    const changes = state.changes(
      state.selection.ranges.map((range) => {
        const from = lineAt(range.from).from;
        const to = lineAt(range.to).to;
        return to < state.doc.length ? { from, to: to + 1 } : { from: Math.max(0, from - 1), to };
      }),
    );
    dispatch({ changes, selection: state.selection.map(changes), userEvent: "delete.line" });
  }

  /** Jumps to the next or previous `$`, the start of a pattern. */
  function jump(character: string, direction: 1 | -1): boolean {
    const found: number[] = [];
    for (const match of new SearchCursor(state.doc, character)) found.push(match.from);
    if (!found.length) return false;
    const { head } = state.selection.main;
    select(direction > 0 ? (found.find((at) => at > head) ?? found[0]) : (found.findLast((at) => at < head) ?? found.at(-1)!));
    return true;
  }

  function find(query: string, direction: 1 | -1 = 1, from = state.selection.main.to): boolean {
    if (!query) return false;
    const text = state.doc.toString().toLowerCase();
    const needle = query.toLowerCase();
    const at =
      direction > 0
        ? [text.indexOf(needle, from), text.indexOf(needle)].find((index) => index >= 0)
        : [from > needle.length ? text.lastIndexOf(needle, state.selection.main.from - 1) : -1, text.lastIndexOf(needle)].find((index) => index >= 0);
    if (at === undefined) return false;
    select(at, at + needle.length);
    return true;
  }

  // --- numbers and sliders ---------------------------------------------------

  const decimals = (step: number) => Math.max(0, Math.min(4, Math.ceil(-Math.log10(step) - 1e-9)));

  function setSlider(slider: SliderSpec, fraction: number): number {
    const step = slider.step ?? (slider.max - slider.min) / 1000;
    const raw = slider.min + (slider.max - slider.min) * Math.max(0, Math.min(1, fraction));
    const value = Math.min(slider.max, slider.min + Math.round((raw - slider.min) / step) * step);
    const text = String(Number(value.toFixed(decimals(step))));
    if (text !== state.sliceDoc(slider.from, slider.to)) amend(slider.from, slider.to, text, "input.slider");
    return Number(text);
  }

  const sliderAt = (at: number) => sliders.find((slider) => at >= slider.from && at <= slider.to);

  /** Steps the number under the cursor up or down in its last decimal place. */
  function nudge(direction: 1 | -1): SliderSpec | boolean {
    const { head } = state.selection.main;
    const slider = sliderAt(head);
    if (slider) {
      const value = Number(state.sliceDoc(slider.from, slider.to));
      const span = slider.max - slider.min;
      setSlider(slider, (value - slider.min + direction * (slider.step ?? span / 50)) / span);
      return sliderAt(slider.from) ?? true;
    }
    const line = lineAt(head);
    for (const match of line.text.matchAll(/(?<![\w.])-?(\d*\.\d+|\d+)/g)) {
      const from = line.from + match.index;
      const to = from + match[0].length;
      if (head < from || head > to) continue;
      const places = match[0].split(".")[1]?.length ?? 0;
      let text = (Number(match[0]) + direction / 10 ** places).toFixed(places);
      if (/^-?\./.test(match[0])) text = text.replace(/^(-?)0\./, "$1.");
      replace(from, to, text, Math.min(head, from + text.length));
      return true;
    }
    return false;
  }

  // --- color -----------------------------------------------------------------

  let painted: { theme: Theme; revision: number; colors: Int32Array; italics: Uint8Array } | undefined;
  const highlighters = new Map<string, ReturnType<typeof tagHighlighter>>();

  function highlighter(theme: Theme) {
    let result = highlighters.get(theme.id);
    if (!result) {
      const specs = theme.styles.flatMap((style) =>
        style.color
          ? style.tags.flatMap((name) => {
              const tag = parseTag(name);
              return tag ? [{ tag, class: `${parseColor(style.color!).rgb} ${style.fontStyle === "italic" ? 1 : 0}` }] : [];
            })
          : [],
      );
      result = tagHighlighter(specs);
      highlighters.set(theme.id, result);
    }
    return result;
  }

  /** The color of every character. */
  function colors(theme: Theme) {
    if (painted?.theme === theme && painted.revision === revision) return painted;
    const text = state.doc.toString();
    const result = new Int32Array(text.length).fill(theme.fg);
    const italics = new Uint8Array(text.length);
    const tree = ensureSyntaxTree(state, text.length, 30);
    if (tree) {
      highlightTree(tree, highlighter(theme), (from, to, classes) => {
        // Later classes are more specific, so the last pair wins.
        const [color, italic] = classes.split(" ").slice(-2).map(Number);
        result.fill(color, from, to);
        italics.fill(italic, from, to);
      });
      // Let the structure of mini-notation recede behind its notes and sounds.
      tree.iterate({
        enter(node) {
          if ((node.name !== "String" && node.name !== "TemplateString") || text[node.from] === "'") return;
          for (let at = node.from; at < node.to; at++) {
            if (/[[\]<>{}()"`*!@?~|,]/.test(text[at])) result[at] = mix(result[at], theme.bg, 0.38);
          }
        },
      });
    }
    painted = { theme, revision, colors: result, italics };
    return painted;
  }

  function brackets(): number[] {
    const { main } = state.selection;
    if (!main.empty) return [];
    const match = matchBrackets(state, main.head, -1) ?? matchBrackets(state, main.head, 1);
    return match?.end ? [match.start.from, match.end.from] : [];
  }

  /** The identifier under a position, for help and completion. */
  function wordAt(at = state.selection.main.head): { from: number; to: number; text: string } {
    const line = lineAt(at);
    let from = at - line.from;
    let to = from;
    while (from > 0 && /\w/.test(line.text[from - 1])) from--;
    while (to < line.length && /\w/.test(line.text[to])) to++;
    return { from: line.from + from, to: line.from + to, text: line.text.slice(from, to) };
  }

  /** What kind of syntax a position is in: `String`, `LineComment` and so on. */
  const syntaxAt = (at: number): string => ensureSyntaxTree(state, at, 20)?.resolveInner(at, -1).name ?? "";

  return {
    dispatch,
    syntaxAt,
    run,
    move,
    select,
    addCursor,
    insert,
    type,
    replace,
    amend,
    removeLines,
    jump,
    find,
    nudge,
    setSlider,
    sliderAt,
    selected,
    colors,
    brackets,
    wordAt,
    moves: { left, right, wordLeft, wordRight, lineStart, lineEnd, start: () => 0, end: () => state.doc.length } as Record<string, Move>,
    commands: {
      ...commands,
      selectNextOccurrence,
      backspace: ((target: any) => deleteBracketPair(target) || commands.deleteCharBackward(target)) as StateCommand,
    },
    /** Opens other code, with a history of its own. */
    load(code: string): void {
      state = EditorState.create({ doc: code, extensions });
      text = undefined;
      locations = [];
      sliders = [];
      widgets = [];
      revision++;
      reveal = "jump";
    },
    /** Takes over what an evaluation found in the code. */
    adopt(evaluation: Evaluation): void {
      if (evaluation.code !== state.doc.toString()) return;
      locations = evaluation.locations.map(([from, to]) => ({ from, to, id: `${from}:${to}` }));
      sliders = evaluation.sliders;
      widgets = evaluation.widgets;
      revision++;
    },
    revealed(): typeof reveal {
      const was = reveal;
      reveal = undefined;
      return was;
    },
    /** The named parts of the code at its top level: `$:`, `bass:` and the like. */
    labels(): { from: number; to: number; end: number }[] {
      const tree = ensureSyntaxTree(state, state.doc.length, 50);
      if (!tree) return [];
      return tree.topNode.getChildren("LabeledStatement").flatMap((node) => {
        const label = node.getChild("Label");
        return label ? [{ from: label.from, to: label.to, end: node.to }] : [];
      });
    },
    get state() {
      return state;
    },
    get code() {
      return (text ??= state.doc.toString());
    },
    get revision() {
      return revision;
    },
    get locations() {
      return locations;
    },
    get sliders() {
      return sliders;
    },
    get widgets() {
      return widgets;
    },
    get register() {
      return register;
    },
    set register(text: string) {
      register = text;
    },
  };
}

/** Reads a tag back from how it prints, such as `special(variableName)`. */
function parseTag(name: string): Tag | undefined {
  const nested = name.match(/^(\w+)\((.*)\)$/);
  if (!nested) return (tags as any)[name];
  const inner = parseTag(nested[2]);
  return inner && (tags as any)[nested[1]]?.(inner);
}
