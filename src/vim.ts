// The part of Vim people's fingers know: modes, counts, operators with motions
// and text objects, registers, search, and `:w` / `:q` as on strudel.cc, where
// writing evaluates and quitting stops.
import { type Key, matchesShortcut } from "tui";
import { type KeyContext, insertMode, plainMotions } from "./keys.ts";

export type VimMode = "normal" | "insert" | "visual" | "visual line" | "command" | "search";

export interface VimHooks {
  evaluate: () => void;
  stop: () => void;
  quit: () => void;
}

interface Span {
  from: number;
  to: number;
  linewise?: boolean;
}

export type Vim = ReturnType<typeof createVim>;

export function createVim(hooks: VimHooks) {
  let mode: VimMode = "normal";
  let keys = "";
  let prompt = "";
  let query = "";
  let anchor = 0;
  let linewise = false;
  let lastFind: { char: string; key: string } | undefined;

  const commandPattern = /^(\d*)([dcy<>]|gc)?(\d*)(.*)$/s;

  function handle(key: Key, context: KeyContext): boolean {
    if (mode === "insert") return insert(key, context);
    if (mode === "command" || mode === "search") return line(key, context);
    const { editor } = context;

    if (key.name === "escape") {
      const pending = keys !== "" || mode !== "normal";
      keys = "";
      if (mode !== "normal") editor.select(editor.state.selection.main.head);
      mode = "normal";
      return pending;
    }
    if (matchesShortcut(key, "ctrl+r")) return editor.run(editor.commands.redo) || true;
    if (matchesShortcut(key, "ctrl+d") || matchesShortcut(key, "ctrl+u")) {
      context.vertical(((key.text || key.base) === "d" ? 1 : -1) * Math.ceil(context.page / 2), mode !== "normal");
      return true;
    }
    if (key.name !== "char" || key.ctrl || key.alt) {
      if (key.name === "paste") return insertMode(key, context);
      if (key.name === "enter") return go(context, "j");
      if (key.name === "backspace") return go(context, "h");
      return plainMotions(mode === "normal" ? key : { ...key, shift: true }, context);
    }
    keys += key.text;
    return go(context, keys);
  }

  function insert(key: Key, context: KeyContext): boolean {
    if (key.name !== "escape") return insertMode(key, context);
    const { editor } = context;
    const { head } = editor.state.selection.main;
    editor.select(head > editor.state.doc.lineAt(head).from ? head - 1 : head);
    mode = "normal";
    return true;
  }

  function line(key: Key, context: KeyContext): boolean {
    if (key.name === "escape" || (key.name === "backspace" && !prompt)) mode = "normal";
    else if (key.name === "backspace") prompt = prompt.slice(0, -1);
    else if (key.name === "char" && !key.ctrl && !key.alt) prompt += key.text;
    else if (key.name === "enter") {
      const { editor } = context;
      if (mode === "search") {
        query = prompt;
        if (editor.find(query)) editor.select(editor.state.selection.main.from);
      } else if (/^\d+$/.test(prompt)) {
        editor.select(editor.state.doc.line(Math.max(1, Math.min(editor.state.doc.lines, Number(prompt)))).from);
      } else {
        if (/^(w|write|wq|x)$/.test(prompt)) hooks.evaluate();
        if (/^(q|quit)$/.test(prompt)) hooks.stop();
        if (/^(qa|qa!|q!|wq|x)$/.test(prompt)) hooks.quit();
      }
      mode = "normal";
    }
    return true;
  }

  /** Runs what has been typed so far, or waits for the rest. */
  function go(context: KeyContext, typed: string): boolean {
    const { editor } = context;
    const { state } = editor;
    const { head } = state.selection.main;
    const doc = state.doc.toString();
    const at = state.doc.lineAt(head);
    const visual = mode === "visual" || mode === "visual line";
    const done = () => {
      keys = "";
      return true;
    };

    // A leading 0 is a motion, not a count.
    const zero = /^0/.test(typed);
    const [, before, operator, between, rest] = zero ? ["", "", undefined, "", typed] : typed.match(commandPattern)!;
    const count = Math.max(1, Number(before || 1) * Number((between !== "0" && between) || 1));
    const counted = Boolean(before || (between && between !== "0"));
    const tail = between === "0" ? "0" : rest;

    const enter = (position: number) => {
      editor.select(position);
      mode = "insert";
      return done();
    };

    if (visual) {
      const range = state.selection.main;
      const span: Span =
        mode === "visual line"
          ? { from: state.doc.lineAt(range.from).from, to: state.doc.lineAt(range.to).to, linewise: true }
          : { from: range.from, to: Math.min(doc.length, range.to + (range.head >= range.anchor ? 1 : 0)) };
      const action = typed.match(/^(gc|[dxcsy<>~])$/)?.[1];
      if (action) {
        mode = "normal";
        apply(context, { x: "d", s: "c" }[action] ?? action, span);
        return done();
      }
      if (typed === "g") return true;
      if (typed === "v" || typed === "V") {
        mode = typed === "v" ? "visual" : "visual line";
        return done();
      }
    }

    if (!operator && !visual) {
      const repeat = (action: () => void) => {
        for (let index = 0; index < count; index++) action();
        return done();
      };
      switch (tail) {
        case "i":
          return enter(head);
        case "a":
          return enter(Math.min(at.to, head + 1));
        case "I":
          return enter(at.from + at.text.match(/^\s*/)![0].length);
        case "A":
          return enter(at.to);
        case "o":
          editor.select(at.to);
          editor.run(editor.commands.insertNewlineAndIndent);
          mode = "insert";
          return done();
        case "O": {
          const indent = at.text.match(/^\s*/)![0];
          editor.replace(at.from, at.from, `${indent}\n`, at.from + indent.length);
          mode = "insert";
          return done();
        }
        case "x":
          apply(context, "d", { from: head, to: Math.min(at.to, head + count) });
          return done();
        case "X":
          apply(context, "d", { from: Math.max(at.from, head - count), to: head });
          return done();
        case "s":
          apply(context, "c", { from: head, to: Math.min(at.to, head + count) });
          return done();
        case "D":
        case "C":
          apply(context, tail === "D" ? "d" : "c", { from: head, to: at.to });
          return done();
        case "Y":
          apply(context, "y", { from: at.from, to: at.to, linewise: true });
          return done();
        case "u":
          return repeat(() => editor.run(editor.commands.undo));
        case "J":
          return repeat(() => {
            const current = editor.state.doc.lineAt(editor.state.selection.main.head);
            if (current.number === editor.state.doc.lines) return;
            const next = editor.state.doc.line(current.number + 1);
            editor.replace(current.to, next.from + next.text.match(/^\s*/)![0].length, " ", current.to);
          });
        case "p":
        case "P":
          return repeat(() => put(context, tail === "p"));
        case "v":
        case "V":
          mode = tail === "v" ? "visual" : "visual line";
          anchor = head;
          return done();
        case ":":
        case "/":
          mode = tail === ":" ? "command" : "search";
          prompt = "";
          return done();
        case "~": {
          const char = doc[head] ?? "";
          const swapped = char === char.toLowerCase() ? char.toUpperCase() : char.toLowerCase();
          if (head < at.to) editor.replace(head, head + 1, swapped, Math.min(at.to, head + 1));
          return done();
        }
      }
      if (/^r./s.test(tail)) {
        if (head < at.to) editor.replace(head, head + 1, tail[1], head);
        return done();
      }
      if (tail === "r") return true;
    }

    if (operator) {
      // dd, yy, cc, >>, gcc: the operator doubled means whole lines.
      if (tail === operator.at(-1)) {
        const last = state.doc.line(Math.min(state.doc.lines, at.number + count - 1));
        apply(context, operator, { from: at.from, to: last.to, linewise: true });
        return done();
      }
      const object = tail.match(/^([ia])(.)$/s);
      if (object) {
        const span = textObject(doc, head, object[1] === "a", object[2]);
        if (span) apply(context, operator, span);
        return done();
      }
      if (/^[ia]$/.test(tail)) return true;
    }

    if (tail === "" || tail === "g" || /^[fFtT]$/.test(tail)) return true;
    const target = motion(context, tail, count, counted, operator);
    if (!target) return done();
    if (operator) {
      const from = Math.min(head, target.at);
      let to = Math.max(head, target.at);
      if (target.linewise) apply(context, operator, { from: state.doc.lineAt(from).from, to: state.doc.lineAt(to).to, linewise: true });
      else {
        if (target.inclusive) to = Math.min(doc.length, to + 1);
        apply(context, operator, { from, to });
      }
    } else if (visual) {
      editor.select(state.selection.main.anchor ?? anchor, target.at);
    } else {
      const landing = state.doc.lineAt(target.at);
      editor.select(Math.max(landing.from, Math.min(target.at, Math.max(landing.from, landing.to - 1))));
    }
    return done();
  }

  function motion(context: KeyContext, typed: string, count: number, counted: boolean, operator?: string): { at: number; linewise?: boolean; inclusive?: boolean } | undefined {
    const { editor } = context;
    const { state } = editor;
    const { head } = state.selection.main;
    const doc = state.doc.toString();
    const at = state.doc.lineAt(head);
    const steps = (move: (position: number) => number) => {
      let position = head;
      for (let index = 0; index < count; index++) position = move(position);
      return position;
    };
    const line = (number: number) => {
      const next = state.doc.line(Math.max(1, Math.min(state.doc.lines, number)));
      return { at: Math.min(next.to, next.from + head - at.from), linewise: true };
    };
    const group = (char: string | undefined) => (char === undefined || /\s/.test(char) ? 0 : /\w/.test(char) ? 1 : 2);
    const nextWord = (position: number) => {
      const start = group(doc[position]);
      while (position < doc.length && start && group(doc[position]) === start) position++;
      while (position < doc.length && !group(doc[position])) position++;
      return position;
    };
    const wordEnd = (position: number) => {
      position++;
      while (position < doc.length && !group(doc[position])) position++;
      while (position + 1 < doc.length && group(doc[position + 1]) === group(doc[position])) position++;
      return Math.min(position, doc.length);
    };
    const seek = (key: string, char: string) => {
      const forward = key === "f" || key === "t";
      let position = head;
      for (let index = 0; index < count; index++) {
        const found = forward ? doc.indexOf(char, position + 1 + (key === "t" && index === 0 && doc[position + 1] === char ? 1 : 0)) : doc.lastIndexOf(char, position - 1);
        if (found < at.from || found >= at.to) return undefined;
        position = found;
      }
      return { at: key === "t" ? position - 1 : key === "T" ? position + 1 : position, inclusive: forward };
    };

    switch (typed) {
      case "h":
        return { at: Math.max(at.from, head - count) };
      case "l":
      case " ":
        return { at: Math.min(at.to, head + count) };
      case "j":
        return line(at.number + count);
      case "k":
        return line(at.number - count);
      case "w":
      case "W":
        // `cw` leaves the space after the word alone.
        return operator === "c" ? { at: wordEnd(head - 1), inclusive: true } : { at: steps(nextWord) };
      case "b":
      case "B":
        return { at: steps((position) => editor.moves.wordLeft(position, state.selection.main)) };
      case "e":
      case "E":
        return { at: steps(wordEnd), inclusive: true };
      case "0":
        return { at: at.from };
      case "^":
      case "_":
        return { at: at.from + at.text.match(/^\s*/)![0].length };
      case "$":
        return { at: at.to };
      case "gg":
        return { ...line(counted ? count : 1), at: state.doc.line(counted ? Math.min(count, state.doc.lines) : 1).from };
      case "G":
        return { at: state.doc.line(counted ? Math.min(count, state.doc.lines) : state.doc.lines).from, linewise: true };
      case "{":
      case "}": {
        const blank = typed === "}" ? doc.slice(head + 1).search(/\n[ \t]*\n/) : doc.slice(0, Math.max(0, head - 1)).search(/\n[ \t]*\n(?![\s\S]*\n[ \t]*\n)/);
        return { at: blank < 0 ? (typed === "}" ? doc.length : 0) : typed === "}" ? head + 2 + blank : blank + 1 };
      }
      case "%": {
        const pair = editor.brackets();
        if (!pair.length) return undefined;
        const [first, second] = pair;
        return { at: head === first || head === first + 1 ? second : first, inclusive: true };
      }
      case "n":
      case "N": {
        const lower = doc.toLowerCase();
        const needle = query.toLowerCase();
        if (!needle) return undefined;
        const found = typed === "n" ? lower.indexOf(needle, head + 1) : lower.lastIndexOf(needle, head - 1);
        const wrapped = found >= 0 ? found : typed === "n" ? lower.indexOf(needle) : lower.lastIndexOf(needle);
        return wrapped < 0 ? undefined : { at: wrapped };
      }
      case "*":
        query = editor.wordAt().text;
        return motion(context, "n", count, counted, operator);
      case ";":
        return lastFind && seek(lastFind.key, lastFind.char);
    }
    const find = typed.match(/^([fFtT])(.)$/s);
    if (!find) return undefined;
    lastFind = { key: find[1], char: find[2] };
    return seek(find[1], find[2]);
  }

  function apply(context: KeyContext, operator: string, span: Span): void {
    const { editor, copy } = context;
    const { state } = editor;
    const text = state.sliceDoc(span.from, span.to);
    if (operator === ">" || operator === "<" || operator === "gc") {
      editor.select(span.from, span.to);
      editor.run(operator === "gc" ? editor.commands.toggleLineComment : operator === ">" ? editor.commands.indentMore : editor.commands.indentLess);
      editor.select(Math.min(span.from, editor.state.doc.length));
      return;
    }
    linewise = span.linewise ?? false;
    editor.register = text;
    copy(text);
    if (operator === "y") {
      editor.select(span.from);
      return;
    }
    if (operator === "c") {
      const indent = span.linewise ? text.match(/^\s*/)![0] : "";
      editor.replace(span.from, span.to, indent);
      mode = "insert";
      return;
    }
    let { from, to } = span;
    if (span.linewise) {
      if (to < state.doc.length) to++;
      else if (from > 0) from--;
    }
    editor.replace(from, to, "", span.linewise ? Math.min(span.from, state.doc.length - (to - from)) : from);
  }

  function put({ editor }: KeyContext, after: boolean): void {
    const { state, register } = editor;
    const { head } = state.selection.main;
    const at = state.doc.lineAt(head);
    if (linewise) {
      if (after) editor.replace(at.to, at.to, `\n${register}`, at.to + 1);
      else editor.replace(at.from, at.from, `${register}\n`, at.from);
    } else {
      const position = after ? Math.min(at.to, head + 1) : head;
      editor.replace(position, position, register, Math.max(position, position + register.length - 1));
    }
  }

  return {
    handle,
    reset() {
      mode = "normal";
      keys = "";
    },
    get mode() {
      return mode;
    },
    /** What to show in the status line: a prompt being typed, or keys pending. */
    get status() {
      if (mode === "command") return `:${prompt}`;
      if (mode === "search") return `/${prompt}`;
      return keys ? `${mode} ${keys}` : mode;
    },
  };
}

