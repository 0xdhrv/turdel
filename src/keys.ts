// What keys do to the text. Each keymap returns true when it took the key.
import { type Key, matchesShortcut } from "tui";
import type { Editor } from "./editor.ts";
import { settings } from "./settings.ts";

export interface KeyContext {
  editor: Editor;
  copy: (text: string) => void;
  /** Moves the cursor by drawn rows, which only the view knows. */
  vertical: (rows: number, extend: boolean) => void;
  page: number;
}

const wordKeys: [string[], string][] = [
  [["left"], "left"],
  [["right"], "right"],
  [["alt+left", "ctrl+left", "alt+b"], "wordLeft"],
  [["alt+right", "ctrl+right", "alt+f"], "wordRight"],
  [["home"], "lineStart"],
  [["end"], "lineEnd"],
  [["ctrl+home"], "start"],
  [["ctrl+end"], "end"],
];

function motions(key: Key, { editor, vertical, page }: KeyContext): boolean {
  const plain = { ...key, shift: false };
  for (const [shortcuts, move] of wordKeys) {
    if (!shortcuts.some((shortcut) => matchesShortcut(plain, shortcut))) continue;
    editor.move(editor.moves[move], key.shift);
    return true;
  }
  if (key.ctrl || key.alt) return false;
  if (key.name === "up" || key.name === "down") vertical(key.name === "up" ? -1 : 1, key.shift);
  else if (key.name === "pageup" || key.name === "pagedown") vertical(key.name === "pageup" ? -page : page, key.shift);
  else return false;
  return true;
}

export function copySelection({ editor, copy }: KeyContext, cut = false): boolean {
  const text = editor.selected();
  if (!text) return false;
  editor.register = text;
  copy(text);
  if (cut) editor.insert("");
  return true;
}

const editing: Record<string, (context: KeyContext) => unknown> = {
  "ctrl+z": ({ editor }) => editor.run(editor.commands.undo),
  "ctrl+shift+z": ({ editor }) => editor.run(editor.commands.redo),
  "ctrl+y": ({ editor }) => editor.run(editor.commands.redo),
  "ctrl+/": ({ editor }) => editor.run(editor.commands.toggleComment),
  "ctrl+x": (context) => copySelection(context, true),
  "ctrl+v": ({ editor }) => editor.insert(editor.register),
  "ctrl+a": ({ editor }) => editor.select(0, editor.state.doc.length),
  "ctrl+l": ({ editor }) => editor.run(editor.commands.selectLine),
  "ctrl+d": ({ editor }) => settings.multiCursor && editor.run(editor.commands.selectNextOccurrence),
  "ctrl+shift+k": ({ editor }) => editor.removeLines(),
  "ctrl+w": ({ editor }) => editor.run(editor.commands.deleteGroupBackward),
  "ctrl+u": ({ editor }) => editor.run(editor.commands.deleteToLineStart),
  "ctrl+backspace": ({ editor }) => editor.run(editor.commands.deleteGroupBackward),
  "alt+backspace": ({ editor }) => editor.run(editor.commands.deleteGroupBackward),
  "alt+delete": ({ editor }) => editor.run(editor.commands.deleteGroupForward),
  "alt+d": ({ editor }) => editor.run(editor.commands.deleteGroupForward),
  "alt+up": ({ editor }) => editor.run(editor.commands.moveLineUp),
  "alt+down": ({ editor }) => editor.run(editor.commands.moveLineDown),
  "alt+shift+up": ({ editor }) => editor.run(editor.commands.copyLineUp),
  "alt+shift+down": ({ editor }) => editor.run(editor.commands.copyLineDown),
  "alt+w": ({ editor }) => editor.jump("$", 1),
  "alt+q": ({ editor }) => editor.jump("$", -1),
};

const emacs: Record<string, (context: KeyContext) => unknown> = {
  "ctrl+a": ({ editor }) => editor.move((head) => editor.state.doc.lineAt(head).from),
  "ctrl+e": ({ editor }) => editor.move(editor.moves.lineEnd),
  "ctrl+f": ({ editor }) => editor.move(editor.moves.right),
  "ctrl+b": ({ editor }) => editor.move(editor.moves.left),
  "ctrl+n": ({ vertical }) => vertical(1, false),
  "ctrl+p": ({ vertical }) => vertical(-1, false),
  "ctrl+d": ({ editor }) => editor.run(editor.commands.deleteCharForward),
  "ctrl+k": ({ editor, copy }) => {
    const { head } = editor.state.selection.main;
    const line = editor.state.doc.lineAt(head);
    editor.register = head === line.to ? "\n" : editor.state.sliceDoc(head, line.to);
    copy(editor.register);
    editor.run(editor.commands.deleteToLineEnd);
  },
  "ctrl+y": ({ editor }) => editor.insert(editor.register),
  "ctrl+w": (context) => copySelection(context, true),
  "alt+w": (context) => copySelection(context),
  "ctrl+t": ({ editor }) => editor.run(editor.commands.transposeChars),
  "alt+<": ({ editor }) => editor.move(editor.moves.start),
  "alt+>": ({ editor }) => editor.move(editor.moves.end),
};

function table(bindings: Record<string, (context: KeyContext) => unknown>, key: Key, context: KeyContext): boolean {
  for (const [shortcut, action] of Object.entries(bindings)) {
    if (!matchesShortcut(key, shortcut)) continue;
    action(context);
    return true;
  }
  return false;
}

/** Everything that types or deletes; what Vim does while inserting, too. */
export function typing(key: Key, context: KeyContext): boolean {
  const { editor } = context;
  switch (key.name) {
    case "paste":
      editor.insert(key.text.replace(/\r\n?/g, "\n"));
      return true;
    case "enter":
    case "newline":
      if (key.ctrl || key.alt) return false;
      return editor.run(editor.commands.insertNewlineAndIndent);
    case "backspace":
      return !key.ctrl && !key.alt && (editor.run(settings.bracketClosing ? editor.commands.backspace : editor.commands.deleteCharBackward), true);
    case "delete":
      return !key.ctrl && !key.alt && (editor.run(editor.commands.deleteCharForward), true);
    case "tab":
      if (!settings.tabIndentation) return false;
      if (key.shift) editor.run(editor.commands.indentLess);
      else if (editor.state.selection.main.empty) editor.insert("  ");
      else editor.run(editor.commands.indentMore);
      return true;
    case "escape": {
      const { selection } = editor.state;
      if (selection.ranges.length === 1 && selection.main.empty) return false;
      editor.select(selection.main.head);
      return true;
    }
    case "char":
      if (key.ctrl || key.alt) return false;
      editor.type(key.text, settings.bracketClosing);
      return true;
  }
  return false;
}

export function edit(key: Key, context: KeyContext): boolean {
  if (settings.keybindings === "emacs" && table(emacs, key, context)) return true;
  // Without the kitty protocol, Ctrl+/ is a unit separator, which reads as Ctrl+DEL.
  if (key.ctrl && key.text === "\x7f") return context.editor.run(context.editor.commands.toggleComment);
  return motions(key, context) || table(editing, key, context) || typing(key, context);
}

/** Motions and history without letter keys, for Vim's insert mode. */
export const insertMode = (key: Key, context: KeyContext): boolean =>
  motions(key, context) || (matchesShortcut(key, "ctrl+w") && table(editing, key, context)) || typing(key, context);
export const plainMotions = motions;