/** Finds `iw`, `a"`, `i(` and their kin around a position. */
function textObject(doc: string, head: number, around: boolean, object: string): Span | undefined {
  if (object === "w") {
    const word = (index: number) => /\w/.test(doc[index] ?? "");
    const same = word(head) ? word : (index: number) => index < doc.length && !word(index) && !/\s/.test(doc[index]);
    let from = head;
    let to = head;
    while (from > 0 && same(from - 1)) from--;
    while (same(to)) to++;
    if (around) while (doc[to] === " ") to++;
    return { from, to };
  }
  if (`"'\``.includes(object)) {
    const start = object === "`" ? 0 : doc.lastIndexOf("\n", head - 1) + 1;
    const newline = doc.indexOf("\n", head);
    const end = object === "`" || newline < 0 ? doc.length : newline;
    let from = -1;
    for (let index = start; index < end; index++) {
      if (doc[index] !== object) continue;
      if (from < 0) from = index;
      else if (index >= head) return around ? { from, to: index + 1 } : { from: from + 1, to: index };
      else from = -1;
    }
    return undefined;
  }
  const pair = ["()b", "[]", "{}B", "<>"].find((each) => each.includes(object));
  if (!pair) return undefined;
  let depth = 0;
  for (let from = doc[head] === pair[1] ? head - 1 : head; from >= 0; from--) {
    if (doc[from] === pair[1]) depth++;
    if (doc[from] !== pair[0] || depth-- > 0) continue;
    depth = 0;
    for (let to = from + 1; to < doc.length; to++) {
      if (doc[to] === pair[0]) depth++;
      if (doc[to] !== pair[1] || depth-- > 0) continue;
      return around ? { from, to: to + 1 } : { from: from + 1, to };
    }
    return undefined;
  }
  return undefined;
}
